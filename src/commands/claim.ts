// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describeCard } from "../cards/match.js";
import { claimCard, viewCard } from "../cards/vk-cards.js";
import { CliError } from "../cli/cli-error.js";
import { checkRepoVersion } from "../config/load.js";
import type { Card, CliContext, CommandResult, GlobalOptions, Who } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

/** Reads the number of a card, with or without `#`. */
export function readNumber(text: string): string {
  const [, number] = /^#?([1-9]\d*)$/.exec(text) ?? [];
  if (!number) {
    throw new CliError(`"${text}" is not the number of a card.`);
  }
  return number;
}

/** `brk claim`: takes a card, so that no other agent works on it. */
export function claim(
  number: string,
  who: Who & { agent: string },
  options: GlobalOptions,
  context: CliContext,
): CommandResult {
  const root = findRepoRoot(context.cwd);
  checkRepoVersion(root);
  const card: Card = viewCard(root, readNumber(number), context);
  const role = who.role ?? card.role ?? undefined;
  claimCard(root, card, { agent: who.agent, role }, options.dryRun, context);
  return {
    data: { card, agent: who.agent, role: role ?? null, dryRun: options.dryRun },
    text: [`${options.dryRun ? "Would claim" : "Claimed"} ${describeCard(card)} for ${who.agent}.`],
  };
}
