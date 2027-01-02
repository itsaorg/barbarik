// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import { z } from "zod";
import { readPullTalk } from "../cards/pulls.js";
import { comment } from "../cards/vk-cards.js";
import { CliError } from "../cli/cli-error.js";
import { tryGit } from "../git/run.js";
import { hideTokens } from "../output/redact.js";
import { restoreSwappedRules } from "../rules/trusted-rules.js";
import type {
  Assignment,
  CliContext,
  OwnPull,
  PullState,
  Repair,
  WorkResult,
} from "../types/index.js";
import { launchVk } from "../vk/call.js";
import { writeTemp } from "./agents.js";
import { updateJournal } from "./journal.js";
import { pushAgain } from "./push.js";
import { repairPrompt } from "./prompt.js";
import {
  checkWork,
  isOffline,
  logRun,
  LONG,
  MOST_TRIES,
  notePause,
  personFiles,
  personNote,
  runAgent,
  tidy,
  vkOf,
} from "./session.js";

const LOG_CHARS = 30_000;
const MOST_LOGS = 3;
const any = z.looseObject({});
const runsSchema = z.array(
  z.object({ databaseId: z.int(), name: z.string(), conclusion: z.string().nullable() }),
);

/** Changes one pull request in the journal. */
function save(pull: OwnPull, change: Partial<OwnPull>, { home }: CliContext): void {
  Object.assign(pull, change);
  updateJournal(home, ({ pulls }) => ({
    pulls: pulls.map((item) =>
      item.repo === pull.repo && item.number === pull.number ? { ...item, ...change } : item,
    ),
  }));
}

/** Writes a comment on a pull request. */
function say(pull: OwnPull, text: string, context: CliContext): void {
  comment(pull.path, pull.number, writeTemp(pull.path, "comment.txt", text), context);
}

const WHY = {
  request: "a person asked for a change",
  conflict: "it does not merge cleanly",
  checks: "checks failed",
};

/** Finds out whether a pull request needs a repair. It also notices when everything is fine again. */
export function findRepair(
  root: string,
  pull: OwnPull,
  now: PullState,
  isDry: boolean,
  context: CliContext,
): Repair | null {
  if (!existsSync(pull.path)) {
    // The person took the folder away, so the rest is theirs as well.
    return null;
  }
  const talk = readPullTalk(root, pull.repo, pull.number, context);
  const asked = talk.notes.filter(({ asks, at }) => asks && at > pull.answeredAt);
  if (asked.length > 0) {
    return { why: "request", pull, now, talk };
  }
  const why = now.conflict === true ? "conflict" : now.checks === "failed" ? "checks" : null;
  if (why === null) {
    if (pull.tries > 0 && now.conflict === false && now.checks !== "pending" && !isDry) {
      save(pull, { tries: 0, problems: [], waitsAt: null }, context);
    }
    return null;
  }
  if (pull.waitsAt === now.commit) {
    return null;
  }
  if (pull.waitsAt !== null && !isDry) {
    // Somebody pushed in the meantime, so it starts from the beginning.
    save(pull, { tries: 0, problems: [], waitsAt: null }, context);
  }
  if (pull.tries >= MOST_TRIES) {
    if (!isDry) {
      giveUp(pull, now, WHY[why], context);
    }
    return null;
  }
  return { why, pull, now, talk };
}

/** Hands a pull request over to a person. */
function giveUp(pull: OwnPull, now: PullState, why: string, context: CliContext): void {
  const problems = pull.problems.map((item) => `- ${item}`).join("\n");
  say(
    pull,
    `## ✋ This pull request needs a person\n\nIt was repaired ${String(MOST_TRIES)} times, and ${why}.\n${problems && `\n${problems}\n`}\nAfter the next push, or a comment that starts with \`brk:\`, Barbarik goes on.\n`,
    context,
  );
  save(pull, { waitsAt: now.commit, process: null }, context);
}

/** Brings the folder to the commit that is on GitHub, without losing anything. */
function catchUp(
  { path: folder, branch, remote: place, problems }: OwnPull,
  context: CliContext,
): string {
  const git = (...args: string[]) => tryGit(folder, args, context);
  if (git("rev-parse", "--abbrev-ref", "HEAD")?.trim() !== branch) {
    throw new CliError(`${folder} is not on ${branch}.`);
  }
  if (git("fetch", "--quiet", place, branch) === null) {
    throw new CliError(`Could not fetch ${branch}: error connecting to origin`);
  }
  if (git("rev-parse", "--verify", "--quiet", "MERGE_HEAD") !== null) {
    git("merge", "--abort");
  }
  restoreSwappedRules(folder, context);
  const remote = git("rev-parse", "FETCH_HEAD")?.trim() ?? "";
  if (git("status", "--porcelain")?.trim() && problems.length === 0) {
    throw new CliError(`${folder} has changes of a person.`);
  }
  if (git("merge-base", "--is-ancestor", remote, "HEAD") === null) {
    if (git("merge", "--ff-only", "--quiet", remote) === null) {
      throw new CliError(`${folder} and ${branch} on GitHub went different ways.`);
    }
  }
  return remote;
}

