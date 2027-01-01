// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { readTalk } from "../cards/talk.js";
import { CliError } from "../cli/cli-error.js";
import { readGit } from "../git/run.js";
import { hideTokens } from "../output/redact.js";
import type { CliContext, LookedAt, Said, Schedule } from "../types/index.js";

const MOST_ISSUES = 10;
const LOG_CHARS = 15_000;
const TEXT_CHARS = 3000;
const DAY = 24 * 60 * 60_000;
const OLD_BRANCH_DAYS = 30;
const OLD_CARD_DAYS = 14;
const FAILED = ["failure", "timed_out", "startup_failure"];
/** The last line of every issue that a schedule wrote. */
export const FROM_SCHEDULE = /^Schedule: `/m;

/** Where a schedule looks. */
interface Place {
  root: string;
  repo: string;
  /** The branch that pull requests go to. */
  base: string;
}

/** Asks gh for a list. */
function ask<T>(place: Place, args: string[], item: z.ZodType<T>, context: CliContext): T[] {
  const command = [...args, "--repo", place.repo];
  const { code, stdout, stderr } = context.exec("gh", command, place.root);
  let raw: unknown = null;
  try {
    raw = JSON.parse(stdout);
  } catch {
    // The check below says what is wrong.
  }
  const list = z.array(item).safeParse(raw);
  if (code !== 0 || !list.success) {
    throw new CliError(`gh ${args.slice(0, 2).join(" ")} failed: ${stderr.trim()}`);
  }
  return list.data;
}

const issueSchema = z.object({
  number: z.int(),
  title: z.string(),
  body: z.string(),
  updatedAt: z.string(),
  labels: z.array(z.object({ name: z.string() })),
});
const listIssues = (place: Place, context: CliContext) => {
  const fields = "number,title,body,updatedAt,labels";
  const args = ["issue", "list", "--state", "open", "--limit", "100", "--json", fields];
  return ask(place, args, issueSchema, context).map((issue) => ({
    ...issue,
    labels: issue.labels.map(({ name }) => name),
  }));
};

/** Open issues that nobody has put on the board yet. */
function newIssues(place: Place, context: CliContext): LookedAt | null {
  const all = listIssues(place, context);
  const found = all
    .filter(
      ({ labels, body }) =>
        !labels.some((name) => name.includes("status:")) && !FROM_SCHEDULE.test(body),
    )
    .slice(0, MOST_ISSUES);
  if (found.length === 0) {
    return null;
  }
  const said = found.flatMap(({ number }): Said[] => {
    const { title, card, comments } = readTalk(place.root, place.repo, number, context);
    const name = `#${String(number)}`;
    return [
      { ...card, text: `Issue ${name}: ${title}\n\n${card.text}` },
      ...comments.map((item) => ({ ...item, text: `A comment on ${name}:\n\n${item.text}` })),
    ];
  });
  return {
    key: found.map(({ number, updatedAt }) => `${String(number)}@${updatedAt}`).join(" "),
    facts: [
      ...found.map(
        ({ number, labels }) => `#${String(number)} has the labels: ${labels.join(", ") || "none"}`,
      ),
      ...all
        .filter((issue) => !found.includes(issue))
        .map(({ number, title }) => `Also open, for finding doubles: #${String(number)} ${title}`),
    ],
    said,
  };
}

const runSchema = z.object({
  databaseId: z.int(),
  workflowName: z.string(),
  status: z.string(),
  conclusion: z.string().nullable(),
  url: z.string(),
  headSha: z.string(),
});

/** Workflows whose last run on the base branch failed. */
function develop(place: Place, context: CliContext): LookedAt | null {
  const fields = "databaseId,workflowName,status,conclusion,url,headSha";
  const args = ["run", "list", "--branch", place.base, "--limit", "50", "--json", fields];
  const seen = new Set<string>();
  // The newest run comes first.
  const last = ask(place, args, runSchema, context).filter(({ workflowName, status }) => {
    const isNew = status === "completed" && !seen.has(workflowName);
    if (isNew) {
      seen.add(workflowName);
    }
    return isNew;
  });
  const failed = last.filter(({ conclusion }) => FAILED.includes(conclusion ?? ""));
  if (failed.length === 0) {
    return null;
  }
  const said = failed.slice(0, 3).map(({ databaseId, workflowName }): Said => {
    const log = ["run", "view", String(databaseId), "--log-failed", "--repo", place.repo];
    const { stdout } = context.exec("gh", log, place.root);
    const text = hideTokens(stdout).slice(-LOG_CHARS) || "GitHub has no log.";
    return { login: null, canWrite: false, text: `The log of ${workflowName}:\n\n${text}` };
  });
  return {
    key: failed.map(({ databaseId }) => String(databaseId)).join(" "),
    facts: failed.map(
      ({ workflowName, url, headSha }) =>
        `${workflowName} failed on ${place.base} at ${headSha.slice(0, 7)}: ${url}`,
    ),
    said,
  };
}

