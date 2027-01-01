// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Share } from "@/components/share-bar";
import type { Card } from "./types";

/** The columns of the board, in the order of the work. */
export const COLUMNS = [
  { id: "backlog", title: "Backlog" },
  { id: "ready", title: "Ready" },
  { id: "in-progress", title: "In progress" },
  { id: "in-review", title: "In review" },
  { id: "blocked", title: "Blocked" },
] as const;

/** A card without a status, or with one that is new, still has to be seen. */
export const columnOf = ({ status }: Card): string =>
  COLUMNS.some(({ id }) => id === status) ? (status ?? "backlog") : "backlog";

export const statusParts = (cards: Card[]): Share[] =>
  COLUMNS.map((column) => ({
    ...column,
    value: cards.filter((card) => columnOf(card) === column.id).length,
  }));
