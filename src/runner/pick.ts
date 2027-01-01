// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import { describeCard } from "../cards/match.js";
import { listReady } from "../cards/vk-cards.js";
import { AGENTS } from "../device/agents.js";
import { allowance } from "../rules/allowance.js";
import { openBranches } from "../rules/protected.js";
import { trustedConfig } from "../rules/trusted-config.js";
import { sameRepo, signedInAs } from "../git/github.js";
import type { Card, CliContext, Device, Job, RunnerId, Seen } from "../types/index.js";
import { isOnPath } from "../util/on-path.js";
import { RUNNER_IDS } from "./agents.js";

const PRIORITIES = ["critical", "high", "medium", "low"];

type Watched = Device["watched"][number];

/** The place of a card in the queue. The label counts when the board has no priority. */
function rank({ priority, labels }: Card): number {
  const label = labels.find((name) => /(?:^|\s)priority:/.test(name))?.split("priority:")[1];
  const at = PRIORITIES.indexOf(priority ?? label ?? "");
  return at === -1 ? PRIORITIES.length : at;
}

/** The cards that are Ready and assigned to this person, the most urgent first. */
export function findCards(
  watched: Watched[],
  seen: Map<string, Seen>,
  context: CliContext,
): { found: { place: Watched; card: Card }[]; problems: string[] } {
  const problems: string[] = [];
  const found = watched.flatMap((place) => {
    const { repo, folder, account } = place;
    if (!existsSync(folder)) {
      problems.push(`${folder} is gone. Take it off the list with: brk watch remove ${repo}`);
      return [];
    }
    try {
      const now = signedInAs(folder, context);
      if (now === null || (account !== null && now.toLowerCase() !== account.toLowerCase())) {
        const who = now === null ? "nobody" : `@${now}`;
        problems.push(
          `${repo} is watched for @${account ?? "you"}, but ${who} is signed in to gh. Sign in, or run: brk watch add`,
        );
        return [];
      }
      const before = seen.get(repo);
      const { cards, etag } = listReady(folder, before?.etag ?? null, context, "@me");
      const mine = (cards ?? before?.cards ?? []).filter(
        (card) => card.repo !== null && sameRepo(card.repo, repo) && card.status === "ready",
      );
      seen.set(repo, { etag, cards: mine });
      return mine.map((card) => ({ place, card }));
    } catch (error) {
      problems.push(`${repo}: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  });
  return { found: found.sort((a, b) => rank(a.card) - rank(b.card)), problems };
}

/** Who does a card here, or why nobody can. */
export function planJob(
  { repo, folder, unprotected }: Watched,
  card: Card,
  device: Device,
  context: CliContext,
): Job | string {
  const { config } = trustedConfig(folder, context);
  const { agents, limits } = allowance(config.rules, device);
  const wanted = (id: RunnerId) =>
    card.agent === null || card.agent === id || card.agent === AGENTS[id].command;
  const allowed = RUNNER_IDS.filter((id) => agents[id] !== undefined && wanted(id));
  const agent = allowed.find((id) => isOnPath(AGENTS[id].command, context));
  if (agent === undefined || limits === null) {
    const reason =
      allowed.length > 0
        ? `${allowed.map((id) => AGENTS[id].title).join(" and ")} is not installed`
        : "no agent is allowed by both the repo and you";
    return `${describeCard(card)}: ${reason}.`;
  }
  const open = unprotected ? [] : openBranches(folder, repo, context);
  if (open.length > 0) {
    return `${describeCard(card)}: ${open.join(" and ")} of ${repo} can be changed without a pull request, so no agent starts there. Guard them with: vk gh:org:ruleset`;
  }
  const plan = agents[agent]?.plan ?? "subscription";
  return { root: folder, repo, card, agent, plan, config, limits };
}
