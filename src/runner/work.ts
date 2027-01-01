// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { z } from "zod";
import { describeCard } from "../cards/match.js";
import { retakeCard, takeCard } from "../cards/take.js";
import { readTalk } from "../cards/talk.js";
import { claimCard, comment, moveCard, releaseCard, renewClaim } from "../cards/vk-cards.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { readGit, splitNames } from "../git/run.js";
import { hideTokens } from "../output/redact.js";
import type {
  AgentAnswer,
  BrkConfig,
  Card,
  CardRun,
  CliContext,
  Job,
  Pause,
  SubagentName,
  TakenCard,
  Unfinished,
  WorkResult,
} from "../types/index.js";
import { needPerson } from "../rules/person-paths.js";
import { endLeftover } from "../util/programs.js";
import { launchVk } from "../vk/call.js";
import { findVk } from "../vk/find.js";
import { startAgent, writeTemp } from "./agents.js";
import { guardEnv, readLocks, restoreLocks } from "./guard.js";
import { readJournal, updateJournal } from "./journal.js";
import { keepClaim, LEASE_MINUTES } from "./lease.js";
import { cardPrompt } from "./prompt.js";

/** Installing and publishing both run the checks of the repo, which can take a while. */
const LONG = 30 * 60_000;
const CLAUDE_MODELS = ["haiku", "sonnet", "opus"];
/** After this many failures, a person has to look at the card. */
const MOST_TRIES = 2;
/** What the log calls each end. */
const LOGGED: Record<WorkResult["outcome"], CardRun["outcome"]> = {
  published: "done",
  blocked: "blocked",
  failed: "failed",
  retry: "failed",
  paused: "stopped",
  lost: "stopped",
  stopped: "stopped",
};
/** What programs say when they cannot reach the other side. */
const OFFLINE =
  /could not resolve|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|error connecting to|no such host|network is unreachable|dial tcp|TLS handshake|HTTP 50[234]/i;
const isOffline = (error: unknown): boolean =>
  error instanceof Error && OFFLINE.test(error.message);
const any = z.looseObject({});
const publishSchema = z.object({ url: z.string().nullable() });

const roleOf = ({ subagents }: BrkConfig, role: string | null): SubagentName =>
  role !== null && Object.hasOwn(subagents, role) ? (role as SubagentName) : "shilpi";

/** The first model of a role that Claude Code has. Antigravity uses the one the person chose. */
function modelFor(
  { agent, config }: Pick<Job, "agent" | "config">,
  role: string | null,
): string | null {
  const { models } = config.subagents[roleOf(config, role)];
  return agent === "claude" ? (models.find((item) => CLAUDE_MODELS.includes(item)) ?? null) : null;
}

/** Why the commits of an agent cannot go into a pull request, or null when they can. */
function checkWork(
  { branch, path }: Unfinished,
  start: string,
  context: CliContext,
): string | null {
  const ask = (...args: string[]) => readGit(path, args, context).trim();
  if (ask("rev-parse", "--abbrev-ref", "HEAD") !== branch) {
    return `it left the branch ${branch}`;
  }
  if (ask("rev-list", "--count", `${start}..HEAD`) === "0") {
    return "it made no commit";
  }
  return ask("status", "--porcelain") === "" ? null : "it left changes that are not committed";
}

