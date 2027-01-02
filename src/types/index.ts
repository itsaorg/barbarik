// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { z } from "zod";
import type { brkConfigSchema } from "../config/schema.js";
import type { deviceSchema } from "../device/schema.js";
import type { scheduleSchema } from "../schedules/schema.js";

/** A validated `brk.json`, with defaults filled in. */
export type BrkConfig = z.infer<typeof brkConfigSchema>;

/** One of the four subagents. */
export type SubagentName = keyof BrkConfig["subagents"];

/** A model a subagent can run on. `local` is the local model that fits the machine. */
export type ModelName = BrkConfig["subagents"][SubagentName]["models"][number];

/** The config of a repo. A repo without `brk.json` gets the defaults, and `file` is null. */
export interface LoadedConfig {
  config: BrkConfig;
  file: string | null;
}

/** The outcome of one child process. */
export interface ExecResult {
  /** Exit code, or null when the program could not start or took too long. */
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Runs a program without a shell. Tests pass a fake one. */
export type Exec = (
  file: string,
  args: string[],
  cwd: string,
  options?: { input?: string; timeoutMs?: number; env?: Record<string, string | undefined> },
) => ExecResult;

/** Runs a program a person can watch, and returns its exit code. Null means it did not start. */
export type Run = (command: [string, ...string[]], cwd: string) => number | null;

/** How a program ended that ran next to other work. */
export interface LaunchResult extends ExecResult {
  /** Why Barbarik ended it: it took too long, or somebody asked. Null when it ended by itself. */
  stopped: "time" | "signal" | null;
}

/** Runs a program that takes long, so that other things can happen meanwhile. */
export type Launch = (
  file: string,
  args: string[],
  cwd: string,
  options?: {
    input?: string;
    timeoutMs?: number;
    /** Undefined takes a variable away. */
    env?: Record<string, string | undefined>;
    signal?: AbortSignal;
    /** Gets the number of the program as soon as it runs. */
    onStart?: (pid: number) => void;
    /** Gets each part of the output as soon as it is there, errors included. */
    onOutput?: (text: string, from: "stdout" | "stderr") => void;
  },
) => Promise<LaunchResult>;

/** What `brk setup` did about one thing. */
export interface SetupStep {
  id: string;
  status: "ready" | "done" | "planned" | "skipped" | "failed";
  detail: string;
}

/** Options every command accepts. */
export interface GlobalOptions {
  yes: boolean;
  json: boolean;
  dryRun: boolean;
  verbose: boolean;
  quiet?: boolean;
}

/** Everything a command needs from the outside, so tests can replace it. */
export interface CliContext {
  cwd: string;
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
  /** Whether a person can answer questions. */
  interactive: boolean;
  /** Whether stderr is a terminal, so a person sees each step. */
  terminal?: boolean;
  /** Says what a long command does or waits for. `runCli` lets `--quiet` turn it off. */
  progress: (text: string) => void;
  /** The home folder of the person. */
  home: string;
  /** The packages inside this copy of Barbarik. */
  ownModules: string;
  exec: Exec;
  run: Run;
  launch: Launch;
  /** Waits, or less when the signal comes. Tests return at once. */
  sleep: (seconds: number, signal?: AbortSignal) => Promise<void>;
  /** A signal for when somebody ends the program, as with Ctrl+C. */
  whenStopped: () => AbortSignal;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

/** What a command returns. `data` is for `--json`, `text` is for people. */
export interface CommandResult {
  data: Record<string, unknown>;
  text: string[];
  warnings?: string[];
  exitCode?: 0 | 1 | 2;
}

/** Asks a yes or no question. */
export type Confirm = (message: string) => Promise<boolean>;

/** The coding agents that Barbarik can start. */
export type AgentId = "claude" | "antigravity" | "grok";

/** A tool that vk and brk work with. */
export interface ToolInfo {
  id: string;
  title: string;
  /** What it is there for, in a few words. */
  about: string;
  command: string;
  /** What vk calls its installer. */
  vkTool: string;
  /** Whether nothing works without it. */
  isNeeded: boolean;
  hasSignIn: boolean;
}

/** How a tool is doing on this device. */
export interface ToolState {
  id: string;
  title: string;
  about: string;
  vkTool: string | null;
  version: string | null;
  isInstalled: boolean;
  /** Whether nothing works without it, or the person lets agents use it. */
  isUsed: boolean;
  /** Null when it has no sign-in, or cannot tell. */
  signedIn: boolean | null;
  state: "good" | "problem" | "missing";
  detail: string;
  /** The command that helps. */
  fix: string | null;
}

/** What one person allows on one device. It never goes into a repo. */
export type Device = z.infer<typeof deviceSchema>;

/** What a repo says about the agents that work in it. */
export type RepoRules = BrkConfig["rules"];

/** What a run may do, after the rules of the repo and of the person. */
export interface Allowance {
  agents: Partial<Record<AgentId, { plan: string; runsPerDay: number }>>;
  /** Null until a person answered the questions. */
  limits: Pick<Device["limits"], "minutesPerRun" | "turnsPerRun" | "atOnce"> | null;
  hours: string | null;
}

/** Asks a person. Tests answer instead. */
export interface Questions {
  confirm: Confirm;
  pickOne: <T>(message: string, choices: { name: string; value: T }[]) => Promise<T>;
  pickSome: <T>(
    message: string,
    choices: { name: string; value: T; checked?: boolean }[],
  ) => Promise<T[]>;
}

/** The tools that Barbarik writes subagents for. */
export type AgentTool = "claude" | "antigravity";

/** What a subagent is for, and its tools in the words of each program. */
export interface SubagentSpec {
  description: string;
  claudeTools: string[];
  antigravityTools: string[];
}

/** One thing `brk init` does. Paths start at the root of the repo and use `/`. */
export type InitChange =
  | { kind: "write"; path: string; content: string }
  | { kind: "link"; path: string; target: string }
  | { kind: "unlink"; path: string };

/** A subagent that a local model can stand in for. `sutradhar` always needs a cloud model. */
export type LocalJob = Exclude<SubagentName, "sutradhar">;

/** A model that Barbarik knows, from the library of Ollama. */
export interface LocalModel {
  name: string;
  /** Size of the download. */
  bytes: number;
  /** The smallest video memory tier it fits, in GB. */
  tier: number;
  job: LocalJob;
}

/** What Barbarik needs to know about a machine. A tier of 0 means that it has no usable GPU. */
export interface Hardware {
  tier: number;
  ramBytes: number;
  /** Free space where Ollama keeps its models, or null when nobody knows. */
  freeBytes: number | null;
}

/** A model that Ollama has on this machine. */
export interface InstalledModel {
  name: string;
  bytes: number;
  digest: string;
}

/** What `brk models:bench` measured. It counts only for the same digest. */
export interface BenchResult {
  digest: string;
  tokensPerSecond: number;
  /** How many of the tool tasks went right, and how many there were. */
  passed: number;
  tasks: number;
}

/** What Barbarik remembers about models on this machine. */
export interface ModelMemory {
  /** The models that Barbarik downloaded. Only these may be pruned without naming them. */
  pulled: string[];
  bench: Record<string, BenchResult>;
}

/** One message in a conversation with a local model. */
export interface ChatMessage {
  role: string;
  content: string;
  [key: string]: unknown;
}

/** What changed on a branch since its base. Paths start at the root of the repo. */
export interface BranchChange {
  base: string;
  text: string;
  files: string[];
  untracked: string[];
}

/** Who does a task. `model` is null when nothing on the list works here. */
export interface Route {
  subagent: SubagentName;
  model: ModelName | null;
  /** The local model, when `model` is `local`. */
  local: string | null;
  skipped: { model: ModelName; reason: string }[];
}

/** One repo of a workspace. */
export interface WorkspaceRepo {
  /** The folder, seen from the folder of the workspace. */
  path: string;
  /** The name on GitHub, such as `acme/app`. */
  repo: string;
  /** The branch to start on. Without it: the default branch on GitHub. */
  branch?: string | undefined;
}

/** A list of repos that belong in one folder. */
export interface Workspace {
  name: string;
  repos: WorkspaceRepo[];
}

/** What is in the folder of a repo. `blocked` means that something else is there. */
export type RepoPlace =
  { state: "present" } | { state: "missing" } | { state: "blocked"; reason: string };

/** A skill in this package, with the text that goes to a repo or a device. */
export interface PackagedSkill {
  name: string;
  content: string;
}

/** Everything that goes into the file of a subagent. */
export interface AgentFile extends SubagentSpec {
  name: string;
  models: ModelName[];
  text: string;
}

/** A pack in a repo, as `.barbarik/packs.json` remembers it. */
export interface InstalledPack {
  repo: string;
  commit: string;
  skills: string[];
  /** Every file with its SHA-256, so that an edit by a person is noticed. */
  files: Record<string, string>;
}

/** A pack that was read from GitHub. The files are the ones that go into a repo. */
export interface Pack {
  repo: string;
  commit: string;
  skills: string[];
  subagents: string[];
  files: Map<string, Buffer>;
}

/** A card on the board, as vk gives it. `repo` is null in a repo without GitHub. */
export interface Card {
  repo: string | null;
  number: number;
  title: string;
  url: string | null;
  status: string;
  priority: string | null;
  role: string | null;
  agent: string | null;
  labels: string[];
  /** The login whose assignment counts as the claim, in a repo without write access. */
  assigned?: string;
}

/** A claimed card with its branch. `claim` is null when vk gave no id. */
export interface TakenCard {
  branch: string;
  path: string;
  role: string | null;
  claim: string | null;
}

/** The agents that `brk run` can start without a person. */
export type RunnerId = Exclude<AgentId, "grok">;

/** Something that somebody wrote on GitHub. */
export interface Said {
  /** Null when the account is gone. */
  login: string | null;
  /** Whether this person may change the repo. Only then it counts as a request. */
  canWrite: boolean;
  text: string;
}

/** What people wrote on a card. */
export interface Talk {
  title: string;
  card: Said;
  comments: Said[];
}

/** The Git settings and hooks of a repo, as they were before an agent started. */
export interface GitLocks {
  folder: string;
  config: Buffer;
  settings: string;
  hooks: Map<string, Buffer>;
}

/** Something that an agent could do now. */
export interface Task {
  /** One line for people. */
  text: string;
  /** `owner/repo#number` of the card or pull request. */
  name: string;
  url: string | null;
  card: Card | null;
  /** Chooses the agent, or says why nobody can do it. */
  plan: () => { agent: RunnerId; start: (stopped: AbortSignal) => Promise<WorkResult> } | string;
}

/** What one look found to do next. */
export interface Looked {
  found: ({ task: Task } & Exclude<ReturnType<Task["plan"]>, string>) | null;
  reasons: string[];
}

/** What is wrong with a pull request, and everything to repair it. */
export interface Repair {
  why: "request" | "conflict" | "checks";
  pull: OwnPull;
  now: PullState;
  talk: PullTalk;
}

/** Who works in a repo, with which limits. */
export interface Assignment {
  /** The checkout of the repo that the person watches. */
  root: string;
  /** The name on GitHub. */
  repo: string;
  agent: RunnerId;
  plan: string;
  /** Where branches go without write access. */
  fork: Fork | null;
  config: BrkConfig;
  limits: NonNullable<Allowance["limits"]>;
}

/** One card, and who does it. */
export interface Job extends Assignment {
  card: Card;
  /** What an earlier try left. */
  unfinished: Unfinished | null;
}

/** What a watched repo gave at the last look. */
export interface Seen {
  etag: string | null;
  cards: Card[];
}

/** What an agent gets to do. */
export interface AgentTask {
  /** The folder to work in. */
  folder: string;
  /** Where Git keeps the data of the repo. All worktrees share it. */
  gitFolder: string;
  prompt: string;
  /** Null leaves the choice to the program. */
  model: string | null;
  turns: number;
  minutes: number;
  env: Record<string, string | undefined>;
  onStart?: (pid: number) => void;
}

/** What an agent says at the end. `blocked` means that a person has to answer first. */
export interface AgentAnswer {
  outcome: "done" | "blocked";
  title: string;
  body: string;
}

/** Why an agent cannot work for now, and until when. Null means that nobody knows. */
export interface Pause {
  why: "limit" | "signed-out";
  text: string;
  until: string | null;
}

/** One limit of a plan, and how much of it is used, from 0 to 1. */
export interface PlanWindow {
  window: "5h" | "week";
  /** The models that share it, or null when all do. */
  group: string | null;
  used: number;
  resetsAt: string | null;
}

/** What was read about a plan at one time. Without windows, it was not readable. */
export interface PlanReading {
  agent: RunnerId;
  at: string;
  plan: string | null;
  windows: PlanWindow[];
}

/** How a run of an agent ended. `answer` is null when it failed. */
export interface AgentResult {
  answer: AgentAnswer | null;
  reason: string;
  /** Set when the card is not the problem, but the plan or the sign-in. */
  pause?: Pause;
  /** When the sign-in ends, if the program says so. */
  signInEnds?: string;
  /** The limits of the plan, if the run reports them. */
  windows?: PlanWindow[];
  /** What the run used, read and written, if the program says so. */
  tokens?: number;
}

/** What became of a card. */
export interface WorkResult {
  /** `nothing` is a schedule without news. `retry` comes after the first failure, and `paused` when the plan or sign-in is used up. */
  outcome: "published" | "nothing" | "blocked" | "failed" | "retry" | "paused" | "lost" | "stopped";
  detail: string;
  /** The pull request. */
  url: string | null;
}

/**
 * A card that Barbarik started and did not finish, and everything to go on with it. The path is
 * empty between the first step and the worktree.
 */
export interface Unfinished {
  repo: string;
  card: Card;
  branch: string;
  path: string;
  role: string | null;
  /** The claim of this device, or null after the card was given back. */
  claim: string | null;
  /** The commit that the branch started from. */
  start: string;
  /** How often an agent failed, and what went wrong. */
  problems: string[];
  /** Whether the packages in the folder are installed. */
  isReady: boolean;
  /** The answer of an agent whose commits are fine, but not yet in a pull request. */
  answer: AgentAnswer | null;
  /** The agent that works on it now. It can outlive a `brk run` that crashed. */
  process: { pid: number; startedAt: string } | null;
  since: string;
}

/** A pull request that Barbarik opened on this device. */
export interface OwnPull {
  repo: string;
  number: number;
  url: string;
  branch: string;
  /** `origin`, or the address of a fork. */
  remote: string;
  path: string;
  role: string | null;
  /** What did not work since everything was fine, or since a person asked for something new. */
  problems: string[];
  tries: number;
  /** The time of the last request of a person that is answered. */
  answeredAt: string;
  /** The commit that waits for a person, after too many tries. */
  waitsAt: string | null;
  process: Unfinished["process"];
}

/** A review that waits on this device for the person who was asked for it. */
export interface ReviewDraft {
  repo: string;
  number: number;
  title: string;
  url: string;
  commit: string;
  /** Null when no draft could be written. */
  file: string | null;
}

/** An open pull request, as vk shows it. */
export interface PullState {
  number: number;
  title: string;
  url: string;
  branch: string;
  base: string;
  commit: string;
  draft: boolean;
  checks: "green" | "failed" | "pending" | "none";
  /** Null while GitHub still works it out. */
  conflict: boolean | null;
}

/** Something that a person wrote on a pull request. */
export interface PullNote extends Said {
  at: string;
  /** Whether it asks for a change: a review that does, or a comment that starts with `brk:`. */
  asks: boolean;
}

/** What people wrote on a pull request. */
export interface PullTalk {
  title: string;
  text: Said;
  notes: PullNote[];
}

/** One start of an agent, for `brk log`. */
export interface CardRun extends RunRecord {
  agent: RunnerId;
  detail: string;
  url: string | null;
  /** Missing while it runs, and when the program gave no count. */
  tokens?: number | undefined;
}

/** A schedule of a repo, as it is in `.barbarik/schedules/`. */
export type Schedule = z.infer<typeof scheduleSchema>;

/** When a schedule ran last, on any device. It is kept in a ref on origin. */
export interface ScheduleMark {
  commit: string;
  /** When the last run started. */
  at: string;
  state: "running" | "done";
  /** How often this run failed. */
  tries: number;
  /** When another device may take over a run that did not end. */
  until: string;
  /** The issue with the reports. */
  issue: number | null;
  /** What the last report was about, so that nothing is reported twice. */
  seen: string | null;
}

/** What a schedule found before an agent starts. */
export interface LookedAt {
  /** Changes when there is something new. */
  key: string;
  facts: string[];
  said: Said[];
}

/** Regular work of the device, which needs no agent. */
/** A newer version of a tool or an app that is installed. */
export interface Update {
  id: string;
  title: string;
  kind: "tool" | "app";
  version: string | null;
  latest: string;
}

/** What `~/.barbarik/updates.json` holds. */
export interface UpdateState {
  checkedAt: string | null;
  updates: Update[];
  /** The version of each id that the person does not want. */
  skipped: Record<string, string>;
  /** The version of each id that the person has heard about. */
  told: Record<string, string>;
  /** No message before this time. */
  laterUntil: string | null;
}

export type Chore = "sign-ins" | "clean-up" | "updates";

/** The copy of a repo that belongs to the person, and the address where Git pushes to. */
export type Fork = NonNullable<Device["watched"][number]["fork"]>;

/** What became of an issue in a repo without write access. The board there cannot be changed. */
export interface AssignedCard {
  repo: string;
  number: number;
  state: "published" | "blocked";
  at: string;
}

/** A folder that Barbarik made for a pull request. */
export interface OwnFolder {
  repo: string;
  root: string;
  path: string;
  branch: string;
  /** The number of the pull request. */
  number: number;
}

/** What `brk run` remembers on this device, in `~/.barbarik/runs.json`. */
export interface Journal {
  runs: CardRun[];
  unfinished: Unfinished[];
  pulls: OwnPull[];
  reviews: ReviewDraft[];
  folders: OwnFolder[];
  assigned: AssignedCard[];
  /** When each chore was done last, and what a person should know from it. */
  chores: Partial<Record<Chore, { at: string; notes: string[] }>>;
  pauses: Partial<Record<RunnerId, Pause>>;
  /** When each sign-in ends, where the program says so. */
  signInEnds: Partial<Record<RunnerId, string>>;
  /** Since when nothing new may start, after `brk pause`. */
  pausedSince: string | null;
  /** What `brk run` does right now. Null when it does not run. */
  now: {
    pid: number;
    since: string;
    card: string | null;
    text: string;
    /** Whether the system started it at the login. */
    background: boolean;
    /** Why something that could be done is not done. */
    reasons: string[];
  } | null;
}

/** Who wants a card. */
export interface Who {
  agent?: string | undefined;
  role?: string | undefined;
}

/** What `brk init` would do, what it leaves alone, and what it cannot fix. */
export interface InitPlan {
  changes: InitChange[];
  kept: string[];
  problems: string[];
}

/** Runs one command and prints what it returns. */
export type Runner = (
  action: (options: GlobalOptions) => CommandResult | Promise<CommandResult>,
) => Promise<void>;

/** How a system starts a program at the login of a person. */
export interface LoginService {
  /** What it is called there. */
  title: string;
  file: string;
  encoding: "utf8" | "utf16le";
  text: string;
  /** A second way, for when the system refuses the first. */
  otherText?: string;
  /** Commands that make the system read the file. */
  on: string[][];
  /** Starts it now. Null when `on` does that. */
  start: string[] | null;
  off: string[][];
  /** A last command, after the file is gone. */
  after?: string[];
  /** Ends with 0 when it is on. */
  ask: string[];
}

/** A copy of Barbarik that a repo pins, or the one for all folders. */
export interface LocalInstall {
  root: string;
  /** The JavaScript file to run with Node.js. */
  main: string;
  version: string;
}

/** The copy of vk that Barbarik calls. */
export interface VkInstall {
  /** The JavaScript file to run with Node.js. */
  main: string;
  version: string;
  /** `repo` is the copy a repo pins, `global` the one on PATH. */
  source: "repo" | "global";
}

/** One run of a subagent. `brk run` writes them. */
export interface RunRecord {
  id: string;
  subagent: SubagentName;
  model: string;
  /** The card, for example `acme/app#12`, or null for work without one. */
  card: string | null;
  /** Times in ISO 8601. `endedAt` is null while it runs. */
  startedAt: string;
  endedAt: string | null;
  outcome: "running" | "done" | "failed" | "blocked" | "stopped";
}

/** An add-on for Barbarik. Nothing loads these yet. */
export interface AddOn {
  name: string;
  version: string;
  /** Folder with one folder for each skill. */
  skills?: string;
  /** Folder with one file for each subagent. */
  subagents?: string;
  /** Called when a run starts and when it ends. */
  onRun?: (record: RunRecord) => void | Promise<void>;
}

/** One command of `vk` or `brk`, as `vk commands` and `brk commands` give it. */
export interface CommandInfo {
  /** The words after the name of the program, such as `config init` or `gh:pr:list`. */
  name: string;
  description: string;
  /** It only looks, it changes something, or it needs a person in a terminal. */
  kind: "look" | "change" | "terminal";
  arguments: { name: string; description: string; isRequired: boolean; isRepeatable: boolean }[];
  options: {
    flag: string;
    flags: string;
    description: string;
    takesValue: boolean;
    isRequired: boolean;
    isRepeatable: boolean;
    default: string | null;
  }[];
}

/** What the page asks for: one command, with what the person wrote into its form. */
export interface PageRequest {
  tool: "vk" | "brk";
  command: string;
  folder: string;
  /** By the name of an argument or the flag of an option. A flag without a value has an empty list. */
  values: Record<string, string[]>;
  /** Show what would change, do it, or answer the page with JSON. */
  mode: "preview" | "run" | "data";
  /** Also show every program that runs. */
  steps: boolean;
}

/** A command that the page started. */
export interface PageJob {
  id: number;
  /** The command line, for a person who wants to type it. */
  line: string;
  folder: string;
  mode: PageRequest["mode"];
  startedAt: string;
  isRunning: boolean;
  code: number | null;
  output: string;
  /** The answer to a question of the page. */
  data: unknown;
}

/** The commands that the page can start, and the ones that it started. */
export interface PageJobs {
  commands: (
    folder: string,
  ) => Promise<{ vk: CommandInfo[]; brk: CommandInfo[]; problem: string | null }>;
  start: (request: PageRequest) => Promise<number>;
  read: (id: number) => PageJob;
  list: () => Omit<PageJob, "output" | "data">[];
  stop: (id: number) => void;
  /** Starts nothing new, and waits for updates and installations. Says so first when one runs. */
  finish: (isAll: boolean, onWait: () => void) => Promise<void>;
  stopAll: () => Promise<void>;
}

/** One file that `brk ui` serves. */
export interface Page {
  type: string;
  body: Buffer;
  /** The content rules of this file. */
  rules: string;
}

/** The runs of the last days, for the charts. */
export interface RunHistory {
  days: ({ day: string } & Record<RunnerId, number>)[];
  outcomes: Record<Exclude<CardRun["outcome"], "running">, number>;
  /** The tokens of the same days. `uncounted` are runs that ended without a count. */
  tokens: {
    days: ({ day: string } & Record<RunnerId, number>)[];
    repos: { repo: string; tokens: number }[];
    uncounted: number;
  };
}

/** One limit of a plan as the page shows it, from the latest reading that has it. */
export interface PlanLimit extends PlanWindow {
  /** When it was read. */
  at: string;
  /** What was used at earlier times of the same week. Empty for the 5-hour limit. */
  points: { at: string; used: number }[];
  /** How the week goes on at the same speed, when its start is known and it has not reset. */
  pace: { perDay: number; atReset: number; emptyAt: string | null } | null;
}

/** The limits of one agent. Without limits, no reading could read any. */
export interface PlanState {
  agent: RunnerId;
  /** When the agent was asked last. */
  at: string;
  limits: PlanLimit[];
}

/** How full and how busy this device is. */
export interface SystemState {
  memory: { total: number; free: number };
  /** How long all processors worked and rested since the start of the device. */
  cpu: { busy: number; idle: number };
  disks: { mount: string; total: number; free: number }[];
}

/** What the page can ask for. */
export interface PageActions {
  state: () => object;
  pause: () => void;
  resume: () => void;
  jobs: PageJobs;
}

/** A server that runs, and how to end it. */
export interface PageServer {
  port: number;
  close: () => Promise<void>;
}

/** Where the page is, and the secret that opens it. It lies in the home folder. */
export interface PageDoor {
  port: number;
  secret: string;
}

/** The page with its commands. After an update, `end` also waits for commands that only look. */
export interface Panel {
  port: number;
  end: (isUpdate: boolean) => Promise<void>;
}

/** The thread that serves the page. */
export type PageThread = Pick<Panel, "end">;
