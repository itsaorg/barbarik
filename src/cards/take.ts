// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { loadConfig } from "../config/load.js";
import { applyChange } from "../subagents/apply.js";
import { hasLinks, planInit } from "../subagents/plan.js";
import type { Card, CliContext, TakenCard, Who } from "../types/index.js";
import { callVk } from "../vk/call.js";
import { branchOf } from "./match.js";
import { claimCard, releaseCard } from "./vk-cards.js";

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
export function takeCard(
  root: string,
  card: Card,
  who: Who & { agent: string; lease?: number },
  dryRun: boolean,
  context: CliContext,
): TakenCard {
  const role = who.role ?? card.role ?? undefined;
  // Most reasons for a failure, such as a branch that exists, show up before the claim.
  const plan = openWorktree(root, card, true, context);
  const claim = claimCard(
    root,
    card,
    { agent: who.agent, role, lease: who.lease },
    dryRun,
    context,
  );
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
  return { branch: made.branch, path: made.path, role: role ?? null, claim };
}
