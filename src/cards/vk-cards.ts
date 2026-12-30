// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import type { Card, CliContext, Who } from "../types/index.js";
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
const any = z.looseObject({});

/** Lists the ready cards, most urgent first. `cards` is null when nothing changed since `etag`. */
export function listReady(
  root: string,
  etag: string | null,
  context: CliContext,
): { cards: Card[] | null; etag: string | null } {
  const since = etag === null ? [] : ["--if-changed", etag];
  const args = ["gh:issue:list", "--status", "ready", ...since];
  const { data } = callVk(root, args, listSchema, context);
  return { cards: data.cards ?? null, etag: data.etag };
}

/** Reads one card of this repo. */
export function viewCard(root: string, number: string, context: CliContext): Card {
  const shape = z.object({ card: cardSchema });
  return callVk(root, ["gh:issue:view", number], shape, context).data.card;
}

/** Claims a card. The exit code is 2 when it is not ready or somebody was first. */
export function claimCard(
  root: string,
  card: Card,
  { agent, role }: Who & { agent: string },
  dryRun: boolean,
  context: CliContext,
): void {
  const extra = [...(role ? ["--role", role] : []), ...(dryRun ? ["--dry-run"] : [])];
  const args = ["gh:issue:claim", String(card.number), "--agent", agent, ...extra, "--yes"];
  callVk(root, args, any, context);
}

/** Gives a claimed card back, so that another agent can take it. */
export function releaseCard(root: string, card: Card, context: CliContext): void {
  callVk(root, ["gh:issue:move", String(card.number), "--status", "ready", "--yes"], any, context);
}