const updateSchema = z.object({
  number: z.int(),
  title: z.string(),
  url: z.string(),
  body: z.string(),
  headRefOid: z.string(),
  mergeable: z.string(),
  statusCheckRollup: z.array(
    z.object({ conclusion: z.string().nullish(), state: z.string().nullish() }),
  ),
});

/** The open pull requests of Dependabot. */
function dependabot(place: Place, context: CliContext): LookedAt | null {
  const fields = "number,title,url,body,headRefOid,mergeable,statusCheckRollup";
  const args = ["pr", "list", "--app", "dependabot", "--limit", "20", "--json", fields];
  const updates = ask(place, args, updateSchema, context).map((update) => {
    const states = update.statusCheckRollup.map(({ conclusion, state }) => conclusion ?? state);
    const isRed = states.some((state) => /FAILURE|ERROR|TIMED_OUT/.test(state ?? ""));
    const isOpen = states.some((state) => !state || /PENDING|EXPECTED/.test(state));
    return { ...update, checks: isRed ? "failed" : isOpen ? "still running" : "passed" };
  });
  if (updates.length === 0) {
    return null;
  }
  return {
    key: updates.map(({ number, headRefOid, checks }) => [number, headRefOid, checks]).join(" "),
    facts: updates.map(
      ({ title, url, checks, mergeable }) =>
        `${url} ${title}. Checks: ${checks}. Conflict: ${mergeable === "CONFLICTING" ? "yes" : "no"}`,
    ),
    said: updates.map(({ number, body }) => ({
      ...{ login: "dependabot[bot]", canWrite: false },
      text: `#${String(number)}\n\n${body.slice(0, TEXT_CHARS)}`,
    })),
  };
}

/** Branches and cards that nobody has touched for weeks. */
function branches({ root, ...rest }: Place, context: CliContext): LookedAt | null {
  const place = { root, ...rest };
  const now = Date.now();
  const git = (...args: string[]) => readGit(root, args, context).split("\n").filter(Boolean);
  git("fetch", "--quiet", "origin");
  // A branch that is gone on origin can still be in this checkout.
  const alive = new Set(git("ls-remote", "--heads", "origin").map((line) => line.split("\t")[1]));
  const merged = new Set(
    git(
      "for-each-ref",
      `--merged=origin/${place.base}`,
      "--format=%(refname)",
      "refs/remotes/origin",
    ),
  );
  const format =
    "--format=%(refname)%09%(committerdate:iso-strict)%09%(authorname)%09%(objectname)";
  const old = git("for-each-ref", format, "refs/remotes/origin").flatMap((line) => {
    const [ref = "", date = "", author = "", commit = ""] = line.split("\t");
    const name = ref.replace("refs/remotes/origin/", "");
    const days = Math.floor((now - new Date(date).getTime()) / DAY);
    const isKept = [place.base, "main", "master", "HEAD"].includes(name);
    return !isKept && alive.has(`refs/heads/${name}`) && days >= OLD_BRANCH_DAYS
      ? [{ name, days, author, commit, isMerged: merged.has(ref) }]
      : [];
  });
  const cards = listIssues(place, context).filter(
    ({ labels, updatedAt }) =>
      labels.some((name) => name.endsWith("status:in-progress")) &&
      now - new Date(updatedAt).getTime() > OLD_CARD_DAYS * DAY,
  );
  if (old.length + cards.length === 0) {
    return null;
  }
  return {
    key: [...old.map(({ commit }) => commit), ...cards.map(({ number }) => number)].join(" "),
    facts: [
      ...old.map(
        ({ name, days, author, isMerged }) =>
          `The branch ${name} of ${author} is ${String(days)} days old and ${isMerged ? "merged" : "not merged"} into ${place.base}.`,
      ),
      ...cards.map(
        ({ number, title, updatedAt }) =>
          `#${String(number)} ${title} is in progress, and nobody wrote there since ${updatedAt.slice(0, 10)}.`,
      ),
    ],
    said: [],
  };
}

/** The code itself, which the agent reads in its folder. */
function code({ root, base }: Place, context: CliContext): LookedAt {
  const line = readGit(root, ["ls-remote", "origin", `refs/heads/${base}`], context);
  return { key: line.slice(0, 40), facts: [`The folder holds the newest ${base}.`], said: [] };
}

const LOOKS: Record<Schedule["looksAt"], (place: Place, context: CliContext) => LookedAt | null> = {
  "new-issues": newIssues,
  develop,
  dependabot,
  branches,
  code,
};

/** Collects what a schedule is about. Null means that there is nothing, so no agent has to start. */
export const lookAt = (what: Schedule["looksAt"], place: Place, context: CliContext) =>
  LOOKS[what](place, context);
