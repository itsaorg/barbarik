// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { readPullTalk } from "../cards/pulls.js";
import { CliError } from "../cli/cli-error.js";
import { BRK_FOLDER } from "../config/files.js";
import { readGit, tryGit } from "../git/run.js";
import { hideTokens } from "../output/redact.js";
import type { Assignment, CliContext, PullState, ReviewDraft, WorkResult } from "../types/index.js";
import { writeTemp } from "./agents.js";
import { updateJournal } from "./journal.js";
import { reviewPrompt } from "./prompt.js";
import { isOffline, logRun, notePause, runAgent } from "./session.js";

const same = (one: ReviewDraft, repo: string, number: number): boolean =>
  one.repo === repo && one.number === number;

/** Forgets the drafts for pull requests that no longer wait for this person. */
export function dropOldReviews(
  repo: string,
  waiting: PullState[],
  reviews: ReviewDraft[],
  { home }: CliContext,
): void {
  const old = reviews.filter(
    (item) => item.repo === repo && !waiting.some(({ number }) => number === item.number),
  );
  if (old.length > 0) {
    for (const { file } of old) {
      if (file !== null) {
        rmSync(file, { force: true });
      }
    }
    updateJournal(home, (journal) => ({
      reviews: journal.reviews.filter(
        (item) => !old.some((one) => one.number === item.number && one.repo === item.repo),
      ),
    }));
  }
}

/** Lets an agent read a change next to the code of the base branch, in a folder of its own. */
async function readChange(
  place: Assignment,
  pull: PullState,
  context: CliContext,
  signal: AbortSignal,
): Promise<WorkResult & { text: string | null }> {
  const { root, repo } = place;
  const name = `${repo}#${String(pull.number)}`;
  const failed = (detail: string) => ({
    ...{ outcome: "failed" as const, detail, url: pull.url, text: null },
  });
  const talk = readPullTalk(root, repo, pull.number, context);
  const diff = context.exec("gh", ["pr", "diff", String(pull.number), "--repo", repo], root);
  if (diff.code !== 0) {
    throw new CliError(`Could not read the change of ${name}. ${diff.stderr.trim()}`);
  }
  readGit(root, ["fetch", "--quiet", "origin", pull.base], context);
  const temp = mkdtempSync(path.join(tmpdir(), "brk-review-"));
  const folder = path.join(temp, "code");
  try {
    readGit(root, ["worktree", "add", "--quiet", "--detach", folder, "FETCH_HEAD"], context);
    writeTemp(folder, "review.diff", diff.stdout);
    const found = await runAgent(
      place,
      {
        ...{ folder, role: "parikshak", prompt: reviewPrompt(talk, name) },
        onStart: () => undefined,
      },
      context,
      signal,
    );
    if (typeof found === "string") {
      return failed(found);
    }
    if ("why" in found) {
      return { ...notePause(place.agent, found, context), text: null };
    }
    const title = hideTokens(found.title).replace(/\s+/g, " ").trim();
    const text = `# ${title}\n\nA draft for ${pull.url} at ${pull.commit.slice(0, 7)}. Nothing was posted.\n\n${hideTokens(found.body).trim()}\n`;
    return { outcome: "published", detail: `a draft of the review: ${title}`, url: pull.url, text };
  } finally {
    tryGit(root, ["worktree", "remove", "--force", folder], context);
    rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

/** Writes the draft of a review on this device. It never approves and posts nothing. */
export async function draftReview(
  place: Assignment,
  pull: PullState,
  context: CliContext,
  stopped: AbortSignal,
): Promise<WorkResult> {
  const { repo } = place;
  const end = logRun(place, `${repo}#${String(pull.number)}`, "parikshak", context);
  let result: WorkResult;
  let file: string | null = null;
  try {
    const { text, ...rest } = await readChange(place, pull, context, stopped);
    result = rest;
    if (text !== null) {
      const folder = path.join(context.home, BRK_FOLDER, "reviews");
      file = path.join(folder, `${repo.replace("/", "-")}-${String(pull.number)}.md`);
      mkdirSync(folder, { recursive: true });
      writeFileSync(file, text, { mode: 0o600 });
      result.detail += `, in ${file}`;
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    result = { outcome: isOffline(error) ? "paused" : "failed", detail, url: pull.url };
  }
  if (stopped.aborted && file === null) {
    result = { outcome: "stopped", detail: "the draft was not finished", url: pull.url };
  }
  if (result.outcome === "published" || result.outcome === "failed") {
    // A failed draft is not tried again before the next commit, because a person can review alone.
    const { number, title, url, commit } = pull;
    const draft = { repo, number, title, url, commit, file };
    updateJournal(context.home, ({ reviews }) => ({
      reviews: [...reviews.filter((item) => !same(item, repo, number)), draft],
    }));
  }
  end(result);
  return result;
}
