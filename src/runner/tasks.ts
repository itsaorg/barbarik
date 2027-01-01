// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describeCard } from "../cards/match.js";
import { listPulls } from "../cards/pulls.js";
import type {
  Assignment,
  CliContext,
  Device,
  OwnPull,
  PullState,
  Seen,
  Task,
  WorkResult,
} from "../types/index.js";
import { findSchedules } from "../schedules/tasks.js";
import { findRepair, repairPull } from "./follow-up.js";
import { readJournal, updateJournal } from "./journal.js";
import { chooseAgent, findCards, planJob } from "./pick.js";
import { draftReview, dropOldReviews } from "./review.js";
import { giveBack, workOn } from "./work.js";

type Watched = Device["watched"][number];

/** A task around a pull request. The agent is chosen when it is its turn. */
const pullTask = (
  place: Watched,
  { number, title, url }: Pick<PullState, "number" | "title" | "url">,
  what: string,
  device: Device,
  context: CliContext,
  start: (place: Assignment, context: CliContext, stopped: AbortSignal) => Promise<WorkResult>,
): Task => {
  const text = `${what} ${place.repo}#${String(number)} ${title}`;
  return {
    ...{ text, url, name: `${place.repo}#${String(number)}`, card: null },
    plan: () => {
      const chosen = chooseAgent(place, text, null, device, context);
      return typeof chosen === "string"
        ? chosen
        : { agent: chosen.agent, start: (stopped) => start(chosen, context, stopped) };
    },
  };
};

const REASONS = {
  request: "the requested change of",
  conflict: "the conflict of",
  checks: "the failed checks of",
};

/** The pull requests of one repo that need this device. */
function findPullTasks(
  place: Watched,
  own: OwnPull[],
  isDry: boolean,
  device: Device,
  context: CliContext,
): Task[] {
  const { folder: root, repo } = place;
  const open = own.length > 0 ? listPulls(root, "--author", context) : [];
  const closed = own.filter((pull) => !open.some(({ number }) => number === pull.number));
  if (closed.length > 0 && !isDry) {
    updateJournal(context.home, ({ pulls }) => ({
      pulls: pulls.filter(
        (pull) => pull.repo !== repo || !closed.some(({ number }) => number === pull.number),
      ),
    }));
  }
  const repairs = own.flatMap((pull) => {
    const now = open.find(({ number }) => number === pull.number);
    const repair = now ? findRepair(root, pull, now, isDry, context) : null;
    return repair && now
      ? [
          pullTask(place, now, REASONS[repair.why], device, context, (chosen, ...rest) =>
            repairPull(chosen, repair, ...rest),
          ),
        ]
      : [];
  });
  const waiting = listPulls(root, "--reviewer", context).filter(({ draft }) => !draft);
  const { reviews } = readJournal(context.home);
  if (!isDry) {
    dropOldReviews(repo, waiting, reviews, context);
  }
  const isDone = ({ number, commit }: PullState): boolean =>
    reviews.some((item) => item.repo === repo && item.number === number && item.commit === commit);
  const drafts = waiting
    .filter((pull) => !isDone(pull))
    .map((pull) =>
      pullTask(place, pull, "a review draft for", device, context, (chosen, ...rest) =>
        draftReview(chosen, pull, ...rest),
      ),
    );
  return [...repairs, ...drafts];
}

/**
 * Everything that this device could do now, the most important first: cards that were started,
 * then pull requests, then new cards, then the schedules of the repos.
 */
export function findTasks(
  device: Device,
  seen: Map<string, Seen>,
  isDry: boolean,
  context: CliContext,
): { tasks: Task[]; problems: string[] } {
  const { found: waiting, problems, reachable } = findCards(device.watched, seen, context);
  const { pulls, unfinished } = readJournal(context.home);
  const aboutPulls = reachable.flatMap((place) => {
    try {
      const own = pulls.filter(({ repo }) => repo === place.repo);
      return findPullTasks(place, own, isDry, device, context);
    } catch (error) {
      problems.push(`${place.repo}: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  });
  const cards = waiting.map(({ place, card }) => {
    const isStarted = unfinished.some(
      (item) => item.repo === place.repo && item.card.number === card.number,
    );
    const task: Task = {
      ...{ text: describeCard(card), url: card.url, card },
      name: `${place.repo}#${String(card.number)}`,
      plan: () => {
        const job = planJob(place, card, device, context);
        if (typeof job === "string") {
          if (!isDry) {
            giveBack(place.repo, card, context);
          }
          return job;
        }
        return { agent: job.agent, start: (stopped) => workOn(job, context, stopped) };
      },
    };
    return { isStarted, task };
  });
  const pick = (started: boolean): Task[] =>
    cards.filter(({ isStarted }) => isStarted === started).map(({ task }) => task);
  const regular = reachable.flatMap((place) => {
    try {
      const found = findSchedules(
        place,
        (what) => chooseAgent(place, what, null, device, context),
        context,
      );
      problems.push(...found.problems);
      return found.tasks;
    } catch (error) {
      problems.push(`${place.repo}: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  });
  return { tasks: [...pick(true), ...aboutPulls, ...pick(false), ...regular], problems };
}
