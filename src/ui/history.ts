// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { CardRun, RunHistory } from "../types/index.js";

const DAYS = 14;

/** A day such as 2027-01-02, in the calendar of this device. */
const dayOf = (date: Date): string => date.toLocaleDateString("sv-SE");

/** What each of the last days and agents did, how the runs ended, and what they used. */
export function historyOf(runs: CardRun[], now = new Date()): RunHistory {
  const empty = () =>
    Array.from({ length: DAYS }, (_, index) => {
      // The constructor also gets the end of a month right, and a day that has 23 hours.
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - DAYS + 1 + index);
      return { day: dayOf(date), claude: 0, antigravity: 0 };
    });
  const days = empty();
  const used = empty();
  const repos = new Map<string, number>();
  let uncounted = 0;
  const outcomes = { done: 0, failed: 0, blocked: 0, stopped: 0 };
  for (const { agent, card, startedAt, outcome, tokens } of runs) {
    const index = days.findIndex((one) => one.day === dayOf(new Date(startedAt)));
    const day = days[index];
    const spent = used[index];
    if (!day || !spent) {
      continue;
    }
    day[agent]++;
    if (outcome !== "running") {
      outcomes[outcome]++;
    }
    if (tokens === undefined) {
      uncounted += outcome === "running" ? 0 : 1;
      continue;
    }
    spent[agent] += tokens;
    const repo = card?.split("#")[0] ?? "No repo";
    repos.set(repo, (repos.get(repo) ?? 0) + tokens);
  }
  const shares = [...repos].map(([repo, tokens]) => ({ repo, tokens }));
  shares.sort((a, b) => b.tokens - a.tokens);
  return { days, outcomes, tokens: { days: used, repos: shares, uncounted } };
}
