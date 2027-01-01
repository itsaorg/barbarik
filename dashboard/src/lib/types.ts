// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/** What the server of `brk ui` and the commands answer, as far as the pages use it. */

export type AgentId = "claude" | "antigravity";
export type Outcome = "running" | "done" | "failed" | "blocked" | "stopped";
export type ToolName = "vk" | "brk";

export interface Run {
  id: string;
  subagent: string;
  model: string;
  card: string | null;
  agent: AgentId;
  startedAt: string;
  endedAt: string | null;
  outcome: Outcome;
  detail: string;
  url: string | null;
}

export interface Job {
  id: number;
  line: string;
  folder: string;
  mode: "preview" | "run" | "data";
  startedAt: string;
  isRunning: boolean;
  code: number | null;
}

export interface JobDetail extends Job {
  output: string;
  data: unknown;
}

export interface AgentState {
  agent: AgentId;
  runsToday: number;
  runsPerDay: number;
  pause: { text: string; until: string | null } | null;
  signInEnds: string | null;
}

export interface SystemState {
  memory: { total: number; free: number };
  /** How long all processors have worked and rested since the start. */
  cpu: { busy: number; idle: number };
  disks: { mount: string; total: number; free: number }[];
}

export interface PanelState {
  folders: string[];
  jobs: Job[];
  status: {
    running: boolean;
    atLogin: boolean;
    now: { since: string; card: string | null; text: string } | null;
    pausedSince: string | null;
    agents: AgentState[];
    reasons: string[];
    notes: string[];
    pulls: { pull: string; url: string; tries: number; needsPerson: boolean }[];
    reviews: { repo: string; number: number; title: string; url: string; file: string | null }[];
    unfinished: { card: string; branch: string; path: string; problems: string[] }[];
  };
  limits: { minutesPerRun: number; turnsPerRun: number; atOnce: number } | null;
  hours: string | null;
  watched: { repo: string; folder: string; account: string | null; isThere: boolean }[];
  runs: Run[];
  history: {
    days: ({ day: string } & Record<AgentId, number>)[];
    outcomes: Record<Exclude<Outcome, "running">, number>;
  };
  system: SystemState;
}

export interface Option {
  flag: string;
  flags: string;
  description: string;
  takesValue: boolean;
  isRequired: boolean;
  isRepeatable: boolean;
  default: string | null;
}

export interface Argument {
  name: string;
  description: string;
  isRequired: boolean;
  isRepeatable: boolean;
}

export interface CommandInfo {
  name: string;
  description: string;
  kind: "look" | "change" | "terminal";
  arguments: Argument[];
  options: Option[];
}

export interface Commands {
  vk: CommandInfo[];
  brk: CommandInfo[];
  problem: string | null;
}

export interface ToolState {
  id: string;
  title: string;
  about: string;
  vkTool: string | null;
  version: string | null;
  isInstalled: boolean;
  isUsed: boolean;
  signedIn: boolean | null;
  state: "good" | "problem" | "missing";
  detail: string;
  fix: string | null;
}

export interface Check {
  id: string;
  state: "ok" | "warn" | "fail";
  detail: string;
  fix: string | null;
}

export interface Hardware {
  cpu: { model: string; threads: number };
  ramBytes: number;
  gpus: { name: string; vramBytes: number | null }[];
  modelTier: number;
}

export interface Card {
  repo: string;
  number: number;
  title: string;
  url: string;
  status: string | null;
  priority: string | null;
  role: string | null;
  agent: string | null;
  assignees: string[];
}

export interface Pull {
  number: number;
  title: string;
  url: string;
  checkState: string;
  review: string | null;
  conflict: boolean;
  draft: boolean;
}

export interface Model {
  job: string;
  name: string;
  bytes: number;
  fits: boolean;
  installed: boolean;
  used: boolean;
  bench: { tokensPerSecond: number; passed: number; tasks: number } | null;
}

export interface Schedule {
  name: string;
  title: string;
  every: string;
  lastRun: string | null;
}
