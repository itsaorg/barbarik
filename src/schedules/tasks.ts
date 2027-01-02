// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { readTalk } from "../cards/talk.js";
import { comment } from "../cards/vk-cards.js";
import { CliError } from "../cli/cli-error.js";
import { workBranches } from "../rules/protected.js";
import { schedulePrompt } from "../runner/prompt.js";
import {
  forEverybody,
  inFreshFolder,
  isOffline,
  logRun,
  notePause,
  runAgent,
  tidy,
} from "../runner/session.js";
import { writeTemp } from "../runner/agents.js";
import type {
  Assignment,
  CliContext,
  Device,
  LookedAt,
  Schedule,
  ScheduleMark,
  Task,
  WorkResult,
} from "../types/index.js";
import { callVk } from "../vk/call.js";
import { lookAt } from "./look-at.js";
import { isDue, readMarks, setMark } from "./marker.js";
import { periodOf } from "./period.js";
import { trustedSchedules } from "./read.js";

type Watched = Device["watched"][number];

const ROLE = "parikshak";
/** Time for everything around the agent. */
const SPARE_MINUTES = 30;
const createdSchema = z.object({ number: z.int(), url: z.string() });
const issueUrl = (repo: string, issue: number): string =>
  `https://github.com/${repo}/issues/${String(issue)}`;

/** The issue of an earlier run, if it is still open. */
function openIssue(root: string, repo: string, issue: number | null, context: CliContext) {
  if (issue === null) {
    return null;
  }
  const args = ["issue", "view", String(issue), "--repo", repo, "--json", "state"];
  const { code, stdout } = context.exec("gh", [...args, "--jq", ".state"], root);
  return code === 0 && stdout.trim() === "OPEN" ? issue : null;
}

/** Lets an agent write its report, and puts it into an issue. A person decides what follows. */
async function report(
  place: Assignment,
  name: string,
  schedule: Schedule,
  found: LookedAt,
  { issue, base }: { issue: number | null; base: string },
  context: CliContext,
  signal: AbortSignal,
): Promise<WorkResult & { issue: number | null }> {
  const { root, repo } = place;
  const url = issue === null ? null : issueUrl(repo, issue);
  const before = issue === null ? null : readTalk(root, repo, issue, context);
  return inFreshFolder(root, base, context, async (folder) => {
    const prompt = schedulePrompt(schedule, found, before, repo);
    const onStart = () => undefined;
    const answer = await runAgent(
      place,
      { card: `${repo}#${name}`, folder, role: ROLE, prompt, base, onStart },
      context,
      signal,
    );
    if (typeof answer === "string") {
      return { outcome: "failed", detail: answer, url, issue };
    }
    if ("why" in answer) {
      return { ...notePause(place.agent, answer, context), issue };
    }
    const { title, body } = tidy(answer, folder, context);
    if (answer.outcome === "blocked") {
      return { outcome: "blocked", detail: title, url, issue };
    }
    if (body === "") {
      return { outcome: "nothing", detail: "nothing new to say", url, issue };
    }
    const file = writeTemp(folder, "report.txt", `${body}\n\nSchedule: \`${name}\`\n`);
    if (issue !== null) {
      comment(folder, issue, file, context);
      return { outcome: "published", detail: title, url, issue };
    }
    const args = ["gh:issue:create", "--title", title || schedule.title, "--body-file", file];
    const { data } = callVk(folder, [...args, "--yes"], createdSchema, context);
    return { outcome: "published", detail: title, url: data.url, issue: data.number };
  });
}

/** Claims one run, does it, and writes down that it is done. */
async function runSchedule(
  place: Assignment,
  name: string,
  schedule: Schedule,
  last: ScheduleMark | null,
  context: CliContext,
  signal: AbortSignal,
): Promise<WorkResult> {
  const { root, repo, limits } = place;
  const now = new Date();
  const isSame = (mark: ScheduleMark): boolean =>
    periodOf(schedule.every, new Date(mark.at)) === periodOf(schedule.every, now);
  const tries = last?.state === "running" && isSame(last) ? last.tries + 1 : 1;
  const until = new Date(now.getTime() + (limits.minutesPerRun + SPARE_MINUTES) * 60_000);
  const before = { issue: last?.issue ?? null, seen: last?.seen ?? null };
  const at = now.toISOString();
  const start = { at, state: "running" as const, tries, until: until.toISOString(), ...before };
  const claim = setMark(root, name, last, start, context);
  if (claim === null) {
    throw new CliError("another device was faster");
  }
  let result: WorkResult & { issue: number | null };
  let seen = before.seen;
  let end: ((result: WorkResult) => void) | null = null;
  try {
    const { develop: base } = workBranches(root, context);
    const issue = openIssue(root, repo, before.issue, context);
    const found = lookAt(schedule.looksAt, { root, repo, base }, context);
    if (found === null || found.key === seen) {
      result = { outcome: "nothing", detail: "nothing new", url: null, issue: before.issue };
    } else {
      end = logRun(place, `${repo}#${name}`, ROLE, context);
      result = await report(place, name, schedule, found, { issue, base }, context, signal);
      seen = ["published", "nothing"].includes(result.outcome) ? found.key : seen;
    }
  } catch (error) {
    const detail = forEverybody(error instanceof Error ? error.message : String(error), context);
    result = {
      ...{ outcome: isOffline(error) ? "paused" : "failed", detail, url: null },
      issue: before.issue,
    };
  }
  if (signal.aborted && result.outcome !== "published") {
    result = { ...result, outcome: "stopped", detail: "it was not finished" };
  }
  const { issue, ...rest } = result;
  end?.(rest);
  const isOpen = ["failed", "paused", "stopped"].includes(result.outcome);
  const next = {
    ...{ at, issue, seen, until: new Date().toISOString() },
    state: isOpen ? ("running" as const) : ("done" as const),
    // Only a failure of the work itself counts as a try.
    tries: result.outcome === "failed" ? tries : tries - 1,
  };
  try {
    setMark(root, name, claim, next, context);
  } catch {
    // Without a network the claim ends on its own.
  }
  return rest;
}

/** The schedules that this device runs for a repo, and that are due. */
export function findSchedules(
  place: Watched,
  choose: (what: string) => Assignment | string,
  context: CliContext,
): { tasks: Task[]; problems: string[] } {
  const { folder: root, repo, schedules: names } = place;
  if (names.length === 0) {
    return { tasks: [], problems: [] };
  }
  const all = trustedSchedules(root, context);
  const marks = readMarks(root, context);
  const problems: string[] = [];
  const tasks = names.flatMap((name): Task[] => {
    const schedule = all.get(name);
    const mark = marks.get(name) ?? null;
    if (!schedule) {
      problems.push(
        `${repo} has no schedule ${name} any more. Turn it off with: brk schedule off ${name}`,
      );
      return [];
    }
    if (!isDue(schedule.every, mark, new Date())) {
      return [];
    }
    const text = `the schedule "${schedule.title}" of ${repo}`;
    return [
      {
        ...{ text, url: null, card: null, name: `${repo}#${name}` },
        plan: () => {
          const chosen = choose(text);
          return typeof chosen === "string"
            ? chosen
            : {
                agent: chosen.agent,
                start: (stopped) => runSchedule(chosen, name, schedule, mark, context, stopped),
              };
        },
      },
    ];
  });
  return { tasks, problems };
}
