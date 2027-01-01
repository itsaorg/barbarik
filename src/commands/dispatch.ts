// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describeCard, fits } from "../cards/match.js";
import { takeCard } from "../cards/take.js";
import { listReady, viewCard } from "../cards/vk-cards.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { Card, CliContext, CommandResult, GlobalOptions, Who } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";
import { repoName } from "../vk/repo-name.js";
import { readNumber } from "./claim.js";

/** Claims a card and opens its worktree, and says so. */
function take(
  root: string,
  card: Card,
  who: Who & { agent: string },
  dryRun: boolean,
  context: CliContext,
): CommandResult {
  const { branch, path, role } = takeCard(root, card, who, dryRun, context);
  return {
    data: { card, agent: who.agent, role, branch, path, dryRun },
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
