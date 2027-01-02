// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { z } from "zod";
import { BRK_FOLDER } from "../config/files.js";
import type { CardRun, CliContext, Journal, OwnPull, RunnerId } from "../types/index.js";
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
  assigned: z.string().optional(),
});
const processSchema = z.object({ pid: z.int(), startedAt: z.string() }).nullable().default(null);
const pause = z.object({
  why: z.enum(["limit", "signed-out"]),
  text: z.string(),
  until: z.string().nullable(),
});
const chore = z.object({ at: z.string(), notes: z.array(z.string()) });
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
        tokens: z.number().optional(),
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
        process: processSchema,
        since: z.string().default(() => new Date().toISOString()),
      }),
    )
    .default([]),
  pulls: z
    .array(
      z.object({
        repo: z.string(),
        number: z.int(),
        url: z.string(),
        branch: z.string(),
        remote: z.string().default("origin"),
        path: z.string(),
        role: z.string().nullable(),
        problems: z.array(z.string()),
        tries: z.int(),
        answeredAt: z.string(),
        waitsAt: z.string().nullable(),
        process: processSchema,
      }),
    )
    .default([]),
  reviews: z
    .array(
      z.object({
        repo: z.string(),
        number: z.int(),
        title: z.string(),
        url: z.string(),
        commit: z.string(),
        file: z.string().nullable(),
      }),
    )
    .default([]),
  folders: z
    .array(
      z.object({
        repo: z.string(),
        root: z.string(),
        path: z.string(),
        branch: z.string(),
        number: z.int(),
      }),
    )
    .default([]),
  assigned: z
    .array(
      z.object({
        repo: z.string(),
        number: z.int(),
        state: z.enum(["published", "blocked"]),
        at: z.string(),
      }),
    )
    .default([]),
  chores: z
    .object({
      "sign-ins": chore.optional(),
      "clean-up": chore.optional(),
      updates: chore.optional(),
    })
    .prefault({}),
  pauses: agents(pause).prefault({}),
  signInEnds: agents(z.string()).prefault({}),
  pausedSince: z.string().nullable().default(null),
  now: z
    .object({
      pid: z.int(),
      since: z.string(),
      card: z.string().nullable(),
      text: z.string(),
      background: z.boolean().default(false),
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

/** Keeps what the run that works on a card now has used. */
export function countTokens(home: string, agent: RunnerId, card: string, tokens: number): void {
  updateJournal(home, ({ runs }) => {
    const now = [...runs]
      .reverse()
      .find((run) => run.outcome === "running" && run.agent === agent && run.card === card);
    return { runs: runs.map((run) => (run === now ? { ...run, tokens } : run)) };
  });
}

/** Follows a pull request that Barbarik opened. */
export function watchPull(
  root: string,
  pull: Pick<OwnPull, "repo" | "number" | "url" | "branch" | "remote" | "path" | "role">,
  { home }: CliContext,
): void {
  const isOther = (item: OwnPull): boolean =>
    item.repo !== pull.repo || item.number !== pull.number;
  const fresh = { problems: [], tries: 0, answeredAt: "", waitsAt: null, process: null };
  const { repo, number, path: folder, branch } = pull;
  updateJournal(home, ({ pulls, folders }) => ({
    pulls: [...pulls.filter(isOther), { ...pull, ...fresh }],
    folders: [
      ...folders.filter((item) => item.path !== folder),
      { repo, root, path: folder, branch, number },
    ],
  }));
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
