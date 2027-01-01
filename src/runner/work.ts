// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { takeCard } from "../cards/take.js";
import { comment, moveCard, readCard } from "../cards/vk-cards.js";
import { CliError } from "../cli/cli-error.js";
import { readGit } from "../git/run.js";
import { hideTokens } from "../output/redact.js";
import type { CliContext, Job, SubagentName, TakenCard, WorkResult } from "../types/index.js";
import { launchVk } from "../vk/call.js";
import { findVk } from "../vk/find.js";
import { startAgent, writeTemp } from "./agents.js";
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

/** Lets the agent work, checks the result and opens the pull request. */
async function finishCard(
  job: Job,
  taken: TakenCard,
  context: CliContext,
  signal: AbortSignal,
): Promise<WorkResult> {
  const { root, card, agent, limits } = job;
  const { path: folder, branch } = taken;
  const failed = (detail: string): WorkResult => ({ outcome: "failed", detail, url: null });
  const start = readGit(folder, ["rev-parse", "HEAD"], context).trim();
  context.progress(`Getting ${folder} ready.`);
  await launchVk(folder, ["setup", "--yes"], any, context, { timeoutMs: LONG, signal });
  const vk = findVk(folder, context).source === "repo" ? "npx --no vk" : "vk";
  const { answer, reason } = await startAgent(
    agent,
    {
      folder,
      prompt: cardPrompt(readCard(root, card, context), { branch, vk }),
      model: modelFor(job, taken.role),
      turns: limits.turnsPerRun,
      minutes: limits.minutesPerRun,
    },
    context,
    signal,
  );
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
  const body = writeTemp(folder, "pull-request.md", text);
  const publish = [`gf:${type}:publish`, "--title", title || card.title, "--body-file", body];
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
