// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { branchOf, describeCard, fits } from "../cards/match.js";
import { claimCard, listReady, releaseCard, viewCard } from "../cards/vk-cards.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { loadConfig } from "../config/load.js";
import { applyChange } from "../subagents/apply.js";
import { hasLinks, planInit } from "../subagents/plan.js";
import type { Card, CliContext, CommandResult, GlobalOptions, Who } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";
import { callVk } from "../vk/call.js";
import { repoName } from "../vk/repo-name.js";
import { readNumber } from "./claim.js";

const startSchema = z.object({ branch: z.string(), path: z.string() });

/** Opens the worktree of a card, or only checks that it can be opened. */
function openWorktree(root: string, card: Card, dryRun: boolean, context: CliContext) {
  const { type, name } = branchOf(card);
  const args = [`gf:${type}:start`, name, "--worktree", "--issue", String(card.number), "--yes"];
  // Fetching and checking out a large repo takes longer than other commands.
  const minutes = 10 * 60_000;
  return callVk(root, dryRun ? [...args, "--dry-run"] : args, startSchema, context, {
    timeoutMs: minutes,
  }).data;
}

/** Links the skills in a new worktree, because Git does not carry the links over. */
function linkSkills(folder: string): void {
  if (hasLinks(folder)) {
    const { changes } = planInit(folder, loadConfig(folder).config);
    for (const change of changes.filter(({ kind }) => kind === "link")) {
      applyChange(folder, change);
    }
  }
}

/** Claims a card and opens its worktree. The claim is released when the worktree fails. */
function take(
  root: string,
  card: Card,
  who: Who & { agent: string },
  dryRun: boolean,
  context: CliContext,
): CommandResult {
  const role = who.role ?? card.role ?? undefined;
  // Most reasons for a failure, such as a branch that exists, show up before the claim.
  const plan = openWorktree(root, card, true, context);
  claimCard(root, card, { agent: who.agent, role }, dryRun, context);
  let made = plan;
  if (!dryRun) {
    try {
      made = openWorktree(root, card, false, context);
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      const code = error instanceof CliError ? error.exitCode : ExitCode.error;
      try {
        releaseCard(root, card, context);
      } catch {
        const fix = `vk gh:issue:move ${String(card.number)} --status ready`;
        throw new CliError(`${why}\nThe card is still claimed. Release it with: ${fix}`, code);
      }
      throw new CliError(`${why}\nThe claim is released again.`, code);
    }
    linkSkills(made.path);
  }
  const { branch, path } = made;
  return {
    data: { card, agent: who.agent, role: role ?? null, branch, path, dryRun },
    text: [
      `${dryRun ? "Would claim" : "Claimed"} ${describeCard(card)} for ${who.agent}.`,
      `${dryRun ? "Would open" : "Opened"} ${branch} in ${path}`,
    ],
  };
}

/** `brk dispatch`: claims a card, or the first one that fits, and opens its worktree. */
export function dispatch(
  number: string | undefined,
  who: Who & { agent: string },
  options: GlobalOptions,
  context: CliContext,
): CommandResult {
  const root = findRepoRoot(context.cwd);
  if (number !== undefined) {
    const card = viewCard(root, readNumber(number), context);
    return take(root, card, who, options.dryRun, context);
  }
  const repo = repoName(root, context);
  const cards = (listReady(root, null, context).cards ?? []).filter(
    (card) => fits(card, who) && (card.repo === null || card.repo === repo),
  );
  const skipped: string[] = [];
  for (const card of cards) {
    try {
      return { ...take(root, card, who, options.dryRun, context), warnings: skipped };
    } catch (error) {
      // Somebody was faster, or the card already has a branch. The next card may still work.
      if (!(error instanceof CliError) || error.exitCode !== ExitCode.blocked) {
        throw error;
      }
      skipped.push(`Skipped #${String(card.number)}: ${error.message}`);
    }
  }
  throw new CliError(["There is no ready card for you.", ...skipped].join("\n"), ExitCode.blocked);
}
