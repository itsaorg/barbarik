// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { z } from "zod";
import { BRK_FOLDER } from "../config/files.js";
import type { CardRun, Journal, RunnerId } from "../types/index.js";
import { readJson } from "../util/read-json.js";
import { writeJson } from "../util/write-json.js";

const KEPT_RUNS = 500;

const answer = z.object({
  outcome: z.enum(["done", "blocked"]),
  title: z.string(),
  body: z.string(),
});
const cardSchema = z.object({
  repo: z.string().nullable(),
  number: z.int(),
  title: z.string(),
  url: z.string().nullable(),
  status: z.string().nullable(),
  priority: z.string().nullable(),
  role: z.string().nullable(),
  agent: z.string().nullable(),
  labels: z.array(z.string()),
});
const pause = z.object({
  why: z.enum(["limit", "signed-out"]),
  text: z.string(),
  until: z.string().nullable(),
});
const agents = <T extends z.ZodType>(value: T) =>
  z.object({ claude: value.optional(), antigravity: value.optional() });
const shape = z.object({
  runs: z
    .array(
      z.object({
        id: z.string(),
        subagent: z.enum(["chari", "shilpi", "parikshak", "sutradhar"]),
        model: z.string(),
        card: z.string().nullable(),
        startedAt: z.string(),
        endedAt: z.string().nullable(),
        outcome: z.enum(["running", "done", "failed", "blocked", "stopped"]),
        agent: z.enum(["claude", "antigravity"]),
        detail: z.string(),
        url: z.string().nullable(),
      }),
    )
    .default([]),
  unfinished: z
    .array(
      z.object({
        repo: z.string(),
        card: cardSchema,
        branch: z.string(),
        path: z.string(),
        role: z.string().nullable(),
        claim: z.string().nullable(),
        start: z.string(),
        problems: z.array(z.string()),
        isReady: z.boolean(),
        answer: answer.nullable(),
        process: z.object({ pid: z.int(), startedAt: z.string() }).nullable().default(null),
        since: z.string().default(() => new Date().toISOString()),
      }),
    )
    .default([]),
  pauses: agents(pause).prefault({}),
  signInEnds: agents(z.string()).prefault({}),
  pausedSince: z.string().nullable().default(null),
  now: z
    .object({
      pid: z.int(),
      since: z.string(),
      card: z.string().nullable(),
      text: z.string(),
      reasons: z.array(z.string()),
    })
    .nullable()
    .default(null),
});

export const journalFile = (home: string): string => path.join(home, BRK_FOLDER, "runs.json");

/** Reads what Barbarik did on this device. */
export function readJournal(home: string): Journal {
  const file = journalFile(home);
  const found = shape.safeParse(readJson(file) ?? {});
  if (!found.success) {
    const field = found.error.issues[0]?.path.map(String).join(".") ?? "";
    throw new Error(
      `${file} is not valid, at "${field}". Move it away to start with an empty one.`,
    );
  }
  // zod writes a missing key as undefined, which the types keep apart.
  return found.data as Journal;
}

/** Changes the journal. It is read again first, so that `brk pause` is not lost. */
export function updateJournal(home: string, change: (journal: Journal) => Partial<Journal>): void {
  const before = readJournal(home);
  const after = { ...before, ...change(before) };
  writeJson(journalFile(home), { ...after, runs: after.runs.slice(-KEPT_RUNS) });
}

/** How often an agent started today, in one repo or in all of them. */
export function runsToday({ runs }: Journal, agent: RunnerId, now: Date, repo?: string): CardRun[] {
  const day = now.toDateString();
  return runs.filter(
    (run) =>
      run.agent === agent &&
      new Date(run.startedAt).toDateString() === day &&
      (repo === undefined || run.card?.startsWith(`${repo}#`) === true),
  );
}
