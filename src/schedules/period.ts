// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Schedule } from "../types/index.js";

/** The day, week or month of a time in UTC, so that every device gives the same answer. Sortable. */
export function periodOf(every: Schedule["every"], time: Date): string {
  const day = new Date(time);
  if (every === "week") {
    // A week starts on Monday, which is day 1.
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  }
  return day.toISOString().slice(0, every === "month" ? 7 : 10);
}