/** Writes the end of the logs of the failed checks into the folder. */
function writeLogs(
  root: string,
  { path: folder, repo }: OwnPull,
  commit: string,
  context: CliContext,
): void {
  const gh = (...args: string[]) => context.exec("gh", [...args, "--repo", repo], root).stdout;
  let raw: unknown = null;
  try {
    raw = JSON.parse(gh("run", "list", "--commit", commit, "--json", "databaseId,name,conclusion"));
  } catch {
    // Checks of other services have no logs here.
  }
  const failed = (runsSchema.safeParse(raw).data ?? []).filter(
    ({ conclusion }) => conclusion === "failure" || conclusion === "timed_out",
  );
  const logs = failed.slice(0, MOST_LOGS).map(({ databaseId, name }) => {
    const text = gh("run", "view", String(databaseId), "--log-failed");
    return `### ${name}\n\n${hideTokens(text).slice(-LOG_CHARS)}`;
  });
  writeTemp(folder, "checks.log", logs.join("\n\n") || "GitHub has no logs for these checks.\n");
}

/** One try to repair a pull request. */
async function tryRepair(
  place: Assignment,
  { why, pull, now, talk }: Repair,
  start: string,
  context: CliContext,
  signal: AbortSignal,
): Promise<WorkResult> {
  const { root, config } = place;
  const { path: folder, branch } = pull;
  const failed = (detail: string): WorkResult => ({ outcome: "failed", detail, url: pull.url });
  let answer = { title: `Merged ${now.base}`, body: "" };
  let isSolved = false;
  if (why === "conflict") {
    try {
      await launchVk(folder, ["git:sync:base", now.base, "--yes"], any, context, {
        timeoutMs: LONG,
        signal,
      });
      // After a failure, an agent looks at the result of the merge.
      isSolved = pull.problems.length === 0;
    } catch (error) {
      const isMerging =
        tryGit(folder, ["rev-parse", "--verify", "--quiet", "MERGE_HEAD"], context) !== null;
      if (!isMerging) {
        throw error;
      }
    }
  }
  if (!isSolved) {
    if (why === "checks") {
      writeLogs(root, pull, now.commit, context);
    }
    const name = `${pull.repo}#${String(pull.number)}`;
    const prompt = repairPrompt(why, talk, {
      ...{ name, branch, vk: vkOf(folder, context), problems: pull.problems },
    });
    const onStart = (pid: number): void => {
      save(pull, { process: { pid, startedAt: new Date().toISOString() } }, context);
    };
    const found = await runAgent(
      place,
      { card: name, folder, role: pull.role, prompt, base: now.base, onStart },
      context,
      signal,
    );
    save(pull, { process: null }, context);
    if (typeof found === "string") {
      return failed(found);
    }
    if ("why" in found) {
      return notePause(place.agent, found, context);
    }
    answer = tidy(found, folder, context);
    if (found.outcome === "blocked") {
      say(
        pull,
        `## ✋ This pull request needs a person\n\n${answer.title}\n\n${answer.body}\n`,
        context,
      );
      return { outcome: "blocked", detail: answer.title, url: pull.url };
    }
    const problem = checkWork(folder, branch, start, context);
    if (problem !== null) {
      return failed(problem);
    }
  }
  const person = personFiles(folder, start, config, context);
  await pushAgain(folder, pull, context, signal);
  if (person.length > 0 && !now.draft && why !== "conflict") {
    context.exec("gh", ["pr", "ready", String(pull.number), "--undo", "--repo", pull.repo], root);
  }
  const note = why === "conflict" ? "" : personNote(person);
  say(pull, `🔧 ${answer.title}\n\n${answer.body}\n${note}`, context);
  return { outcome: "published", detail: answer.title, url: pull.url };
}

/** Repairs a pull request on its own branch. It only adds commits, and never merges into develop. */
export async function repairPull(
  place: Assignment,
  repair: Repair,
  context: CliContext,
  stopped: AbortSignal,
): Promise<WorkResult> {
  const { pull, now, talk, why } = repair;
  // Stops here, and not as a failure, while a person works in the folder.
  const start = catchUp(pull, context);
  const end = logRun(place, `${pull.repo}#${String(pull.number)}`, pull.role, context);
  if (why === "request" && pull.tries >= MOST_TRIES) {
    // A person said something new, which is worth new tries.
    save(pull, { tries: 0, problems: [], waitsAt: null }, context);
  }
  let result: WorkResult;
  try {
    result = await tryRepair(place, repair, start, context, stopped);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    result = { outcome: isOffline(error) ? "paused" : "failed", detail, url: pull.url };
  }
  if (stopped.aborted && result.outcome !== "published") {
    result = { outcome: "stopped", detail: `the work so far is in ${pull.path}`, url: pull.url };
  }
  const isOver = result.outcome === "published" || result.outcome === "blocked";
  const answeredAt = talk.notes.filter(({ asks }) => asks).at(-1)?.at ?? pull.answeredAt;
  if (isOver || result.outcome === "failed") {
    // The next request of a person is a new one, so it gets all its tries.
    const isAnswered = why === "request" && result.outcome === "published";
    const tries = isAnswered ? 0 : pull.tries + 1;
    const kept = isAnswered ? [] : pull.problems;
    const problems = isOver ? kept : [...pull.problems, result.detail];
    const isLast = result.outcome === "failed" && tries >= MOST_TRIES;
    save(
      pull,
      {
        tries,
        problems,
        ...(result.outcome === "blocked" ? { waitsAt: now.commit } : {}),
        // A request stays open until somebody answered it, or nobody could.
        ...(isOver || isLast ? { answeredAt } : {}),
      },
      context,
    );
    if (isLast) {
      giveUp(pull, now, WHY[why], context);
    } else if (result.outcome === "failed") {
      result = { ...result, outcome: "retry" };
    }
  }
  end(result);
  return result;
}
