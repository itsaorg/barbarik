// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { AGENT_NAMES } from "./agents";
import { showPercent, showTime } from "./format";
import type { AgentId, PlanLimit, PlanState } from "./types";

export interface NamedLimit extends PlanLimit {
  agent: AgentId;
  name: string;
}

/** Every limit of every agent, with its name. */
export const limitsOf = (plans: PlanState[]): NamedLimit[] =>
  plans.flatMap(({ agent, limits }) =>
    limits.map((limit) => ({
      ...limit,
      agent,
      name: [AGENT_NAMES[agent], limit.window === "week" ? "week" : "5 hours", limit.group]
        .filter(Boolean)
        .join(", "),
    })),
  );

export const hasReset = ({ resetsAt }: PlanLimit, now = Date.now()): boolean =>
  resetsAt !== null && new Date(resetsAt).getTime() <= now;

/** What is left, from 0 to 1. After a reset, the old reading says nothing. */
export const leftOf = (limit: PlanLimit, now = Date.now()): number | null =>
  hasReset(limit, now) ? null : Math.max(0, 1 - limit.used);

export const showLeft = (limit: PlanLimit, now = Date.now()): string => {
  const left = leftOf(limit, now);
  return left === null ? "–" : showPercent(left);
};

export const showReset = (limit: PlanLimit, now = Date.now()): string => {
  if (limit.resetsAt === null) {
    return "Reset time unknown";
  }
  return hasReset(limit, now)
    ? "Has reset since it was read"
    : `Resets ${showTime(limit.resetsAt)}`;
};

/** Whether the week lasts until its reset, in words. */
export function showPace(limit: PlanLimit, now = Date.now()): string {
  if (hasReset(limit, now)) {
    return "The week has reset since the last reading. Read the limits again.";
  }
  if (!limit.pace) {
    return "The reading does not say when the week started, so there is no telling if it lasts.";
  }
  const { perDay, atReset, emptyAt } = limit.pace;
  const speed = `${showPercent(perDay)} of the week a day.`;
  return emptyAt === null
    ? `${speed} At this speed it lasts until the reset, with ${showPercent(1 - atReset)} left.`
    : `${speed} At this speed it does not last: it is used up ${showTime(emptyAt)}.`;
}
