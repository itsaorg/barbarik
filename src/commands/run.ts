// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import process from "node:process";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { AGENTS } from "../device/agents.js";
import { parseDevice, readDevice } from "../device/profile.js";
import { RUNNER_IDS } from "../runner/agents.js";
import { readJournal, updateJournal } from "../runner/journal.js";
import { isInHours, showTime } from "../runner/limits.js";
import { beTheOnlyOne } from "../runner/only-one.js";
import { findTasks } from "../runner/tasks.js";
import { recover } from "../runner/work.js";
import { doChores } from "../schedules/chores.js";
import { askSignIns } from "../setup/sign-in.js";
import { ownVersion } from "../util/own-package.js";
import type {
  CliContext,
  CommandResult,
  Device,
  GlobalOptions,
  Looked,
  Pause,
  RunnerId,
  Seen,
  Task,
  WorkResult,
} from "../types/index.js";

const FIRST_WAIT = 60;
const LONGEST_WAIT = 300;
const MARKS: Record<WorkResult["outcome"], string> = {
  published: "✅",
  nothing: "✅",
  blocked: "✋",
  failed: "❌",
  retry: "🔁",
  paused: "⏸️",
  lost: "✋",
  stopped: "✋",
};

/**
 * The answers of the person. Without them, no agent may start. In the background, Barbarik runs
 * anyway, because it also looks for updates.
 */
function readAnswers(context: CliContext, background = false): Device {
  const device = readDevice(context.home);
  if (background) {
    return device ?? parseDevice({}, "An empty device");
  }
  if (!device) {
    throw new CliError("Say first what agents may use on this device. Run: brk device setup");
  }
  if (device.watched.length === 0) {
    throw new CliError("No repo is watched. Go to a repo and run: brk watch add");
  }
  return device;
}

/** One line about what became of a card or pull request. */
const describeResult = ({ text }: Task, { outcome, detail, url }: WorkResult): string =>
  `${MARKS[outcome]} ${text}: ${outcome}, ${outcome === "published" ? (url ?? detail) : detail}`;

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
function whyNothing({ hours, watched }: Device, context: CliContext): string | null {
  if (watched.length === 0) {
    return "No repo is watched, so no agent starts. Add one with: brk watch add";
  }
  const { pausedSince } = readJournal(context.home);
  if (pausedSince !== null) {
    return `Paused since ${showTime(new Date(pausedSince), new Date(pausedSince))}. Go on with: brk resume`;
  }
  return isInHours(hours, new Date()) ? null : `Agents may start only during ${hours ?? ""}.`;
}

/** Looks once, and takes one card or pull request a step further. */
async function look(
  seen: Map<string, Seen>,
  options: GlobalOptions & { background?: boolean },
  context: CliContext,
  stopped: AbortSignal,
): Promise<Looked> {
  const isDry = options.dryRun;
  const device = readAnswers(context, options.background);
  const nothing = whyNothing(device, context);
  if (nothing !== null) {
    return { done: null, reasons: [nothing] };
  }
  if (!isDry) {
    endPauses(context);
  }
  const { tasks, problems: reasons } = findTasks(device, seen, isDry, context);
  for (const task of tasks) {
    try {
      const plan = task.plan();
      if (typeof plan === "string") {
        reasons.push(plan);
        continue;
      }
      if (isDry) {
        return { done: { task, agent: plan.agent, result: null }, reasons };
      }
      const text = `${AGENTS[plan.agent].title} works on ${task.text}`;
      context.progress(text);
      sayNow(context.home, text, reasons, task.name, options.background === true);
      const result = await plan.start(stopped);
      return { done: { task, agent: plan.agent, result }, reasons };
    } catch (error) {
      // Somebody was faster, or the card already has a branch. The next card may still work.
      if (!(error instanceof CliError)) {
        throw error;
      }
      reasons.push(`${task.text}: ${error.message}`);
    }
  }
  return { done: null, reasons };
}

/** Writes down what this program does, for `brk service status`. */
function sayNow(
  home: string,
  text: string,
  reasons: string[],
  card: string | null,
  background: boolean,
): void {
  const since = new Date().toISOString();
  const now = { pid: process.pid, since, card, text, background, reasons };
  updateJournal(home, () => ({ now }));
}

/** `brk run`: works on the cards and pull requests of this person, one after the other, until somebody stops it. */
export async function runCards(
  options: GlobalOptions & { once?: boolean; background?: boolean },
  context: CliContext,
): Promise<CommandResult> {
  const asked = new AbortController();
  const giveLockBack = options.dryRun
    ? null
    : await beTheOnlyOne(context.home, () => {
        asked.abort();
      });
  const stopped = AbortSignal.any([context.whenStopped(), asked.signal]);
  const version = ownVersion();
  const isStopped = (): boolean => stopped.aborted;
  const seen = new Map<string, Seen>();
  const ended: { task: Task; result: WorkResult }[] = [];
  const problems = new Set<string>();
  let wait = FIRST_WAIT;
  let isStart = true;
  try {
    if (!options.dryRun) {
      recover(context);
    }
    for (;;) {
      if (!options.dryRun) {
        await doChores(readAnswers(context, options.background), context, isStart);
        isStart = false;
      }
      const { done, reasons } = await look(seen, options, context, stopped);
      for (const reason of reasons.filter((text) => !problems.has(text))) {
        problems.add(reason);
        context.progress(reason);
      }
      if (options.dryRun) {
        return {
          data: {
            dryRun: true,
            card: done?.task.card ?? null,
            name: done?.task.name ?? null,
            agent: done?.agent ?? null,
          },
          text: [
            done
              ? `Would let ${AGENTS[done.agent].title} work on ${done.task.text}`
              : "There is nothing to do for you.",
          ],
          warnings: reasons,
        };
      }
      const result = done?.result;
      if (done && result) {
        ended.push({ task: done.task, result });
        context.progress(describeResult(done.task, result));
      }
      // The system starts the new version.
      if (options.background && ownVersion() !== version) {
        context.progress("There is a new version of brk, so this one ends.");
        break;
      }
      const goesOn = ["retry", "paused", "nothing"].includes(result?.outcome ?? "");
      if (isStopped() || (options.once && !goesOn)) {
        break;
      }
      if (result) {
        wait = FIRST_WAIT;
      } else {
        const text = `Nothing to do. Looking again in ${String(Math.round(wait))} seconds.`;
        context.progress(text);
        sayNow(context.home, "Waits for work", reasons, null, options.background === true);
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
    data: {
      dryRun: false,
      cards: ended.map(({ task: { card, name }, result }) => ({ card, name, ...result })),
    },
    text:
      ended.length > 0
        ? ended.map(({ task, result }) => describeResult(task, result))
        : ["There was nothing to do for you."],
    warnings: [...problems],
    ...(options.once && ended.at(-1)?.result.outcome === "failed"
      ? { exitCode: ExitCode.error }
      : {}),
  };
}
