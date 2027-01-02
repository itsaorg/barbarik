// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { readGit, splitNames, tryGit } from "../git/run.js";
import { hideTokens } from "../output/redact.js";
import { needPerson } from "../rules/person-paths.js";
import { withTrustedRules } from "../rules/trusted-rules.js";
import type {
  AgentAnswer,
  Assignment,
  BrkConfig,
  CardRun,
  CliContext,
  Pause,
  RunnerId,
  SubagentName,
  WorkResult,
} from "../types/index.js";
import { findVk } from "../vk/find.js";
import { startAgent } from "./agents.js";
import { guardEnv, readLocks, restoreLocks } from "./guard.js";
import { countTokens, updateJournal } from "./journal.js";
import { keepRunLimits } from "./usage.js";

/** Installing and publishing both run the checks of the repo, which can take a while. */
export const LONG = 30 * 60_000;
const CLAUDE_MODELS = ["haiku", "sonnet", "opus"];
/** After this many failures, a person has to look at the card. */
export const MOST_TRIES = 2;
/** What the log calls each end. */
const LOGGED: Record<WorkResult["outcome"], CardRun["outcome"]> = {
  published: "done",
  nothing: "done",
  blocked: "blocked",
  failed: "failed",
  retry: "failed",
  paused: "stopped",
  lost: "stopped",
  stopped: "stopped",
};
/** What programs say when they cannot reach the other side. */
const OFFLINE =
  /could not resolve|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|error connecting to|no such host|network is unreachable|dial tcp|fetch failed|TLS handshake|HTTP 50[234]/i;
export const isOffline = (error: unknown): boolean =>
  error instanceof Error && OFFLINE.test(error.message);

const roleOf = ({ subagents }: BrkConfig, role: string | null): SubagentName =>
  role !== null && Object.hasOwn(subagents, role) ? (role as SubagentName) : "shilpi";

/** The first model of a role that Claude Code has. Antigravity uses the one the person chose. */
function modelFor(
  { agent, config }: Pick<Assignment, "agent" | "config">,
  role: string | null,
): string | null {
  const { models } = config.subagents[roleOf(config, role)];
  return agent === "claude" ? (models.find((item) => CLAUDE_MODELS.includes(item)) ?? null) : null;
}

/** Why the commits of an agent cannot be pushed, or null when they can. */
export function checkWork(
  folder: string,
  branch: string,
  start: string,
  context: CliContext,
): string | null {
  const ask = (...args: string[]) => readGit(folder, args, context).trim();
  if (ask("rev-parse", "--abbrev-ref", "HEAD") !== branch) {
    return `it left the branch ${branch}`;
  }
  if (tryGit(folder, ["merge-base", "--is-ancestor", start, "HEAD"], context) === null) {
    return "it rewrote commits that were there before";
  }
  if (ask("rev-list", "--count", `${start}..HEAD`) === "0") {
    return "it made no commit";
  }
  return ask("status", "--porcelain") === "" ? null : "it left changes that are not committed";
}

/** The changed files that decide what agents and workflows may do. */
export function personFiles(
  folder: string,
  start: string,
  { rules }: BrkConfig,
  context: CliContext,
): string[] {
  const args = ["diff", "--name-only", "--no-renames", "-z", `${start}..HEAD`];
  return needPerson(splitNames(readGit(folder, args, context)), rules.personPaths);
}

/** Asks for a closer look at files that decide what agents and workflows may do. */
export const personNote = (files: string[]): string =>
  files.length === 0
    ? ""
    : `\n## 👤 Needs a person\n\nThese files decide what agents and workflows may do, so this stays a draft until a person has looked at them:\n\n${files.map((file) => `- \`${file}\``).join("\n")}\n`;

/** Takes what belongs to this device out of a text that everybody can read. */
export const forEverybody = (text: string, { home }: CliContext): string =>
  hideTokens(text).replaceAll(home, "~").replaceAll(home.replaceAll("\\", "/"), "~");

/** An answer that everybody may read. Links into the folder of the agent become plain paths. */
export const tidy = ({ title, body }: AgentAnswer, folder: string, context: CliContext) => {
  const place = `${folder.replaceAll("\\", "/")}/`;
  const clean = (text: string): string =>
    forEverybody(
      text
        // With spaces written as they are, or as %20.
        .replaceAll(`${pathToFileURL(folder).href}/`, "")
        .replaceAll(`file:///${place.replace(/^\//, "")}`, "")
        .replaceAll(place, "")
        .replaceAll(path.join(folder, path.sep), ""),
      context,
    );
  // Some programs add a line about themselves, although the task asks for none.
  const text = body.replace(/^.*\bGenerated (?:with|by) \[?(?:Claude|Antigravity).*$/gim, "");
  return { title: clean(title).replace(/\s+/g, " ").trim(), body: clean(text).trim() };
};

