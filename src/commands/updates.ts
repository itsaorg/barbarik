// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { approve } from "../cli/approve.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { readDevice } from "../device/profile.js";
import type {
  CliContext,
  CommandResult,
  Confirm,
  GlobalOptions,
  UpdateState,
} from "../types/index.js";
import { beTheOnlyOne } from "../runner/only-one.js";
import { checkUpdates } from "../updates/check.js";
import { changeUpdates, openUpdates, readUpdates, showUpdate } from "../updates/state.js";
import { plainLines } from "../updates/winget-output.js";
import { launchVk } from "../vk/call.js";

/** What vk did with each tool. */
const resultsSchema = z.object({
  results: z
    .array(
      z.object({
        id: z.string(),
        parts: z.array(z.object({ status: z.string(), detail: z.string() })).default([]),
      }),
    )
    .default([]),
});

const WAIT_SECONDS = 2;
const DAY_MS = 24 * 60 * 60_000;

function describe(state: UpdateState): string[] {
  const { checkedAt, updates, skipped, laterUntil } = state;
  const isSkipped = new Set(
    updates.filter(({ id, latest }) => skipped[id] === latest).map(({ id }) => id),
  );
  const width = Math.max(0, ...updates.map(({ id }) => id.length));
  const open = openUpdates(state);
  return [
    ...updates.map(
      (update) =>
        `${isSkipped.has(update.id) ? "➖" : "🔔"} ${update.id.padEnd(width)}  ${showUpdate(update)}${isSkipped.has(update.id) ? ", skipped" : ""}`,
    ),
    checkedAt === null
      ? "Nobody looked yet. Look with: brk updates check"
      : open.length === 0
        ? "Everything is up to date."
        : "Install them with: brk updates install --all, or name some of them",
    ...(laterUntil === null ? [] : [`You hear about them again after ${laterUntil.slice(0, 10)}.`]),
  ];
}

const answer = (context: CliContext, state: UpdateState, dryRun = false): CommandResult => ({
  data: { ...state, every: readDevice(context.home)?.updates ?? "day", dryRun },
  text: describe(state),
});

/** `brk updates list`: what the last look found. */
export const updatesList = (context: CliContext): CommandResult =>
  answer(context, readUpdates(context.home));

/** `brk updates check`: looks now. */
export async function updatesCheck(
  context: CliContext,
  { dryRun }: GlobalOptions,
): Promise<CommandResult> {
  if (dryRun) {
    return { data: { dryRun }, text: ["Would ask the package managers for newer versions."] };
  }
  context.progress("Looking for newer versions...");
  return answer(context, await checkUpdates(context));
}

/** The updates that a person named. Only what was found can be chosen. */
function choose(state: UpdateState, ids: string[], all: boolean): UpdateState["updates"] {
  if (all === ids.length > 0) {
    throw new CliError("Name the updates, or pass --all.");
  }
  const wrong = ids.find((id) => !state.updates.some((update) => update.id === id));
  if (wrong !== undefined) {
    throw new CliError(`There is no update for ${wrong}. See: brk updates list`);
  }
  return all ? openUpdates(state) : state.updates.filter(({ id }) => ids.includes(id));
}

/** Waits until no other update runs, because two installers at once get in each other's way. */
async function takeTurn(context: CliContext): Promise<() => Promise<void>> {
  for (let tries = 0; ; tries++) {
    try {
      return await beTheOnlyOne(context.home, undefined, "update");
    } catch (error) {
      if (!(error instanceof CliError) || error.exitCode !== ExitCode.blocked) {
        throw error;
      }
      if (tries === 0) {
        context.progress("Another update is running. This one starts when it is done.");
      }
      await context.sleep(WAIT_SECONDS);
    }
  }
}

