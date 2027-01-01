// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import process from "node:process";
import { describeCard } from "../cards/match.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { AGENTS } from "../device/agents.js";
import { readDevice } from "../device/profile.js";
import { RUNNER_IDS } from "../runner/agents.js";
import { readJournal, updateJournal } from "../runner/journal.js";
import { isInHours, showTime } from "../runner/limits.js";
import { findCards, planJob } from "../runner/pick.js";
import { beTheOnlyOne } from "../runner/only-one.js";
import { giveBack, recover, workOn } from "../runner/work.js";
import { askSignIns } from "../setup/sign-in.js";
import type {
  Card,
  CliContext,
  CommandResult,
  Device,
  GlobalOptions,
  Job,
  Pause,
  RunnerId,
  Seen,
  WorkResult,
} from "../types/index.js";

const FIRST_WAIT = 60;
const LONGEST_WAIT = 300;
const MARKS: Record<WorkResult["outcome"], string> = {
  published: "✅",
  blocked: "✋",
  failed: "❌",
  retry: "🔁",
  paused: "⏸️",
  lost: "✋",
  stopped: "✋",
};

/** The answers of the person. Without them, nothing may start. */
function readAnswers(context: CliContext): Device {
  const device = readDevice(context.home);
  if (!device) {
    throw new CliError("Say first what agents may use on this device. Run: brk device setup");
  }
  if (device.watched.length === 0) {
    throw new CliError("No repo is watched. Go to a repo and run: brk watch add");
  }
  return device;
}

/** One line about what became of a card. */
const describeResult = (card: Card, { outcome, detail, url }: WorkResult): string =>
  `${MARKS[outcome]} ${describeCard(card)}: ${outcome}, ${url ?? detail}`;

/** Asks each agent that was signed out whether it is back. */
function endPauses(context: CliContext): void {
  const { pauses } = readJournal(context.home);
  const isOver = (id: RunnerId, pause: Pause): boolean => {
    if (pause.why === "limit") {
      return pause.until === null || new Date(pause.until) <= new Date();
    }
    const [answer] = askSignIns(context.home, [AGENTS[id].vkTool], context);
    return answer?.status === "signed-in";
  };
  const over = RUNNER_IDS.filter((id) => {
    const pause = pauses[id];
    return pause !== undefined && isOver(id, pause);
  });
  if (over.length > 0) {
    updateJournal(context.home, (journal) => ({
      pauses: Object.fromEntries(
        Object.entries(journal.pauses).filter(([id]) => !over.includes(id as RunnerId)),
      ),
    }));
  }
}

/** Why nothing may start at all, or null. */
function whyNothing({ hours }: Device, context: CliContext): string | null {
  const { pausedSince } = readJournal(context.home);
  if (pausedSince !== null) {
    return `Paused since ${showTime(new Date(pausedSince), new Date(pausedSince))}. Go on with: brk resume`;
  }
  return isInHours(hours, new Date()) ? null : `Agents may start only during ${hours ?? ""}.`;
}

/** Looks once, and takes one card a step further. */
async function look(
  seen: Map<string, Seen>,
  isDry: boolean,
  context: CliContext,
  stopped: AbortSignal,
): Promise<{ job: Job | null; result: WorkResult | null; reasons: string[] }> {
  const device = readAnswers(context);
  const nothing = whyNothing(device, context);
  if (nothing !== null) {
    return { job: null, result: null, reasons: [nothing] };
  }
  if (!isDry) {
    endPauses(context);
  }
  const { found, problems: reasons } = findCards(device.watched, seen, context);
  for (const { place, card } of found) {
    try {
      const job = planJob(place, card, device, context);
      if (typeof job === "string") {
        reasons.push(job);
        if (!isDry) {
          giveBack(place.repo, card, context);
        }
        continue;
      }
      if (isDry) {
        return { job, result: null, reasons };
      }
      const text = `${AGENTS[job.agent].title} works on ${describeCard(card)}`;
      context.progress(text);
      sayNow(context.home, text, reasons, `${job.repo}#${String(card.number)}`);
      return { job, result: await workOn(job, context, stopped), reasons };
    } catch (error) {
      // Somebody was faster, or the card already has a branch. The next card may still work.
      if (!(error instanceof CliError)) {
        throw error;
      }
      reasons.push(`${describeCard(card)}: ${error.message}`);
    }
  }
  return { job: null, result: null, reasons };
}

/** Writes down what this program does, for `brk service status`. */
function sayNow(home: string, text: string, reasons: string[], card: string | null): void {
  const now = { pid: process.pid, since: new Date().toISOString(), card, text, reasons };
  updateJournal(home, () => ({ now }));
}

/** `brk run`: works on the cards of this person, one after the other, until somebody stops it. */
export async function runCards(
  options: GlobalOptions & { once?: boolean },
  context: CliContext,
): Promise<CommandResult> {
  const giveLockBack = options.dryRun ? null : await beTheOnlyOne(context.home);
  const stopped = context.whenStopped();
  const isStopped = (): boolean => stopped.aborted;
  const seen = new Map<string, Seen>();
  const done: { card: Card; result: WorkResult }[] = [];
  const problems = new Set<string>();
  let wait = FIRST_WAIT;
  try {
    if (!options.dryRun) {
      recover(context);
    }
    for (;;) {
      const { job, result, reasons } = await look(seen, options.dryRun, context, stopped);
      for (const reason of reasons.filter((text) => !problems.has(text))) {
        problems.add(reason);
        context.progress(reason);
      }
      if (options.dryRun) {
        return {
          data: { dryRun: true, card: job?.card ?? null, agent: job?.agent ?? null },
          text: [
            job
              ? `Would let ${AGENTS[job.agent].title} work on ${describeCard(job.card)}`
              : "There is no ready card for you.",
          ],
          warnings: reasons,
        };
      }
      if (job && result) {
        done.push({ card: job.card, result });
        context.progress(describeResult(job.card, result));
      }
      const goesOn = result?.outcome === "retry" || result?.outcome === "paused";
      if (isStopped() || (options.once && !goesOn)) {
        break;
      }
      if (result) {
        wait = FIRST_WAIT;
      } else {
        const text = `No card to work on. Looking again in ${String(Math.round(wait))} seconds.`;
        context.progress(text);
        sayNow(context.home, "Waits for a card", reasons, null);
        await context.sleep(wait, stopped);
        wait = Math.min(wait * 1.5, LONGEST_WAIT);
        if (isStopped()) {
          break;
        }
      }
    }
  } finally {
    if (!options.dryRun) {
      updateJournal(context.home, () => ({ now: null }));
    }
    await giveLockBack?.();
  }
  return {
    data: { dryRun: false, cards: done.map(({ card, result }) => ({ card, ...result })) },
    text:
      done.length > 0
        ? done.map(({ card, result }) => describeResult(card, result))
        : ["There was no ready card for you."],
    warnings: [...problems],
    ...(options.once && done.at(-1)?.result.outcome === "failed"
      ? { exitCode: ExitCode.error }
      : {}),
  };
}
