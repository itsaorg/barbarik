// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import { z } from "zod";
import { retakeCard, takeCard } from "../cards/take.js";
import { readTalk } from "../cards/talk.js";
import { claimCard, comment, moveCard, releaseCard, renewClaim } from "../cards/vk-cards.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { readGit } from "../git/run.js";
import { workBranches } from "../rules/protected.js";
import type {
  AgentAnswer,
  Card,
  CliContext,
  Job,
  Pause,
  TakenCard,
  Unfinished,
  WorkResult,
} from "../types/index.js";
import { endLeftover } from "../util/programs.js";
import { launchVk } from "../vk/call.js";
import { writeTemp } from "./agents.js";
import { readJournal, updateJournal, watchPull } from "./journal.js";
import { keepClaim, LEASE_MINUTES } from "./lease.js";
import { cardPrompt } from "./prompt.js";
import { openPull } from "./push.js";
import {
  checkWork,
  forEverybody,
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

const any = z.looseObject({});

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
  const { path: folder, branch, start, problems, role } = entry;
  const name = `${job.repo}#${String(job.card.number)}`;
  const talk = readTalk(job.root, job.repo, job.card.number, context);
  const prompt = cardPrompt(talk, { name, branch, vk: vkOf(folder, context), problems });
  const onStart = (pid: number): void => {
    entry.process = { pid, startedAt: new Date().toISOString() };
    remember(entry, context);
  };
  const base = workBranches(job.root, context).develop;
  const found = await runAgent(
    job,
    { card: name, folder, role, prompt, base, onStart },
    context,
    signal,
  );
  entry.process = null;
  return typeof found === "string" || "why" in found || found.outcome === "blocked"
    ? found
    : (checkWork(folder, branch, start, context) ?? found);
}

/** Pushes the branch and opens the pull request. */
async function publish(
  job: Job,
  entry: Unfinished,
  answer: AgentAnswer,
  context: CliContext,
  signal: AbortSignal,
): Promise<WorkResult> {
  const { root, repo, card, config, fork } = job;
  const { path: folder, branch, start, role } = entry;
  const person = personFiles(folder, start, config, context);
  // vk adds this line itself, and nobody else does it for a fork.
  const closes = fork && !/closes #/i.test(answer.body) ? `\nCloses #${String(card.number)}\n` : "";
  const text = `${answer.body.trim()}\n${closes}${personNote(person)}`;
  const file = writeTemp(folder, "pull-request.txt", text);
  const pull = { title: answer.title || card.title, file, isDraft: person.length > 0 };
  const url = await openPull(job, folder, branch, pull, context, signal);
  moveCard(root, card, "in-review", context);
  const number = Number(url?.split("/").at(-1));
  if (url !== null && number > 0) {
    const remote = fork?.url ?? "origin";
    watchPull(root, { repo, number, url, branch, remote, path: folder, role }, context);
  }
  return { outcome: "published", detail: answer.title, url };
}

/** Writes on the card why it waits for a person, and moves it to Blocked. */
function handOver(job: Job, folder: string, text: string, context: CliContext): void {
  const { root, card } = job;
  const note = writeTemp(folder, "comment.txt", forEverybody(text, context));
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
  const { unfinished, runs, pulls } = readJournal(context.home);
  const left = [...unfinished, ...pulls].filter(({ process }) => process !== null);
  for (const { process, path } of left) {
    if (process && endLeftover(process.pid, process.startedAt)) {
      context.progress(`Ended the agent that still worked in ${path}.`);
    }
  }
  const isBroken = runs.some(({ outcome }) => outcome === "running");
  const gone = unfinished.filter((item) => item.path !== "" && !existsSync(item.path));
  if (left.length === 0 && !isBroken && gone.length === 0) {
    return;
  }
  const endedAt = new Date().toISOString();
  updateJournal(context.home, () => ({
    pulls: pulls.map((pull) => ({ ...pull, process: null })),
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
      return notePause(job.agent, found, context);
    }
    const { title, body } = tidy(found, folder, context);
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
  const end = logRun(job, `${job.repo}#${String(card.number)}`, entry.role, context);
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