/** Asks for a closer look at files that decide what agents and workflows may do. */
const personNote = (files: string[]): string =>
  files.length === 0
    ? ""
    : `\n## 👤 Needs a person\n\nThese files decide what agents and workflows may do, so this stays a draft until a person has looked at them:\n\n${files.map((file) => `- \`${file}\``).join("\n")}\n`;

/** Takes what belongs to this device out of a text that everybody can read. */
const forEverybody = (text: string, { home }: CliContext): string =>
  hideTokens(text).replaceAll(home, "~").replaceAll(home.replaceAll("\\", "/"), "~");

const same = (one: Unfinished, other: Unfinished): boolean =>
  one.repo === other.repo && one.card.number === other.card.number;

/** Remembers where a card stands, so that a later run can go on from there. */
function remember(entry: Unfinished, context: CliContext): void {
  updateJournal(context.home, ({ unfinished }) => ({
    unfinished: [...unfinished.filter((item) => !same(item, entry)), entry],
  }));
}

/** Nothing is left to do on a card. */
function forget(entry: Unfinished, context: CliContext): void {
  updateJournal(context.home, ({ unfinished }) => ({
    unfinished: unfinished.filter((item) => !same(item, entry)),
  }));
}

const emptyEntry = (repo: string, card: Card): Unfinished => ({
  ...{ repo, card, branch: "", path: "", role: null, claim: null, start: "" },
  ...{ problems: [], isReady: false, answer: null, process: null },
  since: new Date().toISOString(),
});

/** Claims a card, in the folder of an earlier try when there is one. */
function take(job: Job, context: CliContext): Unfinished {
  const { root, repo, card, unfinished } = job;
  // The board knows Antigravity by the name of its command.
  const agent = job.agent === "antigravity" ? "agy" : job.agent;
  if (unfinished?.claim) {
    // Another agent may have it by now. Then this throws, and the card is left alone.
    try {
      renewClaim(root, card, unfinished.claim, context);
    } catch (error) {
      if (error instanceof CliError && error.exitCode === ExitCode.blocked) {
        remember({ ...unfinished, claim: null }, context);
      }
      throw error;
    }
    return unfinished;
  }
  if (unfinished?.path) {
    const role = unfinished.role ?? undefined;
    const claim = claimCard(root, card, { agent, role, lease: LEASE_MINUTES }, false, context);
    return { ...unfinished, claim };
  }
  // Written before the claim, so that a crash right after it does not lose the card.
  const entry = unfinished ?? emptyEntry(repo, card);
  remember(entry, context);
  const who = { agent, lease: LEASE_MINUTES };
  let taken: TakenCard;
  try {
    taken = unfinished
      ? retakeCard(root, card, who, context)
      : takeCard(root, card, who, false, context);
  } catch (error) {
    const isOld = Date.now() - new Date(entry.since).getTime() > 2 * LEASE_MINUTES * 60_000;
    if (
      error instanceof CliError &&
      error.exitCode === ExitCode.blocked &&
      (!unfinished || isOld)
    ) {
      forget(entry, context);
    }
    throw error;
  }
  const start = readGit(taken.path, ["rev-parse", "HEAD"], context).trim();
  return { ...entry, ...taken, start };
}

/** Lets the agent work and checks the result. The answer comes back when the commits are fine. */
async function letWork(
  job: Job,
  entry: Unfinished,
  context: CliContext,
  signal: AbortSignal,
): Promise<AgentAnswer | Pause | string> {
  const { root, repo, card, agent, limits } = job;
  const { path: folder, branch, start, problems } = entry;
  const vk = findVk(folder, context).source === "repo" ? "npx --no vk" : "vk";
  const name = `${repo}#${String(card.number)}`;
  const talk = readTalk(root, repo, card.number, context);
  const locks = readLocks(root, context);
  const result = await startAgent(
    agent,
    {
      folder,
      prompt: cardPrompt(talk, { name, branch, vk, problems }),
      model: modelFor(job, entry.role),
      turns: limits.turnsPerRun,
      minutes: limits.minutesPerRun,
      env: guardEnv(agent, job.plan, context),
      onStart: (pid) => {
        entry.process = { pid, startedAt: new Date().toISOString() };
        remember(entry, context);
      },
    },
    context,
    signal,
  );
  entry.process = null;
  const { answer, reason, pause, signInEnds } = result;
  if (signInEnds) {
    updateJournal(context.home, (journal) => ({
      signInEnds: { ...journal.signInEnds, [agent]: signInEnds },
    }));
  }
  // Before anything else runs Git here.
  if (restoreLocks(root, locks, context)) {
    return "it changed the Git settings or hooks of this repo, which are back as they were";
  }
  if (!answer) {
    return pause ?? reason;
  }
  return answer.outcome === "blocked" ? answer : (checkWork(entry, start, context) ?? answer);
}

