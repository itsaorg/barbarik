// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Card, Who } from "../types/index.js";

/** Whether an agent can take a card. A card without an agent or role is open to everybody. */
export function fits(card: Card, { agent, role }: Who): boolean {
  return (
    card.status === "ready" &&
    (!agent || card.agent === null || card.agent === agent) &&
    (!role || card.role === null || card.role === role)
  );
}

/** One line about a card, for people. */
export function describeCard({ repo, number, title, priority, role, agent }: Card): string {
  const extra = [priority, role, agent].filter(Boolean).join(", ");
  return `${repo ?? ""}#${String(number)} ${title}${extra ? ` (${extra})` : ""}`;
}

/** The vk branch type and name of a card, for example `feature` and `42-add-login`. */
export function branchOf({ number, title, labels }: Card): { type: string; name: string } {
  const slug = title
    // Leaves out a prefix such as "✨ FR: ".
    .replace(/^[^\p{L}\p{N}]*(?:[A-Z]+:)?/u, "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
  const name = `${String(number)}-${slug.replace(/^-/, "") || "card"}`.slice(0, 50);
  return {
    type: labels.some((label) => label.endsWith("type:bug")) ? "bugfix" : "feature",
    name: name.replace(/-+$/, ""),
  };
}
