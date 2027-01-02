// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { useAnswer } from "./questions";
import type { Item } from "./types";

/** The names of the groups, in the order of the page. */
export const CATEGORIES: readonly (readonly [id: string, title: string])[] = [
  ["browsers", "Browsers"],
  ["communication", "Chat, calls and mail"],
  ["office", "Notes, files and passwords"],
  ["media", "Music, video and books"],
  ["creative", "Design and 3D"],
  ["games", "Games"],
  ["utilities", "Helpers for the system"],
  ["ai-agents", "AI"],
  ["dev-apps", "For developers"],
  ["vcs", "Code and GitHub"],
  ["runtimes", "Languages"],
  ["containers", "Containers"],
  ["cloud", "Cloud and hosting"],
  ["data", "Data"],
  ["local-ai", "Models on this computer"],
];

export const FILTERS = {
  all: { title: "All", test: () => true },
  installed: { title: "Installed", test: ({ isInstalled }: Item) => isInstalled },
  updates: { title: "With an update", test: ({ hasUpdate }: Item) => hasUpdate },
  missing: { title: "Not installed", test: ({ isInstalled }: Item) => !isInstalled },
};
export type Filter = keyof typeof FILTERS;

/** Everything that vk can install, and how it is on this computer. */
export const useInventory = () =>
  useAnswer<{ items: Item[] }>("vk", "machine list", { ofDevice: true });

const matches = ({ id, title, about }: Item, words: string[]): boolean => {
  const text = `${id} ${title} ${about}`.toLowerCase();
  return words.every((word) => text.includes(word));
};

/** The items that the person wants to see, by group. */
export function groupsOf(
  items: readonly Item[],
  search: string,
  filter: Filter,
): { id: string; title: string; items: Item[] }[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = items.filter((item) => FILTERS[filter].test(item) && matches(item, words));
  const known = CATEGORIES.map(([id]) => id);
  const others = [...new Set(shown.map(({ category }) => category))].filter(
    (id) => !known.includes(id),
  );
  return [...CATEGORIES, ...others.map((id) => [id, id] as const)]
    .map(([id, title]) => ({ id, title, items: shown.filter(({ category }) => category === id) }))
    .filter((group) => group.items.length > 0);
}