/** Pushes the branch and opens the pull request. */
async function publish(
  { root, card, config }: Job,
  { path: folder, branch, start }: Unfinished,
  answer: AgentAnswer,
  context: CliContext,
  signal: AbortSignal,
): Promise<WorkResult> {
  const [type = "feature"] = branch.split("/");
  const files = splitNames(
    readGit(folder, ["diff", "--name-only", "--no-renames", "-z", `${start}..HEAD`], context),
  );
  const person = needPerson(files, config.rules.personPaths);
  const text = `${answer.body.trim()}\n${personNote(person)}`;
  const args = [
    ...[`gf:${type}:publish`, "--title", answer.title || card.title],
    ...["--body-file", writeTemp(folder, "pull-request.md", text)],
    ...(person.length > 0 ? ["--draft"] : []),
  ];
  const { data } = await launchVk(folder, [...args, "--yes"], publishSchema, context, {
    timeoutMs: LONG,
    signal,
  });
  moveCard(root, card, "in-review", context);
  return { outcome: "published", detail: answer.title, url: data.url };
}

/** Writes on the card why it waits for a person, and moves it to Blocked. */
function handOver(job: Job, folder: string, text: string, context: CliContext): void {
  const { root, card } = job;
  const note = writeTemp(folder, "comment.md", forEverybody(text, context));
  comment(folder, card.number, note, context);
  moveCard(root, card, "blocked", context);
}

/** Gives a card back that cannot go on now. What was done stays for a later try. */
export function giveBack(repo: string, card: Card, context: CliContext): void {
  const entry = readJournal(context.home).unfinished.find(
    (item) => item.claim !== null && item.repo === repo && item.card.number === card.number,
  );
  if (entry) {
    releaseCard(entry.path, card, context);
    remember({ ...entry, claim: null }, context);
  }
}

/**
 * Cleans up after a `brk run` that crashed: ends its agent, closes its log, and forgets folders
 * that are gone. The cards themselves go on with the next look.
 */
export function recover(context: CliContext): void {
  const { unfinished, runs } = readJournal(context.home);
  const left = unfinished.filter(({ process }) => process !== null);
  for (const { process, card } of left) {
    if (process && endLeftover(process.pid, process.startedAt)) {
      context.progress(`Ended the agent that still worked on ${describeCard(card)}.`);
    }
  }
  const isBroken = runs.some(({ outcome }) => outcome === "running");
  const gone = unfinished.filter((item) => item.path !== "" && !existsSync(item.path));
  if (left.length === 0 && !isBroken && gone.length === 0) {
    return;
  }
  const endedAt = new Date().toISOString();
  updateJournal(context.home, () => ({
    runs: runs.map((run) =>
      run.outcome === "running"
        ? { ...run, outcome: "stopped" as const, endedAt, detail: "brk run ended before the agent" }
        : run,
    ),
    // A claim without its folder starts again from the beginning.
    unfinished: unfinished
      .filter((item) => !gone.includes(item) || item.claim !== null)
      .map((item) =>
        gone.includes(item) ? emptyEntry(item.repo, item.card) : { ...item, process: null },
      ),
  }));
}

/** One try. It ends with a pull request, with questions, or with a reason why not. */
async function tryCard(
  job: Job,
  entry: Unfinished,
  context: CliContext,
  signal: AbortSignal,
): Promise<WorkResult> {
  const { path: folder } = entry;
  if (!entry.isReady) {
    context.progress(`Getting ${folder} ready.`);
    await launchVk(folder, ["setup", "--yes"], any, context, { timeoutMs: LONG, signal });
    entry.isReady = true;
    remember(entry, context);
  }
  if (!entry.answer) {
    const found = await letWork(job, entry, context, signal);
    if (typeof found === "string") {
      return { outcome: "failed", detail: found, url: null };
    }
    if ("why" in found) {
      updateJournal(context.home, ({ pauses }) => ({ pauses: { ...pauses, [job.agent]: found } }));
      return { outcome: "paused", detail: found.text, url: null };
    }
    const title = forEverybody(found.title, context).replace(/\s+/g, " ").trim();
    const body = forEverybody(found.body, context);
    if (found.outcome === "blocked") {
      handOver(job, folder, `## ✋ This card needs a person\n\n${title}\n\n${body}\n`, context);
      return { outcome: "blocked", detail: title, url: null };
    }
    entry.answer = { ...found, title, body };
    remember(entry, context);
  }
  try {
    return await publish(job, entry, entry.answer, context, signal);
  } catch (error) {
    if (!isOffline(error) && !signal.aborted) {
      // The agent has to look at it, and answers again.
      entry.answer = null;
    }
    throw error;
  }
}

