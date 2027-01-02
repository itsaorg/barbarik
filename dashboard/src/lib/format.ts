// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

const DAY = 24 * 60 * 60_000;

export const showTime = (at: string): string =>
  new Date(at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

/** A day such as 2027-01-02, in the calendar of this device. */
export const showDay = (day: string): string =>
  new Date(`${day}T12:00`).toLocaleDateString([], { day: "numeric", month: "short" });

/** How long ago something was, in one unit. */
export function showAgo(at: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - new Date(at).getTime()) / 60_000));
  if (minutes < 1) {
    return "just now";
  }
  if (minutes < 60) {
    return `${String(minutes)} min ago`;
  }
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${String(hours)} h ago` : `${String(Math.round(hours / 24))} d ago`;
}

export const showBytes = (bytes: number): string => {
  const gb = bytes / 1e9;
  return gb >= 1000
    ? `${(gb / 1000).toFixed(1)} TB`
    : `${gb >= 100 ? String(Math.round(gb)) : gb.toFixed(1)} GB`;
};

/** The minutes of a run. One that still works counts until now. */
export const minutesOf = (startedAt: string, endedAt: string | null, now = Date.now()): number =>
  Math.round(
    ((endedAt === null ? now : new Date(endedAt).getTime()) - new Date(startedAt).getTime()) /
      60_000,
  );

export const daysLeft = (at: string, now = Date.now()): number =>
  Math.floor((new Date(at).getTime() - now) / DAY);

export const plural = (count: number, one: string, many = `${one}s`): string =>
  `${String(count)} ${count === 1 ? one : many}`;

export const showPercent = (share: number): string => `${String(Math.round(share * 100))}%`;

/** A large number in a few characters, such as 1.2M. */
export const showCount = (count: number): string =>
  new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(count);

/** The next round number above, so that the lines of a grid fall on round numbers. */
export const topOf = (most: number): number => {
  const step = [4, 8, 12, 20, 40, 80, 120, 200, 400].find((value) => value >= most);
  if (step !== undefined) {
    return step;
  }
  const size = 10 ** Math.floor(Math.log10(most));
  return ([1, 2, 4, 5, 8].find((value) => value * size >= most) ?? 10) * size;
};

/** The last part of a path, on every system. */
export const baseName = (folder: string): string =>
  folder.split(/[\\/]/).filter(Boolean).at(-1) ?? folder;

/** The name of a branch for a card, at most 36 characters, without half a word at the end. */
export function slug(title: string): string {
  const words = title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/^[^a-z0-9]*(?:fr|bug|feat|fix|chore|docs)?:\s*/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return words.length <= 36 ? words : words.slice(0, 37).replace(/-[^-]*$/, "");
}

/** Only addresses on GitHub become links, because the texts come from there and from agents. */
export const isGitHub = (url: string | null): url is string =>
  url !== null && url.startsWith("https://github.com/");

const quote = (word: string): string =>
  /^[\w@%+=:,./\\~^-]+$/.test(word) ? word : JSON.stringify(word);

export const showLine = (words: string[]): string => words.map(quote).join(" ");