/** `brk updates install`: the only way an update gets here, and only for what the person named. */
export async function updatesInstall(
  ids: string[],
  { all = false }: { all?: boolean },
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const chosen = choose(readUpdates(context.home), ids, all);
  const names = chosen.map(showUpdate);
  if (options.dryRun || chosen.length === 0) {
    return {
      data: { updates: chosen, dryRun: options.dryRun },
      text: names.length > 0 ? names.map((name) => `Would update ${name}`) : ["Nothing to update."],
    };
  }
  if (!(await approve(context, options, confirm, `Update ${names.join(", ")}?`))) {
    return { data: { updates: [] }, text: ["Nothing was changed."] };
  }
  const giveBack = await takeTurn(context);
  try {
    return await installNow(chosen, context);
  } finally {
    await giveBack();
  }
}

/** Installs what was chosen, without what another update did in the meantime. */
async function installNow(
  wanted: UpdateState["updates"],
  context: CliContext,
): Promise<CommandResult> {
  const { updates } = readUpdates(context.home);
  const chosen = wanted.filter(({ id }) => updates.some((update) => update.id === id));
  if (chosen.length === 0) {
    return {
      data: { updates: [], left: [], dryRun: false },
      text: ["Another update did this already."],
    };
  }
  // vk and brk come last, because npm replaces them while this runs.
  const own = ["barbarik", "vishwakarma"];
  const order = chosen
    .map(({ id }) => id)
    .sort((a, b) => Number(own.includes(a)) - Number(own.includes(b)));
  const args = ["machine", "update", ...order, "--yes"];
  const lines = plainLines(context.progress);
  const { data, ok } = await launchVk(context.home, args, resultsSchema, context, {
    allowPartial: true,
    onOutput: (text, from) => {
      // The other one is the answer for this program.
      if (from === "stderr") {
        lines.add(text);
      }
    },
  });
  lines.end();
  const state = await checkUpdates(context);
  const left = state.updates.filter(({ id }) => order.includes(id));
  const why = (id: string): string => {
    const parts = data.results.find((result) => result.id === id)?.parts ?? [];
    const reasons = parts.filter(({ status }) => ["failed", "manual"].includes(status));
    return reasons.length > 0
      ? reasons.map(({ detail }) => detail).join(" ")
      : "The old version is still there. Restart the app, then run: brk updates check";
  };
  const failed = left.map((update) => ({ ...update, reason: why(update.id) }));
  return {
    data: { updates: chosen, left: failed, dryRun: false },
    text: [
      ...chosen
        .filter(({ id }) => !left.some((update) => update.id === id))
        .map((update) => `✅ ${showUpdate(update)}`),
      ...failed.map((update) => `❌ ${showUpdate(update)} was not installed. ${update.reason}`),
    ],
    exitCode: ok && left.length === 0 ? ExitCode.success : ExitCode.error,
  };
}

/** `brk updates skip`: says nothing more about this version. The next one counts again. */
export function updatesSkip(
  ids: string[],
  { undo = false }: { undo?: boolean },
  context: CliContext,
  { dryRun }: GlobalOptions,
): CommandResult {
  const before = readUpdates(context.home);
  const chosen = choose(before, ids, false);
  const change = ({ skipped }: UpdateState): Partial<UpdateState> => ({
    skipped: {
      ...Object.fromEntries(Object.entries(skipped).filter(([id]) => !ids.includes(id))),
      ...(undo ? {} : Object.fromEntries(chosen.map(({ id, latest }) => [id, latest]))),
    },
  });
  const state = dryRun ? { ...before, ...change(before) } : changeUpdates(context.home, change);
  return answer(context, state, dryRun);
}

/** `brk updates later`: no message for some days. The list stays. */
export function updatesLater(
  { days = "1" }: { days?: string },
  context: CliContext,
  { dryRun }: GlobalOptions,
): CommandResult {
  const count = Number(days);
  if (!Number.isInteger(count) || count < 1 || count > 90) {
    throw new CliError("Use 1 to 90 days.");
  }
  const laterUntil = new Date(Date.now() + count * DAY_MS).toISOString();
  const state = dryRun
    ? { ...readUpdates(context.home), laterUntil }
    : changeUpdates(context.home, () => ({ laterUntil }));
  return answer(context, state, dryRun);
}
