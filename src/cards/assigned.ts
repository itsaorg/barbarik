// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { readJournal, updateJournal } from "../runner/journal.js";
import type { AssignedCard, Card, CliContext } from "../types/index.js";

/** Clocks differ, and a comment of Barbarik also changes the time of an issue. */
const SLACK_MS = 60_000;
const logins = z.array(z.object({ login: z.string() }));
const listSchema = z.array(
  z.object({
    number: z.int(),
    title: z.string(),
    url: z.string(),
    updatedAt: z.string(),
    labels: z.array(z.object({ name: z.string() })),
  }),
);
const stateSchema = z.object({ state: z.string(), assignees: logins });

/** Asks gh, and checks the answer. */
function ask<T>(root: string, args: string[], shape: z.ZodType<T>, context: CliContext): T {
  const { code, stdout, stderr } = context.exec("gh", args, root);
  let raw: unknown = null;
  try {
    raw = JSON.parse(stdout);
  } catch {
    // The check below says what is wrong.
  }
  const answer = shape.safeParse(raw);
  if (code !== 0 || !answer.success) {
    throw new CliError(`gh ${args.slice(0, 2).join(" ")} failed: ${stderr.trim()}`);
  }
  return answer.data;
}

/**
 * The open issues that somebody assigned to this person. Only people who take care of a repo can
 * assign, so the assignment says: go on. The board belongs to them, and is left alone.
 */
export function listAssigned(
  root: string,
  repo: string,
  login: string,
  context: CliContext,
): Card[] {
  const fields = "number,title,url,updatedAt,labels";
  const filter = ["--repo", repo, "--assignee", login, "--state", "open", "--limit", "50"];
  const issues = ask(root, ["issue", "list", ...filter, "--json", fields], listSchema, context);
  const { assigned } = readJournal(context.home);
  return issues.flatMap(({ number, title, url, updatedAt, labels }): Card[] => {
    const names = labels.map(({ name }) => name);
    const status = names.find((name) => name.includes("status:"));
    const done = assigned.find((item) => item.repo === repo && item.number === number);
    const isAnswered =
      done?.state === "blocked" &&
      new Date(updatedAt).getTime() > new Date(done.at).getTime() + SLACK_MS;
    const role = names.find((name) => name.includes("role:"))?.split("role:")[1] ?? null;
    return (status === undefined || status.endsWith("status:ready")) && (!done || isAnswered)
      ? [
          {
            ...{ repo, number, title, url, status: "ready", priority: null, role, agent: null },
            ...{ labels: names, assigned: login },
          },
        ]
      : [];
  });
}

/** Stops with exit code 2 when the issue is closed, or assigned to somebody else. */
export function checkAssigned(root: string, { repo, number, assigned }: Card, context: CliContext) {
  const args = ["issue", "view", String(number), "--repo", repo ?? "", "--json", "state,assignees"];
  const { state, assignees } = ask(root, args, stateSchema, context);
  if (state !== "OPEN" || !assignees.some(({ login }) => login === assigned)) {
    const name = `${repo ?? ""}#${String(number)}`;
    throw new CliError(`${name} is no longer assigned to @${assigned ?? ""}.`, ExitCode.blocked);
  }
}

/** Remembers on this device what the board would say. */
export function noteAssigned(
  { repo, number }: Card,
  state: AssignedCard["state"],
  { home }: CliContext,
): void {
  const entry = { repo: repo ?? "", number, state, at: new Date().toISOString() };
  updateJournal(home, ({ assigned }) => ({
    assigned: [
      ...assigned.filter((item) => item.repo !== entry.repo || item.number !== number),
      entry,
    ],
  }));
}
