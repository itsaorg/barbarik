// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describeCard } from "../cards/match.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { AGENTS } from "../device/agents.js";
import { readDevice } from "../device/profile.js";
import { findCards, planJob } from "../runner/pick.js";
import { workOn } from "../runner/work.js";
import type {
  Card,
  CliContext,
  CommandResult,
  Device,
  GlobalOptions,
  Job,
  Seen,
  WorkResult,
} from "../types/index.js";

const FIRST_WAIT = 60;
const LONGEST_WAIT = 300;
const MARKS: Record<WorkResult["outcome"], string> = {
  published: "✅",
  blocked: "✋",
  failed: "❌",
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

/** `brk run`: works on the cards of this person, one after the other, until somebody stops it. */
export async function runCards(
  options: GlobalOptions & { once?: boolean },
  context: CliContext,
): Promise<CommandResult> {
  const stopped = context.whenStopped();
  const seen = new Map<string, Seen>();
  const done: { card: Card; result: WorkResult }[] = [];
  const problems = new Set<string>();
  const warn = (text: string): void => {
    if (!problems.has(text)) {
      problems.add(text);
      context.progress(text);
    }
  };
  const isOneLook = options.once === true || options.dryRun;
  let plan: Job | null;
  let wait = FIRST_WAIT;
  do {
    const device = readAnswers(context);
    const look = findCards(device.watched, seen, context);
    look.problems.forEach(warn);
    plan = null;
    for (const { place, card } of look.found) {
      try {
        const job = planJob(place, card, device, context);
        if (typeof job === "string") {
          warn(job);
          continue;
        }
        plan = job;
        if (options.dryRun) {
          break;
        }
        context.progress(`${AGENTS[job.agent].title} starts on ${describeCard(card)}.`);
        const result = await workOn(job, context, stopped);
        done.push({ card, result });
        context.progress(describeResult(card, result));
        break;
      } catch (error) {
        // Somebody was faster, or the card already has a branch. The next card may still work.
        plan = null;
        if (!(error instanceof CliError)) {
          throw error;
        }
        warn(`${describeCard(card)}: ${error.message}`);
      }
    }
    if (plan === null && !isOneLook && !stopped.aborted) {
      context.progress(`No card for you. Looking again in ${String(Math.round(wait))} seconds.`);
      await context.sleep(wait, stopped);
      wait = Math.min(wait * 1.5, LONGEST_WAIT);
    } else {
      wait = FIRST_WAIT;
    }
  } while (!isOneLook && !stopped.aborted);

  const warnings = [...problems];
  if (options.dryRun) {
    return {
      data: { dryRun: true, card: plan?.card ?? null, agent: plan?.agent ?? null },
      text: [
        plan
          ? `Would let ${AGENTS[plan.agent].title} work on ${describeCard(plan.card)}`
          : "There is no ready card for you.",
      ],
      warnings,
    };
  }
  return {
    data: { dryRun: false, cards: done.map(({ card, result }) => ({ card, ...result })) },
    text:
      done.length > 0
        ? done.map(({ card, result }) => describeResult(card, result))
        : ["There was no ready card for you."],
    warnings,
    ...(options.once && done.some(({ result }) => result.outcome === "failed")
      ? { exitCode: ExitCode.error }
      : {}),
  };
}
