// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { takeCard } from "../cards/take.js";
import { readTalk } from "../cards/talk.js";
import { comment, moveCard } from "../cards/vk-cards.js";
import { CliError } from "../cli/cli-error.js";
import { readGit, splitNames } from "../git/run.js";
import { hideTokens } from "../output/redact.js";
import type { CliContext, Job, SubagentName, TakenCard, WorkResult } from "../types/index.js";
import { needPerson } from "../rules/person-paths.js";
import { launchVk } from "../vk/call.js";
import { findVk } from "../vk/find.js";
import { startAgent, writeTemp } from "./agents.js";
import { guardEnv, readLocks, restoreLocks } from "./guard.js";
import { keepClaim, LEASE_MINUTES } from "./lease.js";
import { cardPrompt } from "./prompt.js";

/** Installing and publishing both run the checks of the repo, which can take a while. */
const LONG = 30 * 60_000;
const CLAUDE_MODELS = ["haiku", "sonnet", "opus"];
const any = z.looseObject({});
const publishSchema = z.object({ url: z.string().nullable() });

/** The first model of a role that Claude Code has. Antigravity uses the one the person chose. */
function modelFor({ agent, config }: Job, role: string | null): string | null {
  const name = role !== null && Object.hasOwn(config.subagents, role) ? role : "shilpi";
  const { models } = config.subagents[name as SubagentName];
  return agent === "claude" ? (models.find((item) => CLAUDE_MODELS.includes(item)) ?? null) : null;
}

/** Why the commits of an agent cannot go into a pull request, or null when they can. */
function checkWork({ branch, path }: TakenCard, start: string, context: CliContext): string | null {
  const ask = (...args: string[]) => readGit(path, args, context).trim();
  if (ask("rev-parse", "--abbrev-ref", "HEAD") !== branch) {
    return `it left the branch ${branch}`;
  }
  if (ask("rev-list", "--count", `${start}..HEAD`) === "0") {
    return "it made no commit";
  }
  return ask("status", "--porcelain") === "" ? null : "it left changes that are not committed";
}

/** Asks for a closer look at files that decide what agents and workflows may do. */
const personNote = (files: string[]): string =>
  files.length === 0
    ? ""
    : `\n## 👤 Needs a person\n\nThese files decide what agents and workflows may do, so this stays a draft until a person has looked at them:\n\n${files.map((file) => `- \`${file}\``).join("\n")}\n`;

/** Lets the agent work, checks the result and opens the pull request. */
async function finishCard(
  job: Job,
  taken: TakenCard,
  context: CliContext,
  signal: AbortSignal,
): Promise<WorkResult> {
  const { root, repo, card, agent, limits, config } = job;
  const { path: folder, branch } = taken;
  const failed = (detail: string): WorkResult => ({ outcome: "failed", detail, url: null });
  const start = readGit(folder, ["rev-parse", "HEAD"], context).trim();
  context.progress(`Getting ${folder} ready.`);
  await launchVk(folder, ["setup", "--yes"], any, context, { timeoutMs: LONG, signal });
  const vk = findVk(folder, context).source === "repo" ? "npx --no vk" : "vk";
  const name = `${repo}#${String(card.number)}`;
  const talk = readTalk(root, repo, card.number, context);
  const locks = readLocks(root, context);
  const { answer, reason } = await startAgent(
    agent,
    {
      folder,
      prompt: cardPrompt(talk, { name, branch, vk }),
      model: modelFor(job, taken.role),
      turns: limits.turnsPerRun,
      minutes: limits.minutesPerRun,
      env: guardEnv(agent, job.plan, context),
    },
    context,
    signal,
  );
  // Before anything else runs Git here.
  if (restoreLocks(root, locks, context)) {
    return failed("it changed the Git settings or hooks of this repo, which are back as they were");
  }
  if (signal.aborted) {
    return failed("it was stopped");
  }
  if (!answer) {
    return failed(reason);
  }
  const text = hideTokens(answer.body);
  const title = hideTokens(answer.title).replace(/\s+/g, " ").trim();
  if (answer.outcome === "blocked") {
    const note = `## ✋ This card needs a person\n\n${title}\n\n${text}\n`;
    comment(folder, card.number, writeTemp(folder, "comment.md", note), context);
    moveCard(root, card, "blocked", context);
    return { outcome: "blocked", detail: title, url: null };
  }
  const problem = checkWork(taken, start, context);
  if (problem !== null) {
    return failed(problem);
  }
  const [type = "feature"] = branch.split("/");
  const files = splitNames(
    readGit(folder, ["diff", "--name-only", "--no-renames", "-z", `${start}..HEAD`], context),
  );
  const person = needPerson(files, config.rules.personPaths);
  const body = writeTemp(folder, "pull-request.md", `${text.trim()}\n${personNote(person)}`);
  const publish = [
    ...[`gf:${type}:publish`, "--title", title || card.title, "--body-file", body],
    ...(person.length > 0 ? ["--draft"] : []),
  ];
  const { data } = await launchVk(folder, [...publish, "--yes"], publishSchema, context, {
    timeoutMs: LONG,
    signal,
  });
  moveCard(root, card, "in-review", context);
  return { outcome: "published", detail: title, url: data.url };
}

/** Takes one card all the way to an open pull request. It never merges. */
export async function workOn(
  job: Job,
  context: CliContext,
  stopped: AbortSignal,
): Promise<WorkResult> {
  const { root, card, agent } = job;
  // The board knows Antigravity by the name of its command.
  const name = agent === "antigravity" ? "agy" : agent;
  const taken = takeCard(root, card, { agent: name, lease: LEASE_MINUTES }, false, context);
  const lease = taken.claim === null ? null : keepClaim(root, card, taken.claim, context);
  const signal = lease ? AbortSignal.any([stopped, lease.signal]) : stopped;
  let result: WorkResult;
  try {
    result = await finishCard(job, taken, context, signal);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    result = { outcome: "failed", detail, url: null };
  } finally {
    lease?.end();
  }
  if (lease?.signal.aborted) {
    return { outcome: "lost", detail: "another agent may have the card now", url: null };
  }
  if (stopped.aborted) {
    return { outcome: "stopped", detail: `the work so far is in ${taken.path}`, url: null };
  }
  if (result.outcome === "failed") {
    result = { ...result, detail: `${result.detail}. The work so far is in ${taken.path}` };
    try {
      moveCard(root, card, "blocked", context);
    } catch (error) {
      if (!(error instanceof CliError)) {
        throw error;
      }
      // The lease ends by itself, so the card does not stay taken.
      context.progress(error.message);
    }
  }
  return result;
}