/** How an agent calls vk in a folder. */
export const vkOf = (folder: string, context: CliContext): string =>
  findVk(folder, context).source === "repo" ? "npx --no vk" : "vk";

/** Remembers that the plan or the sign-in of an agent is used up. */
export function notePause(agent: RunnerId, pause: Pause, context: CliContext): WorkResult {
  updateJournal(context.home, ({ pauses }) => ({ pauses: { ...pauses, [agent]: pause } }));
  return { outcome: "paused", detail: pause.text, url: null };
}

/** Lets one agent work in a folder, without tokens and with Git settings put back at the end. */
export async function runAgent(
  place: Assignment,
  {
    card,
    folder,
    role,
    prompt,
    base,
    onStart,
  }: {
    /** The name of the run in the log, such as `acme/app#12`. */
    card: string;
    folder: string;
    role: string | null;
    prompt: string;
    base: string;
    onStart: (pid: number) => void;
  },
  context: CliContext,
  signal: AbortSignal,
): Promise<AgentAnswer | Pause | string> {
  const { root, agent, limits } = place;
  const locks = readLocks(root, context);
  const { value: result, committedSwapped } = await withTrustedRules(
    root,
    folder,
    context,
    () =>
      startAgent(
        agent,
        {
          folder,
          gitFolder: locks.folder,
          prompt,
          model: modelFor(place, role),
          turns: limits.turnsPerRun,
          minutes: limits.minutesPerRun,
          env: guardEnv(agent, place.plan, context),
          onStart,
        },
        context,
        signal,
      ),
    base,
  );
  const { answer, reason, pause, signInEnds, windows, tokens } = result;
  if (signInEnds) {
    updateJournal(context.home, (journal) => ({
      signInEnds: { ...journal.signInEnds, [agent]: signInEnds },
    }));
  }
  if (windows) {
    keepRunLimits(agent, windows, context.home);
  }
  if (tokens !== undefined) {
    countTokens(context.home, agent, card, tokens);
  }
  // Before anything else runs Git here.
  if (restoreLocks(root, locks, context)) {
    return "it changed the Git settings or hooks of this repo, which are back as they were";
  }
  if (committedSwapped) {
    return "its commit touched skills or written rules that came from the base branch, so a person needs to look at this";
  }
  return answer ?? pause ?? reason;
}

/** Gives work a folder with the newest code of a branch, and removes the folder afterwards. */
export async function inFreshFolder<T>(
  root: string,
  base: string,
  context: CliContext,
  work: (folder: string) => Promise<T>,
): Promise<T> {
  readGit(root, ["fetch", "--quiet", "origin", base], context);
  const temp = mkdtempSync(path.join(tmpdir(), "brk-read-"));
  const folder = path.join(temp, "code");
  try {
    readGit(root, ["worktree", "add", "--quiet", "--detach", folder, "FETCH_HEAD"], context);
    return await work(folder);
  } finally {
    tryGit(root, ["worktree", "remove", "--force", folder], context);
    rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

/** Writes the start of a run, and returns how to write its end. */
export function logRun(
  { agent, config }: Assignment,
  card: string,
  role: string | null,
  context: CliContext,
): (result: WorkResult) => void {
  const id = randomUUID();
  const run: CardRun = {
    id,
    subagent: roleOf(config, role),
    model: modelFor({ agent, config }, role) ?? "default",
    card,
    startedAt: new Date().toISOString(),
    endedAt: null,
    outcome: "running",
    agent,
    detail: "",
    url: null,
  };
  updateJournal(context.home, ({ runs }) => ({ runs: [...runs, run] }));
  return ({ outcome, detail, url }: WorkResult): void => {
    const end = { outcome: LOGGED[outcome], detail, url, endedAt: new Date().toISOString() };
    updateJournal(context.home, ({ runs }) => ({
      runs: runs.map((item) => (item.id === id ? { ...item, ...end } : item)),
    }));
  };
}
