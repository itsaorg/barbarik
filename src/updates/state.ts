// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { z } from "zod";
import { BRK_FOLDER } from "../config/files.js";
import type { Update, UpdateState } from "../types/index.js";
import { readJson } from "../util/read-json.js";
import { writeJson } from "../util/write-json.js";

const byId = z.record(z.string(), z.string()).default({});
const shape = z.object({
  checkedAt: z.string().nullable().default(null),
  updates: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        kind: z.enum(["tool", "app"]),
        version: z.string().nullable(),
        latest: z.string(),
      }),
    )
    .default([]),
  skipped: byId,
  told: byId,
  laterUntil: z.string().nullable().default(null),
});

const fileOf = (home: string): string => path.join(home, BRK_FOLDER, "updates.json");

/** What the last look for updates found, and what the person said about it. */
export function readUpdates(home: string): UpdateState {
  // A broken file only means that nobody looked yet.
  let raw: unknown;
  try {
    raw = readJson(fileOf(home));
  } catch {
    raw = undefined;
  }
  return shape.safeParse(raw ?? {}).data ?? shape.parse({});
}

/** Changes what is known. It is read again first, so another program's change is not lost. */
export function changeUpdates(
  home: string,
  change: (state: UpdateState) => Partial<UpdateState>,
): UpdateState {
  const state = readUpdates(home);
  const next = { ...state, ...change(state) };
  writeJson(fileOf(home), next);
  return next;
}

/** The updates that a person did not skip. A newer version than the skipped one counts again. */
export const openUpdates = ({ updates, skipped }: UpdateState): Update[] =>
  updates.filter(({ id, latest }) => skipped[id] !== latest);

export const isLater = ({ laterUntil }: UpdateState, now = new Date()): boolean =>
  laterUntil !== null && new Date(laterUntil) > now;

/** Such as `Git 2.55 to 2.56`. */
export const showUpdate = ({ title, version, latest }: Update): string =>
  `${title} ${version ? `${version} to ` : ""}${latest}`;
