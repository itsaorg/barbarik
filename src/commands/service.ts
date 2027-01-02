// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { AGENTS } from "../device/agents.js";
import { readDevice } from "../device/profile.js";
import { RUNNER_IDS } from "../runner/agents.js";
import { readJournal, runsToday, updateJournal } from "../runner/journal.js";
import { isInHours, showTime } from "../runner/limits.js";
import { isServiceOn } from "../service/find.js";
import type { CliContext, CommandResult, GlobalOptions } from "../types/index.js";
import { openUpdates, readUpdates } from "../updates/state.js";
import { isAlive } from "../util/is-alive.js";

const DAY = 24 * 60 * 60_000;
const WARN_DAYS = 5;
const MARKS = { running: "▶️ ", done: "✅", failed: "❌", blocked: "✋", stopped: "⏹️ " };

/** `brk pause`: nothing new starts, and the current card finishes. */
export function pause(context: CliContext, { dryRun }: GlobalOptions): CommandResult {
  const { pausedSince } = readJournal(context.home);
  const since = pausedSince ?? new Date().toISOString();
  if (!dryRun) {
    updateJournal(context.home, () => ({ pausedSince: since }));
  }
  return {
    data: { pausedSince: since, dryRun },
    text: [
      `${dryRun ? "Would start" : "Starts"} nothing new. The current card finishes. Go on with: brk resume`,
    ],
  };
}

/** `brk resume` */
export function resume(context: CliContext, { dryRun }: GlobalOptions): CommandResult {
  if (!dryRun) {
    updateJournal(context.home, () => ({ pausedSince: null }));
  }
  return {
    data: { pausedSince: null, dryRun },
    text: [`Agents ${dryRun ? "would be" : "are"} allowed to start again.`],
  };
}

/** `brk service status`: what `brk run` does, and the reason for everything that waits. */
export function serviceStatus(context: CliContext, atLogin = isServiceOn(context)): CommandResult {
  const now = new Date();
  const journal = readJournal(context.home);
  const device = readDevice(context.home);
  const isRunning = journal.now !== null && isAlive(journal.now.pid);
  const agents = RUNNER_IDS.flatMap((id) => {
    const allowed = device?.agents[id];
    if (!allowed) {
      return [];
    }
    const pauseOf = journal.pauses[id] ?? null;
    const ends = journal.signInEnds[id] ?? null;
    return [
      {
        agent: id,
        runsToday: runsToday(journal, id, now).length,
        runsPerDay: allowed.runsPerDay,
        pause: pauseOf,
        signInEnds: ends,
      },
    ];
  });
  const updates = openUpdates(readUpdates(context.home)).length;
  const notes = [
    ...Object.values(journal.chores).flatMap((chore) => chore.notes),
    ...(updates > 0
      ? [
          `${String(updates)} ${updates === 1 ? "update is" : "updates are"} ready. See: brk updates list`,
        ]
      : []),
  ];
  const reasons = [
    ...(journal.pausedSince === null ? [] : ["Paused. Go on with: brk resume"]),
    ...(device && !isInHours(device.hours, now)
      ? [`Agents may start only during ${device.hours ?? ""}.`]
      : []),
    ...(isRunning ? (journal.now?.reasons ?? []) : []),
  ];
  const warnings = agents.flatMap(({ agent, signInEnds }) => {
    const { title, vkTool } = AGENTS[agent];
    const left = signInEnds === null ? Infinity : new Date(signInEnds).getTime() - now.getTime();
    return left < WARN_DAYS * DAY
      ? [
          `The sign-in of ${title} ends ${left <= 0 ? "now" : `at ${showTime(new Date(signInEnds ?? 0), now)}`}. Renew it with: vk machine signin ${vkTool}`,
        ]
      : [];
  });
  return {
    data: {
      running: isRunning,
      atLogin,
      now: isRunning ? journal.now : null,
      pausedSince: journal.pausedSince,
      agents,
      reasons,
      notes,
      pulls: journal.pulls.map(({ repo, number, url, tries, waitsAt }) => ({
        pull: `${repo}#${String(number)}`,
        url,
        tries,
        needsPerson: waitsAt !== null,
      })),
      reviews: journal.reviews,
      unfinished: journal.unfinished.map(({ repo, card, branch, path, problems }) => ({
        card: `${repo}#${String(card.number)}`,
        branch,
        path,
        problems,
      })),
    },
    text: [
      isRunning
        ? (journal.now?.text ?? "")
        : `Barbarik does not run. Start it with: ${atLogin ? "brk service on" : "brk run"}`,
      atLogin ? "It starts at every login." : "It does not start at the login.",
      ...agents.map(({ agent, runsToday: used, runsPerDay, pause: waits }) => {
        const until = waits?.until ? ` until ${showTime(new Date(waits.until), now)}` : "";
        const why = waits ? `, waits${until}: ${waits.text}` : "";
        return `${AGENTS[agent].title.padEnd(12)} ${String(used)} of ${String(runsPerDay)} runs today${why}`;
      }),
      ...notes.map((note) => `🔔 ${note}`),
      ...reasons.map((reason) => `⏸️  ${reason}`),
      ...journal.pulls
        .filter(({ waitsAt }) => waitsAt !== null)
        .map(({ url }) => `✋ ${url} needs a person`),
      ...journal.reviews
        .filter(({ file }) => file !== null)
        .map(({ url, file }) => `👀 A draft of your review of ${url} is in ${file ?? ""}`),
      ...journal.unfinished.map(
        ({ repo, card, path }) => `🔁 ${repo}#${String(card.number)} is not finished, in ${path}`,
      ),
    ],
    warnings,
  };
}

/** `brk log`: every start of an agent, the newest last. */
export function log({ last }: { last?: string }, context: CliContext): CommandResult {
  const count = Math.max(1, Math.trunc(Number(last ?? "20")) || 20);
  const runs = readJournal(context.home).runs.slice(-count);
  return {
    data: { runs },
    text:
      runs.length > 0
        ? runs.map((run) => {
            const start = new Date(run.startedAt);
            const end = run.endedAt === null ? new Date() : new Date(run.endedAt);
            const minutes = Math.round((end.getTime() - start.getTime()) / 60_000);
            const day = start.toLocaleDateString("sv-SE");
            const clock = showTime(start, start);
            return `${MARKS[run.outcome]} ${day} ${clock}  ${run.card ?? ""}  ${AGENTS[run.agent].title}, ${String(minutes)} min  ${run.url ?? run.detail}`;
          })
        : ["No agent has worked here yet."],
  };
}
