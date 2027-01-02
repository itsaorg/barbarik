// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describeCard, fits } from "../cards/match.js";
import { listReady } from "../cards/vk-cards.js";
import { CliError } from "../cli/cli-error.js";
import { checkRepoVersion } from "../config/load.js";
import type { Card, CliContext, CommandResult, Who } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";
import { repoName } from "../vk/repo-name.js";

const FIRST_WAIT = 60;
const LONGEST_WAIT = 300;
/** How often in a row the board may fail while watching, for example when Wi-Fi drops. */
const MAX_FAILURES = 5;

/** Reads `--timeout`. Without it, a watch goes on until a card is there. */
function readMinutes(text: string | undefined): number {
  const minutes = text === undefined ? Infinity : Number(text);
  if (Number.isNaN(minutes) || minutes <= 0) {
    throw new CliError(`"${text ?? ""}" is not a number of minutes above 0.`);
  }
  return minutes;
}

/** `brk next`: the cards this agent can take now. With `--watch` it waits until there is one. */
export async function next(
  options: Who & { all?: boolean; watch?: boolean; timeout?: string },
  context: CliContext,
): Promise<CommandResult> {
  const root = findRepoRoot(context.cwd);
  checkRepoVersion(root);
  const seconds = readMinutes(options.timeout) * 60;
  const repo = options.all ? null : repoName(root, context);
  const mine = (card: Card) =>
    fits(card, options) && (repo === null || card.repo === null || card.repo === repo);

  let list = listReady(root, null, context);
  let cards = (list.cards ?? []).filter(mine);
  let wait = FIRST_WAIT;
  let waited = 0;
  let failures = 0;
  while (options.watch && cards.length === 0 && waited < seconds) {
    const pause = Math.min(wait, seconds - waited);
    context.progress(`No card yet. Asking again in ${String(Math.round(pause))} seconds.`);
    await context.sleep(pause);
    waited += pause;
    try {
      list = listReady(root, list.etag, context);
      failures = 0;
    } catch (error) {
      failures += 1;
      if (failures === MAX_FAILURES) {
        throw error;
      }
      context.progress(error instanceof Error ? error.message : String(error));
      continue;
    }
    // Without an etag, as in a repo without GitHub, every answer counts as unchanged.
    wait = list.cards && list.etag !== null ? FIRST_WAIT : Math.min(wait * 1.5, LONGEST_WAIT);
    cards = (list.cards ?? []).filter(mine);
  }
  return {
    data: { cards },
    text: cards.length > 0 ? cards.map(describeCard) : ["There is no ready card for you."],
  };
}
