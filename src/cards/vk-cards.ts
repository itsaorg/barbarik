// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import type { Card, CliContext, Who } from "../types/index.js";
import { checkAssigned, noteAssigned } from "./assigned.js";
import { callVk } from "../vk/call.js";

const cardSchema = z.object({
  repo: z.string().nullable(),
  number: z.int(),
  title: z.string(),
  url: z.string().nullable(),
  status: z.string(),
  priority: z.string().nullable(),
  role: z.string().nullable(),
  agent: z.string().nullable(),
  labels: z.array(z.string()),
});
const listSchema = z.object({
  changed: z.boolean(),
  etag: z.string().nullable(),
  cards: z.array(cardSchema).optional(),
});
const claimSchema = z.object({ claim: z.object({ id: z.string() }).nullish() });
const any = z.looseObject({});

/** Lists the ready cards, most urgent first. `cards` is null when nothing changed since `etag`. */
export function listReady(
  root: string,
  etag: string | null,
  context: CliContext,
  assignee?: string,
): { cards: Card[] | null; etag: string | null } {
  const since = etag === null ? [] : ["--if-changed", etag];
  const mine = assignee === undefined ? [] : ["--assignee", assignee];
  const args = ["gh:issue:list", "--status", "ready", ...mine, ...since];
  const { data } = callVk(root, args, listSchema, context);
  return { cards: data.cards ?? null, etag: data.etag };
}

/** Reads one card of this repo. */
export function viewCard(root: string, number: string, context: CliContext): Card {
  const shape = z.object({ card: cardSchema });
  return callVk(root, ["gh:issue:view", number], shape, context).data.card;
}

/**
 * Claims a card, and returns the id of the claim. The exit code is 2 when it is not ready or
 * somebody was first. With a lease, the claim ends unless it is renewed.
 */
export function claimCard(
  root: string,
  card: Card,
  {
    agent,
    role,
    lease,
    takeOver = false,
  }: Who & { agent: string; lease?: number | undefined; takeOver?: boolean },
  dryRun: boolean,
  context: CliContext,
): string | null {
  if (card.assigned !== undefined) {
    // Without write access nobody can claim, so the assignment is the claim.
    checkAssigned(root, card, context);
    return dryRun ? null : "assigned";
  }
  const extra = [
    ...(role ? ["--role", role] : []),
    ...(lease === undefined ? [] : ["--lease", String(lease)]),
    ...(takeOver ? ["--take-over"] : []),
    ...(dryRun ? ["--dry-run"] : []),
  ];
  const args = ["gh:issue:claim", String(card.number), "--agent", agent, ...extra, "--yes"];
  return callVk(root, args, claimSchema, context).data.claim?.id ?? null;
}

/** Shows that the agent still works. The exit code is 2 when the claim no longer counts. */
export function renewClaim(root: string, card: Card, claim: string, context: CliContext): void {
  if (card.assigned !== undefined) {
    checkAssigned(root, card, context);
    return;
  }
  callVk(root, ["gh:issue:renew", String(card.number), "--claim", claim], any, context);
}

/** Moves a card on the board. */
export function moveCard(
  root: string,
  card: Card,
  status: "ready" | "in-review" | "blocked",
  context: CliContext,
): void {
  if (card.assigned !== undefined) {
    if (status !== "ready") {
      noteAssigned(card, status === "blocked" ? "blocked" : "published", context);
    }
    return;
  }
  callVk(root, ["gh:issue:move", String(card.number), "--status", status, "--yes"], any, context);
}

/** Gives a claimed card back, so that another agent can take it. */
export const releaseCard = (root: string, card: Card, context: CliContext): void => {
  moveCard(root, card, "ready", context);
};

/** Writes a comment on a card or pull request. vk reads the text from a file. */
export function comment(root: string, number: number, file: string, context: CliContext): void {
  const args = ["gh:comment:create", String(number), "--body-file", file, "--yes"];
  callVk(root, args, any, context);
}
