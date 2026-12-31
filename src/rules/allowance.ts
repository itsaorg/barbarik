// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { AGENT_IDS } from "../device/agents.js";
import type { Allowance, Device, RepoRules } from "../types/index.js";

/** The lower of two limits. A repo does not have to set one. */
const lower = (device: number, repo: number | undefined): number =>
  Math.min(device, repo ?? device);

/**
 * What a run may do here. The stricter of repo and person wins, so neither can raise the limits
 * of the other. An agent needs a yes from both.
 */
export function allowance(rules: RepoRules, device: Device | null): Allowance {
  const agents: Allowance["agents"] = {};
  for (const id of AGENT_IDS) {
    const own = device?.agents[id];
    if (own && rules.agents.includes(id)) {
      agents[id] = { plan: own.plan, runsPerDay: lower(own.runsPerDay, rules.runsPerDay) };
    }
  }
  return {
    agents,
    limits: device && {
      minutesPerRun: lower(device.limits.minutesPerRun, rules.minutesPerRun),
      turnsPerRun: lower(device.limits.turnsPerRun, rules.turnsPerRun),
      atOnce: lower(device.limits.atOnce, rules.atOnce),
    },
    hours: device?.hours ?? null,
  };
}
