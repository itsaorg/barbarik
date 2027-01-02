// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { PlanLimit, PlanReading, PlanState, RunnerId } from "../types/index.js";

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

type Found = PlanReading["windows"][number] & { at: string };

/** The readings of one week, one for each hour. */
function pointsOf(found: Found[], start: number): PlanLimit["points"] {
  const hours = new Map<number, PlanLimit["points"][number]>();
  for (const { at, used } of found) {
    const time = new Date(at).getTime();
    if (time >= start && time <= start + WEEK) {
      hours.set(Math.floor(time / HOUR), { at, used });
    }
  }
  return [...hours.values()];
}

/** One limit, from everything that was read about it. `last` is the newest. */
function limitOf(found: Found[], last: Found, now: Date): PlanLimit {
  const reset = last.resetsAt === null ? null : new Date(last.resetsAt).getTime();
  if (last.window !== "week" || reset === null) {
    return { ...last, points: [], pace: null };
  }
  const start = reset - WEEK;
  const passed = new Date(last.at).getTime() - start;
  const points = pointsOf(found, start);
  if (reset <= now.getTime() || passed <= 0) {
    return { ...last, points, pace: null };
  }
  const atReset = (last.used * WEEK) / passed;
  const emptyAt = atReset > 1 ? new Date(start + passed / last.used).toISOString() : null;
  return { ...last, points, pace: { perDay: (last.used * DAY) / passed, atReset, emptyAt } };
}

/** Every limit of every agent that was read once. Nothing is asked for this. */
export function plansOf(readings: PlanReading[], now = new Date()): PlanState[] {
  return (["claude", "antigravity"] satisfies RunnerId[]).flatMap((agent) => {
    const own = readings.filter((reading) => reading.agent === agent);
    const newest = own.at(-1);
    if (!newest) {
      return [];
    }
    // A run names fewer limits than a look at the plan, so each one has its own time.
    const limits = new Map<string, Found[]>();
    for (const { at, windows } of own) {
      for (const window of windows) {
        const key = JSON.stringify([window.window, window.group]);
        limits.set(key, [...(limits.get(key) ?? []), { ...window, at }]);
      }
    }
    const shown = [...limits.values()].flatMap((found) => {
      const last = found.at(-1);
      return last ? [limitOf(found, last, now)] : [];
    });
    return [{ agent, at: newest.at, limits: shown }];
  });
}