/** Decides what a failure means for the card. */
function judge(job: Job, entry: Unfinished, result: WorkResult, context: CliContext): WorkResult {
  if (result.outcome !== "failed") {
    return result;
  }
  entry.problems.push(result.detail);
  if (entry.problems.length < MOST_TRIES) {
    return { ...result, outcome: "retry" };
  }
  const tries = entry.problems.map((item, index) => `${String(index + 1)}. ${item}`).join("\n");
  handOver(
    job,
    entry.path,
    `## ✋ This card needs a person\n\nIt was tried ${String(MOST_TRIES)} times, and did not work:\n\n${tries}\n\nThe work so far is on the branch \`${entry.branch}\` on the device of the person it is assigned to.\n`,
    context,
  );
  return { ...result, detail: `${result.detail}. The work so far is in ${entry.path}` };
}

/** Writes the start of a run, and returns how to write its end. */
function logRun({ repo, card, agent, config }: Job, role: string | null, context: CliContext) {
  const id = randomUUID();
  const run: CardRun = {
    id,
    subagent: roleOf(config, role),
    model: modelFor({ agent, config }, role) ?? "default",
    card: `${repo}#${String(card.number)}`,
    startedAt: new Date().toISOString(),
    endedAt: null,
    outcome: "running",
    agent,
    detail: "",
    url: null,
  };
  updateJournal(context.home, ({ runs }) => ({ runs: [...runs, run] }));
  return ({ outcome, detail, url }: WorkResult): void => {
    const end = { outcome: LOGGED[outcome], detail, url, endedAt: new Date().toISOString() };
    updateJournal(context.home, ({ runs }) => ({
      runs: runs.map((item) => (item.id === id ? { ...item, ...end } : item)),
    }));
  };
}

/**
 * Takes one card a step further: to an open pull request, to a person, or to another try. It
 * never merges.
 */
export async function workOn(
  job: Job,
  context: CliContext,
  stopped: AbortSignal,
): Promise<WorkResult> {
  const { root, card } = job;
  const entry = take(job, context);
  remember(entry, context);
  const end = logRun(job, entry.role, context);
  const lease = entry.claim === null ? null : keepClaim(root, card, entry.claim, context);
  const signal = lease ? AbortSignal.any([stopped, lease.signal]) : stopped;
  let result: WorkResult;
  try {
    result = await tryCard(job, entry, context, signal);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    result = { outcome: isOffline(error) ? "paused" : "failed", detail, url: null };
  } finally {
    lease?.end();
  }
  const isOver = ["published", "blocked"].includes(result.outcome);
  if (!isOver && lease?.signal.aborted) {
    result = { outcome: "lost", detail: "another agent may have the card now", url: null };
    entry.claim = null;
  } else if (!isOver && stopped.aborted) {
    result = { outcome: "stopped", detail: `the work so far is in ${entry.path}`, url: null };
  } else {
    result = judge(job, entry, result, context);
  }
  if (result.outcome === "paused" || result.outcome === "stopped") {
    try {
      releaseCard(root, card, context);
      entry.claim = null;
    } catch (error) {
      // Without GitHub the claim stays, and the next look goes on with it.
      context.progress(error instanceof Error ? error.message : String(error));
    }
  }
  if (result.outcome === "published") {
    forget(entry, context);
  } else if (isOver || result.outcome === "failed") {
    // When a person sets it to Ready again, the work goes on in the same folder.
    remember({ ...entry, claim: null, problems: [], answer: null }, context);
  } else {
    remember(entry, context);
  }
  end(result);
  return result;
}
