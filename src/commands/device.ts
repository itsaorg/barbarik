// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, renameSync } from "node:fs";
import { CliError } from "../cli/cli-error.js";
import { AGENT_IDS, AGENTS } from "../device/agents.js";
import { deviceFile, parseDevice, readDevice, updateDevice } from "../device/profile.js";
import { changeSetting } from "../device/settings.js";
import type {
  AgentId,
  CliContext,
  CommandResult,
  Device,
  GlobalOptions,
  Questions,
} from "../types/index.js";
import { RUNNER_IDS } from "../runner/agents.js";
import { showTime } from "../runner/limits.js";
import { currentReading } from "../runner/usage.js";
import { isOnPath } from "../util/on-path.js";

const PLANS = [
  { name: "With a subscription", value: "subscription" },
  { name: "By use, with an API key", value: "api" },
  { name: "Nothing, I use the free plan", value: "free" },
] as const;
const RUNS = [
  { name: "A few: 4 a day", value: 4 },
  { name: "Some: 12 a day", value: 12 },
  { name: "Many: 40 a day", value: 40 },
];
const HOURS = [
  { name: "Any time", value: null },
  { name: "During the day, 09:00-18:00", value: "09:00-18:00" },
  { name: "Outside of that, 18:00-09:00", value: "18:00-09:00" },
];

/** The answers of a person, line by line. */
function describe(device: Device): string[] {
  const agents = AGENT_IDS.flatMap((id) => {
    const agent = device.agents[id];
    return agent
      ? [`${AGENTS[id].title.padEnd(12)} ${agent.plan}, ${String(agent.runsPerDay)} runs a day`]
      : [];
  });
  const { minutesPerRun, turnsPerRun, atOnce, keepWeek } = device.limits;
  return [
    ...(agents.length > 0 ? agents : ["Agents       none"]),
    `Each run     ${String(minutesPerRun)} minutes, ${String(turnsPerRun)} turns, ${String(atOnce)} at once`,
    `Kept for you ${String(keepWeek)}% of each weekly limit`,
    `Hours        ${device.hours ?? "any time"}`,
    `Updates      ${device.updates === "off" ? "nobody looks" : `look every ${device.updates} and at the login, and ask me`}`,
    `Watched      ${device.watched.map(({ repo }) => repo).join(", ") || "no repo"}`,
  ];
}

/** Asks the questions. Installed agents are already ticked. */
async function ask(before: Device, installed: AgentId[], questions: Questions): Promise<Device> {
  const chosen = await questions.pickSome(
    "Which of these may agents use on this device?",
    AGENT_IDS.map((id) => ({
      name: AGENTS[id].title,
      value: id,
      checked: before.agents[id] !== undefined || installed.includes(id),
    })),
  );
  const agents: Device["agents"] = {};
  for (const id of chosen) {
    const { title } = AGENTS[id];
    const plan = await questions.pickOne(`How do you pay for ${title}?`, [...PLANS]);
    const runsPerDay = await questions.pickOne(`How often may agents start ${title}?`, RUNS);
    agents[id] = { ...before.agents[id], plan, runsPerDay };
  }
  const hours = await questions.pickOne("When may agents start?", HOURS);
  return { ...before, agents, hours };
}

/** Moves a file that nobody can read out of the way, after a yes. */
async function setAsideBroken(home: string, why: Error, questions: Questions): Promise<boolean> {
  const file = deviceFile(home);
  if (!(await questions.confirm(`${why.message}\nStart again, and keep the old file as a copy?`))) {
    return false;
  }
  renameSync(file, `${file}.broken`);
  return true;
}

