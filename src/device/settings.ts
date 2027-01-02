// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import type { AgentId, Device } from "../types/index.js";
import { AGENT_IDS } from "./agents.js";
import { planSchema } from "./schema.js";

const LIMITS = {
  minutes: "minutesPerRun",
  turns: "turnsPerRun",
  "at-once": "atOnce",
  "keep-week": "keepWeek",
} as const;

/** Every name that `brk device set` takes. */
export const SETTINGS = [
  ...AGENT_IDS.flatMap((id) => [id, `${id}.runs`]),
  ...Object.keys(LIMITS),
  "hours",
  "updates",
];
const TIMES = ["day", "week", "month", "off"] as const;

/** Changes one setting. `parseDevice` checks the number or time afterwards. */
export function changeSetting(device: Device, name: string, value: string): Device {
  if (name === "hours") {
    return { ...device, hours: value === "any" ? null : value };
  }
  if (name === "updates") {
    const updates = TIMES.find((time) => time === value);
    if (!updates) {
      throw new CliError(`Use ${TIMES.join(", ")} for updates.`);
    }
    return { ...device, updates };
  }
  if (Object.hasOwn(LIMITS, name)) {
    const key = LIMITS[name as keyof typeof LIMITS];
    return { ...device, limits: { ...device.limits, [key]: Number(value) } };
  }
  const [id = "", field] = name.split(".");
  if (!SETTINGS.includes(name)) {
    throw new CliError(`There is no setting "${name}". Use one of: ${SETTINGS.join(", ")}.`);
  }
  const agent = device.agents[id as AgentId];
  if (field === "runs") {
    if (!agent) {
      throw new CliError(
        `Agents may not use ${id} yet. Allow it with: brk device set ${id} subscription`,
      );
    }
    return {
      ...device,
      agents: { ...device.agents, [id]: { ...agent, runsPerDay: Number(value) } },
    };
  }
  if (value === "off") {
    const rest = Object.entries(device.agents).filter(([key]) => key !== id);
    return { ...device, agents: Object.fromEntries(rest) };
  }
  const plan = planSchema.safeParse(value);
  if (!plan.success) {
    throw new CliError(`Use subscription, api, free or off for ${id}.`);
  }
  return {
    ...device,
    agents: { ...device.agents, [id]: { runsPerDay: 4, ...agent, plan: plan.data } },
  };
}
