// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { CardRun, RunHistory } from "../types/index.js";

const DAYS = 14;

/** A day such as 2027-01-02, in the calendar of this device. */
const dayOf = (date: Date): string => date.toLocaleDateString("sv-SE");

/** How often each agent started on each of the last days, and how those runs ended. */
export function historyOf(runs: CardRun[], now = new Date()): RunHistory {
  const days = Array.from({ length: DAYS }, (_, index) => {
    // The constructor also gets the end of a month right, and a day that has 23 hours.
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - DAYS + 1 + index);
    return { day: dayOf(date), claude: 0, antigravity: 0 };
  });
  const outcomes = { done: 0, failed: 0, blocked: 0, stopped: 0 };
  for (const { agent, startedAt, outcome } of runs) {
    const day = days.find((one) => one.day === dayOf(new Date(startedAt)));
    if (!day) {
      continue;
    }
    day[agent]++;
    if (outcome !== "running") {
      outcomes[outcome]++;
    }
  }
  return { days, outcomes };
}