/** `brk device setup`: asks once what agents may use here, and keeps it outside every repo. */
export async function deviceSetup(
  context: CliContext,
  options: GlobalOptions & { again?: boolean },
  questions: Questions,
): Promise<CommandResult> {
  const file = deviceFile(context.home);
  const isPerson = context.interactive && !options.json && !options.yes && !options.dryRun;
  let before: Device | null;
  try {
    before = readDevice(context.home);
  } catch (error) {
    if (!isPerson || !(error instanceof Error)) {
      throw error;
    }
    if (!(await setAsideBroken(context.home, error, questions))) {
      return { data: { file, saved: false }, text: ["Nothing was changed."] };
    }
    before = null;
  }
  if (before && !options.again) {
    return {
      data: { file, saved: false, device: before },
      text: [
        ...describe(before),
        "Change one with `brk device set`, or answer again with --again.",
      ],
    };
  }
  const installed = AGENT_IDS.filter((id) => isOnPath(AGENTS[id].command, context));
  const start = before ?? parseDevice({}, file);
  let device: Device;
  if (isPerson) {
    device = await ask(start, installed, questions);
  } else if (options.yes || options.dryRun) {
    const agents = Object.fromEntries(installed.map((id) => [id, start.agents[id] ?? {}]));
    device = parseDevice({ ...start, agents: { ...start.agents, ...agents } }, file);
  } else {
    throw new CliError(
      "Run this in a terminal to answer the questions, or pass --yes to allow every installed agent a few runs a day.",
    );
  }
  if (options.dryRun) {
    return {
      data: { file, saved: false, device, dryRun: true },
      text: ["Would save:", ...describe(device)],
    };
  }
  const saved = updateDevice(context.home, (now) => ({
    ...now,
    agents: device.agents,
    hours: device.hours,
  }));
  return {
    data: { file, saved: true, device: saved },
    text: [...describe(saved), `Saved in ${file}`],
  };
}

/** `brk device show` */
export function deviceShow(context: CliContext): CommandResult {
  const file = deviceFile(context.home);
  const device = readDevice(context.home);
  return {
    data: { file: existsSync(file) ? file : null, device },
    text: device
      ? describe(device)
      : ["Nothing is set yet. Answer the questions with: brk device setup"],
  };
}

/** `brk device limits`: how much of each plan is used. Asking uses none of it. */
export function deviceLimits(context: CliContext): CommandResult {
  const device = readDevice(context.home) ?? parseDevice({}, "An empty device");
  const { keepWeek } = device.limits;
  const allowed = RUNNER_IDS.filter((id) => device.agents[id] !== undefined);
  const now = new Date();
  const readings = (allowed.length > 0 ? allowed : RUNNER_IDS)
    .filter((id) => isOnPath(AGENTS[id].command, context))
    .map((id) => currentReading(id, device.agents[id]?.plan ?? "subscription", context));
  const agents = readings.map(({ agent, at, plan, windows }) => ({
    ...{ agent, plan, readAt: at, isReadable: windows.length > 0 },
    windows: windows.map(({ window, group, used, resetsAt }) => ({
      ...{ window, group, usedPercent: Math.round(used * 100), resetsAt },
    })),
  }));
  const text = agents.flatMap(({ agent, plan, readAt, isReadable, windows }) => [
    `${AGENTS[agent].title}${plan === null ? "" : ` (${plan})`}, read at ${showTime(new Date(readAt), now)}`,
    ...(isReadable ? [] : ["  The limits are not readable"]),
    ...windows.map(({ window, group, usedPercent, resetsAt }) => {
      const name = `${window === "5h" ? "5-hour" : "Weekly"}${group === null ? "" : `, ${group}`}`;
      const resets = resetsAt === null ? "" : `, resets at ${showTime(new Date(resetsAt), now)}`;
      return `  ${name}: ${String(usedPercent)}% used${resets}`;
    }),
  ]);
  return {
    data: { keepWeek, agents },
    text:
      agents.length > 0
        ? [...text, `${String(keepWeek)}% of each weekly limit is kept for you.`]
        : ["No agent is installed."],
  };
}

/** `brk device set` */
export function deviceSet(
  name: string,
  value: string,
  context: CliContext,
  options: GlobalOptions,
): CommandResult {
  const file = deviceFile(context.home);
  const change = (device: Device) => changeSetting(device, name, value);
  const device = options.dryRun
    ? parseDevice(change(readDevice(context.home) ?? parseDevice({}, file)), "The new value")
    : updateDevice(context.home, change);
  return {
    data: { file, device, dryRun: options.dryRun },
    text: [options.dryRun ? "Would save:" : `Saved in ${file}`, ...describe(device)],
  };
}
