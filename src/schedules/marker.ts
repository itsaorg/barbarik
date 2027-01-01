// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { NO_QUESTIONS } from "../git/github.js";
import { readGit, tryGit } from "../git/run.js";
import type { CliContext, Schedule, ScheduleMark } from "../types/index.js";
import { isRecord } from "../util/read-json.js";
import { periodOf } from "./period.js";

/**
 * Every schedule has a ref on origin that says when it ran last. Git changes a ref only when it
 * still is what we saw, so of two devices only one gets the run. It is neither a branch nor a tag,
 * so it starts no workflow and GitHub does not show it.
 */
const REFS = "refs/barbarik/schedules/";
const NETWORK = { timeoutMs: 60_000, env: NO_QUESTIONS };
const MOST_TRIES = 2;
const ME = ["-c", "user.name=brk", "-c", "user.email=brk@localhost"];

const shape = z.object({
  at: z.iso.datetime(),
  state: z.enum(["running", "done"]),
  tries: z.int(),
  until: z.iso.datetime(),
  issue: z.int().nullable(),
  seen: z.string().nullable(),
});

/** Reads the message of a commit. Somebody with write access can put anything there. */
function parse(text: string): z.infer<typeof shape> | null {
  try {
    const raw: unknown = JSON.parse(text);
    return isRecord(raw) ? (shape.safeParse(raw).data ?? null) : null;
  } catch {
    return null;
  }
}

/** When each schedule of a repo ran last, on any device. */
export function readMarks(root: string, context: CliContext): Map<string, ScheduleMark> {
  const marks = new Map<string, ScheduleMark>();
  const ask = ["ls-remote", "origin", `${REFS}*`];
  const { code, stdout, stderr } = context.exec("git", ask, root, NETWORK);
  if (code !== 0) {
    throw new CliError(`Could not read the last runs from origin. ${stderr.trim()}`);
  }
  for (const line of stdout.split("\n").filter(Boolean)) {
    const [commit = "", ref = ""] = line.trim().split("\t");
    if (tryGit(root, ["cat-file", "-e", `${commit}^{commit}`], context) === null) {
      const fetch = ["fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "origin", ref];
      context.exec("git", fetch, root, NETWORK);
    }
    const found = parse(tryGit(root, ["show", "-s", "--format=%B", commit], context) ?? "");
    // An unreadable mark still has a commit, so the next run replaces it.
    const empty = { at: new Date(0).toISOString(), until: new Date(0).toISOString() };
    marks.set(ref.slice(REFS.length), {
      commit,
      ...(found ?? { ...empty, state: "done", tries: 0, issue: null, seen: null }),
    });
  }
  return marks;
}

/** Whether a schedule has to run now. A run that was missed happens once, whenever that is. */
export function isDue(every: Schedule["every"], mark: ScheduleMark | null, now: Date): boolean {
  if (mark === null) {
    return true;
  }
  if (mark.state === "running" && new Date(mark.until) > now) {
    return false;
  }
  const isOld = periodOf(every, new Date(mark.at)) < periodOf(every, now);
  return isOld || (mark.state === "running" && mark.tries < MOST_TRIES);
}

/** Replaces a mark when nobody else did it first. Returns the new one, or null. */
export function setMark(
  root: string,
  name: string,
  before: ScheduleMark | null,
  next: Omit<ScheduleMark, "commit">,
  context: CliContext,
): ScheduleMark | null {
  const tree = readGit(root, ["hash-object", "-t", "tree", "-w", "--stdin"], context).trim();
  const message = JSON.stringify(next);
  const commit = readGit(root, [...ME, "commit-tree", tree, "-m", message], context).trim();
  const ref = `${REFS}${name}`;
  const push = [
    // The hooks of the repo check code, and there is none in this commit.
    ...["push", "--quiet", "--no-verify", `--force-with-lease=${ref}:${before?.commit ?? ""}`],
    ...["origin", `${commit}:${ref}`],
  ];
  const { code, stderr } = context.exec("git", push, root, NETWORK);
  if (code === 0) {
    return { ...next, commit };
  }
  if (/stale info|rejected|cannot lock ref|already exists/i.test(stderr)) {
    return null;
  }
  throw new CliError(`Could not write down the run of ${name} on origin. ${stderr.trim()}`);
}
