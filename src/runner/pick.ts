// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import { describeCard } from "../cards/match.js";
import { listAssigned } from "../cards/assigned.js";
import { listReady } from "../cards/vk-cards.js";
import { AGENTS } from "../device/agents.js";
import { allowance } from "../rules/allowance.js";
import { openBranches } from "../rules/protected.js";
import { trustedConfig } from "../rules/trusted-config.js";
import { sameRepo, signedInAs } from "../git/github.js";
import type { Assignment, Card, CliContext, Device, Job, RunnerId, Seen } from "../types/index.js";
import { isOnPath } from "../util/on-path.js";
import { RUNNER_IDS } from "./agents.js";
import { readJournal } from "./journal.js";
import { whyNot } from "./limits.js";
import { currentReading, whyFull } from "./usage.js";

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
): { found: { place: Watched; card: Card }[]; problems: string[]; reachable: Watched[] } {
  const problems: string[] = [];
  const reachable: Watched[] = [];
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
      if (place.fork) {
        reachable.push(place);
        return listAssigned(folder, repo, now, context).map((card) => ({ place, card }));
      }
      const before = seen.get(repo);
      const { cards, etag } = listReady(folder, before?.etag ?? null, context, "@me");
      const mine = (cards ?? before?.cards ?? []).filter(
        (card) => card.repo !== null && sameRepo(card.repo, repo) && card.status === "ready",
      );
      seen.set(repo, { etag, cards: mine });
      reachable.push(place);
      return mine.map((card) => ({ place, card }));
    } catch (error) {
      problems.push(`${repo}: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  });
  // What was started comes first.
  const { unfinished } = readJournal(context.home);
  const isNew = ({ place, card }: { place: Watched; card: Card }): number =>
    unfinished.some((item) => item.repo === place.repo && item.card.number === card.number) ? 0 : 1;
  // A card that this device still has claimed is not Ready, so no list shows it.
  const held = unfinished.flatMap(({ repo, card, claim, path }) => {
    const place = watched.find((item) => item.repo === repo);
    return (claim !== null || path === "") && place ? [{ place, card }] : [];
  });
  const isHeld = (one: { place: Watched; card: Card }): boolean =>
    held.some(({ place, card }) => place === one.place && card.number === one.card.number);
  return {
    found: [...held, ...found.filter((item) => !isHeld(item))].sort(
      (a, b) => isNew(a) - isNew(b) || rank(a.card) - rank(b.card),
    ),
    problems,
    reachable,
  };
}

/** Which agent may work in a repo now, or why none can. */
export function chooseAgent(
  { repo, folder, unprotected, fork }: Watched,
  what: string,
  wish: string | null,
  device: Device,
  context: CliContext,
  now = new Date(),
): Assignment | string {
  const { config } = trustedConfig(folder, context);
  const { agents, limits } = allowance(config.rules, device);
  const wanted = (id: RunnerId) => wish === null || wish === id || wish === AGENTS[id].command;
  const allowed = RUNNER_IDS.filter((id) => agents[id] !== undefined && wanted(id));
  if (allowed.length === 0 || limits === null) {
    return `${what}: no agent is allowed by both the repo and you.`;
  }
  const journal = readJournal(context.home);
  const reasons: string[] = [];
  const working = (id: RunnerId): number =>
    journal.runs.filter((run) => run.agent === id && run.outcome === "running").length;
  // One that is free goes first.
  const agent = [...allowed]
    .sort((a, b) => working(a) - working(b))
    .find((id) => {
      // The plan is only read when nothing else is in the way.
      const full = (): string | null => {
        const reading = currentReading(id, agents[id]?.plan ?? "subscription", context);
        return whyFull(id, reading, device.limits.keepWeek, now);
      };
      const reason = isOnPath(AGENTS[id].command, context)
        ? (whyNot(id, repo, config.rules, device, journal, now) ?? full())
        : `${AGENTS[id].title} is not installed`;
      if (reason !== null) {
        reasons.push(reason);
      }
      return reason === null;
    });
  if (agent === undefined) {
    return `${what}: ${reasons.join(", and ")}.`;
  }
  // Without write access nobody can push there anyway.
  const open = unprotected || fork ? [] : openBranches(folder, repo, context);
  if (open.length > 0) {
    return `${what}: ${open.join(" and ")} of ${repo} can be changed without a pull request, so no agent starts there. Guard them with: vk gh:org:ruleset`;
  }
  const plan = agents[agent]?.plan ?? "subscription";
  return { root: folder, repo, agent, plan, fork, config, limits };
}

/** Who does a card here, or why nobody can. */
export function planJob(
  place: Watched,
  card: Card,
  device: Device,
  context: CliContext,
): Job | string {
  const unfinished =
    readJournal(context.home).unfinished.find(
      (item) =>
        item.repo === place.repo &&
        item.card.number === card.number &&
        (item.path === "" || existsSync(item.path)),
    ) ?? null;
  // The board keeps the last agent, which is not a wish of the person.
  const wish = unfinished ? unfinished.card.agent : card.agent;
  const chosen = chooseAgent(place, describeCard(card), wish, device, context);
  return typeof chosen === "string" ? chosen : { ...chosen, card, unfinished };
}
