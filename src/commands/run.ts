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
  PageThread,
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

/** Looks once for something to do in the repos where no agent works. */
function look(
  seen: Map<string, Seen>,
  device: Device,
  skip: { repos: ReadonlyMap<string, string>; names: ReadonlySet<string> },
  isDry: boolean,
  context: CliContext,
): Looked {
  const nothing = whyNothing(device, context);
  if (nothing !== null) {
    return { found: null, reasons: [nothing] };
  }
  if (!isDry) {
    endPauses(context);
  }
  // An agent can change the Git settings and hooks of its repo. They are only checked when it
  // ends, so until then nothing else may run Git there.
  const watched = device.watched.filter(({ repo }) => !skip.repos.has(repo));
  const { tasks, problems: reasons } = findTasks({ ...device, watched }, seen, isDry, context);
  for (const task of tasks.filter(({ name }) => !skip.names.has(name))) {
    try {
      const plan = task.plan();
      if (typeof plan !== "string") {
        return { found: { task, ...plan }, reasons };
      }
      reasons.push(plan);
    } catch (error) {
      if (!(error instanceof CliError)) {
        throw error;
      }
      reasons.push(`${task.text}: ${error.message}`);
    }
  }
  return { found: null, reasons };
}

const whenAborted = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    signal.addEventListener(
      "abort",
      () => {
        resolve();
      },
      { once: true },
    );
  });

/** Writes down what this program does, for `brk service status`. */
function sayNow(
  home: string,
  active: ReadonlyMap<string, string>,
  reasons: string[],
  card: string | null,
  background: boolean,
): void {
  const since = new Date().toISOString();
  const text = active.size > 0 ? [...active.values()].join("\n") : "Waits for work";
  const now = { pid: process.pid, since, card, text, background, reasons };
  updateJournal(home, () => ({ now }));
}

/** Says what `brk run --dry-run` would start. */
function preview({ found, reasons }: Looked): CommandResult {
  return {
    data: {
      dryRun: true,
      card: found?.task.card ?? null,
      name: found?.task.name ?? null,
      agent: found?.agent ?? null,
    },
    text: [
      found
        ? `Would let ${AGENTS[found.agent].title} work on ${found.task.text}`
        : "There is nothing to do for you.",
    ],
    warnings: reasons,
  };
}

/**
 * `brk run`: works on the cards and pull requests of this person until somebody stops it. As many
 * agents work at the same time as the person allows, each in a repo of its own.
 */
export async function runCards(
  options: GlobalOptions & { once?: boolean; background?: boolean },
  context: CliContext,
  startPage?: (progress: (text: string) => void) => PageThread,
): Promise<CommandResult> {
  const isBackground = options.background === true;
  const seen = new Map<string, Seen>();
  if (options.dryRun) {
    const device = readAnswers(context, isBackground);
    return preview(look(seen, device, { repos: new Map(), names: new Set() }, true, context));
  }
  const asked = new AbortController();
  const giveLockBack = await beTheOnlyOne(context.home, () => {
    asked.abort();
  });
  const stopped = AbortSignal.any([context.whenStopped(), asked.signal]);
  const version = ownVersion();
  const isStopped = (): boolean => stopped.aborted;
  const ended: { task: Task; result: WorkResult }[] = [];
  const problems = new Set<string>();
  const tell = (reasons: string[]): void => {
    for (const reason of reasons.filter((text) => !problems.has(text))) {
      problems.add(reason);
      context.progress(reason);
    }
  };
  /** What the agents do now, by repo. */
  const active = new Map<string, string>();
  const works: Promise<void>[] = [];
  const endings: { task: Task; result: WorkResult | null; error: unknown }[] = [];
  /** Somebody else was faster with these. They are tried again after the next wait. */
  const refused = new Set<string>();
  let anyEnd = new AbortController();
  const begin = ({ task, agent, start }: NonNullable<Looked["found"]>): void => {
    const repo = task.name.split("#")[0] ?? "";
    const text = `${AGENTS[agent].title} works on ${task.text}`;
    context.progress(text);
    active.set(repo, text);
    const end = (result: WorkResult | null, error: unknown): void => {
      active.delete(repo);
      endings.push({ task, result, error });
      anyEnd.abort();
    };
    sayNow(context.home, active, [], task.name, isBackground);
    works.push(
      start(stopped).then(
        (result) => {
          end(result, null);
        },
        (error: unknown) => {
          end(null, error);
        },
      ),
    );
  };
  let wait = FIRST_WAIT;
  let isStart = true;
  let isLeaving = false;
  let isUpdate = false;
  let page: PageThread | undefined;
  try {
    // The first chores take a while, and `brk service off` only stops what it finds here.
    sayNow(context.home, active, [], null, isBackground);
    page = options.once ? undefined : startPage?.(context.progress);
    recover(context);
    for (;;) {
      anyEnd = new AbortController();
      for (const { task, result, error } of endings.splice(0)) {
        if (result) {
          ended.push({ task, result });
          context.progress(describeResult(task, result));
          wait = FIRST_WAIT;
          isLeaving ||=
            options.once === true && !["retry", "paused", "nothing"].includes(result.outcome);
        } else if (error instanceof CliError) {
          refused.add(task.name);
          tell([`${task.text}: ${error.message}`]);
        } else {
          throw error;
        }
      }
      // The system starts the new version.
      if (isBackground && !isLeaving && ownVersion() !== version) {
        context.progress("There is a new version of brk, so this one ends.");
        isLeaving = true;
        isUpdate = true;
      }
      if (isStopped() || isLeaving) {
        if (active.size === 0) {
          break;
        }
        await whenAborted(anyEnd.signal);
        continue;
      }
      const device = readAnswers(context, isBackground);
      if (active.size === 0) {
        await doChores(device, context, isStart);
        isStart = false;
        if (isStopped()) {
          continue;
        }
      }
      if (active.size >= (options.once ? 1 : device.limits.atOnce)) {
        await whenAborted(AbortSignal.any([stopped, anyEnd.signal]));
        continue;
      }
      const { found, reasons } = look(
        seen,
        device,
        { repos: active, names: refused },
        false,
        context,
      );
      tell(reasons);
      if (found) {
        begin(found);
        continue;
      }
      if (options.once) {
        break;
      }
      if (active.size === 0) {
        context.progress(`Nothing to do. Looking again in ${String(Math.round(wait))} seconds.`);
      }
      sayNow(context.home, active, reasons, null, isBackground);
      await context.sleep(wait, AbortSignal.any([stopped, anyEnd.signal]));
      wait = Math.min(wait * 1.5, LONGEST_WAIT);
      refused.clear();
    }
  } finally {
    // After an error, the other agents must not go on alone.
    asked.abort();
    await Promise.all(works);
    await page?.end(isUpdate && !isStopped());
    updateJournal(context.home, () => ({ now: null }));
    await giveLockBack();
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
