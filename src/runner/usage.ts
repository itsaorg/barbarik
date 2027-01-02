// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { z } from "zod";
import { BRK_FOLDER } from "../config/files.js";
import { AGENTS } from "../device/agents.js";
import type { CliContext, PlanReading, PlanWindow, RunnerId } from "../types/index.js";
import { readJson } from "../util/read-json.js";
import { writeJson } from "../util/write-json.js";
import { guardEnv } from "./guard.js";
import { showTime } from "./limits.js";

/** How long a reading counts as the state of now. */
const FRESH = 10 * 60_000;
const DAY = 24 * 60 * 60_000;
const KEPT = 35 * DAY;
/** From this share on, the 5-hour limit is nearly used up. */
const NEARLY = 0.9;
const MONTHS = "JanFebMarAprMayJunJulAugSepOctNovDec";

const stored = z.object({
  readings: z.array(
    z.object({
      agent: z.enum(["claude", "antigravity"]),
      at: z.string(),
      plan: z.string().nullable(),
      windows: z.array(
        z.object({
          window: z.enum(["5h", "week"]),
          group: z.string().nullable(),
          used: z.number(),
          resetsAt: z.string().nullable(),
        }),
      ),
    }),
  ),
});

const share = z.object({ utilization: z.number(), resetsAt: z.number() });
const eventSchema = z.object({
  type: z.literal("rate_limit_event"),
  rate_limit_info: z.object({
    unifiedWindows: z.object({ five_hour: share, seven_day: share }),
  }),
});
// A turn means that a model answered, so its text says nothing about the limits.
const usageSchema = z.object({ num_turns: z.literal(0), result: z.string() });
const authSchema = z.object({ subscriptionType: z.string() });
const quotaSchema = z.object({
  command: z.object({
    data: z.object({
      groups: z.array(
        z.object({
          name: z.string(),
          buckets: z.array(
            z.object({
              window: z.string(),
              remaining_fraction: z.number(),
              reset_time: z.string().nullish(),
            }),
          ),
        }),
      ),
    }),
  }),
});

/** The limits that a run of Claude Code reports by itself. Empty when it does not say both. */
export function eventWindows(events: unknown[]): PlanWindow[] {
  const found = events.flatMap((event) => {
    const parsed = eventSchema.safeParse(event);
    return parsed.success ? [parsed.data.rate_limit_info.unifiedWindows] : [];
  });
  const last = found.at(-1);
  const of = (window: PlanWindow["window"], { utilization, resetsAt }: z.infer<typeof share>) => ({
    ...{ window, group: null, used: utilization },
    resetsAt: new Date(resetsAt * 1000).toISOString(),
  });
  return last ? [of("5h", last.five_hour), of("week", last.seven_day)] : [];
}

/** What a clock in a time zone shows at a moment, written as if it were UTC. */
function wallClock(time: number, timeZone: string): number {
  const format = new Intl.DateTimeFormat("en-US", {
    ...{ timeZone, hourCycle: "h23", year: "numeric", month: "numeric" },
    ...{ day: "numeric", hour: "numeric", minute: "numeric" },
  });
  const parts = Object.fromEntries(
    format.formatToParts(time).map(({ type, value }) => [type, Number(value)]),
  );
  const { year = 0, month = 1, day = 1, hour = 0, minute = 0 } = parts;
  return Date.UTC(year, month - 1, day, hour, minute);
}

/** Reads a time such as "Jan 4, 3:30am (Asia/Kolkata)". */
function usageTime(text: string, now: Date): string | null {
  const found =
    /^(?:([A-Z][a-z]{2}) (\d{1,2})(?:,| at) )?(\d{1,2})(?::(\d\d))?\s*([ap]m)(?: \(([\w/+-]+)\))?/.exec(
      text,
    );
  if (!found) {
    return null;
  }
  const [, month, day, hour, minute = "0", half, zone] = found;
  try {
    const timeZone = zone ?? new Intl.DateTimeFormat().resolvedOptions().timeZone;
    const today = new Date(wallClock(now.getTime(), timeZone));
    const at = (year: number, later: number): number => {
      const wall = Date.UTC(
        year,
        month === undefined ? today.getUTCMonth() : MONTHS.indexOf(month) / 3,
        (day === undefined ? today.getUTCDate() : Number(day)) + later,
        (Number(hour) % 12) + (half === "pm" ? 12 : 0),
        Number(minute),
      );
      return wall - (wallClock(wall, timeZone) - wall);
    };
    const year = today.getUTCFullYear();
    let time = at(year, 0);
    if (time < now.getTime() - DAY) {
      time = at(year + 1, 0);
    } else if (day === undefined && time < now.getTime()) {
      time = at(year, 1);
    }
    return new Date(time).toISOString();
  } catch {
    // A time zone that Node.js does not know.
    return null;
  }
}

/** The limits in the text of `/usage`. The rest of that text is not kept. */
export function usageWindows(text: string, now: Date): PlanWindow[] {
  const line =
    /^Current (session|week)(?: \(([^)]*)\))?: (\d+(?:\.\d+)?)% used(?:.*?\bresets (.+))?/gm;
  return [...text.matchAll(line)].map(([, kind, group, percent, resets]) => ({
    window: kind === "session" ? "5h" : "week",
    group: group === undefined || group === "all models" ? null : group,
    used: Number(percent) / 100,
    resetsAt: resets === undefined ? null : usageTime(resets, now),
  }));
}

/** The limits that `agy usage --json` gives. */
export function quotaWindows(json: unknown): PlanWindow[] {
  const parsed = quotaSchema.safeParse(json);
  const groups = parsed.success ? parsed.data.command.data.groups : [];
  return groups.flatMap(({ name, buckets }) =>
    buckets.flatMap(({ window, remaining_fraction: left, reset_time: resets }) =>
      window === "5h" || window === "weekly"
        ? [
            {
              window: window === "5h" ? window : ("week" as const),
              group: name,
              used: 1 - left,
              resetsAt: resets ?? null,
            },
          ]
        : [],
    ),
  );
}

const limitsFile = (home: string): string => path.join(home, BRK_FOLDER, "limits.json");

/** Every reading that is kept. A broken file counts as empty, so it stops nothing. */
export function readReadings(home: string): PlanReading[] {
  try {
    return stored.parse(readJson(limitsFile(home)) ?? { readings: [] }).readings;
  } catch {
    return [];
  }
}

/** Adds a reading, and removes the ones that are older than 35 days. */
function keepReading(home: string, reading: PlanReading): PlanReading {
  const since = Date.now() - KEPT;
  const readings = [...readReadings(home), reading].filter(
    ({ at }) => new Date(at).getTime() > since,
  );
  writeJson(limitsFile(home), { readings });
  return reading;
}

const latest = (home: string, agent: RunnerId): PlanReading | undefined =>
  readReadings(home)
    .filter((item) => item.agent === agent)
    .at(-1);

/** Keeps what a run said about the limits. */
export function keepRunLimits(agent: RunnerId, windows: PlanWindow[], home: string): void {
  const plan = latest(home, agent)?.plan ?? null;
  keepReading(home, { agent, at: new Date().toISOString(), plan, windows });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text.trim());
  } catch {
    return null;
  }
}

/** Asks the program of an agent, in a way that calls no model. */
function ask(id: RunnerId, paidBy: string, context: CliContext): PlanReading {
  const env = guardEnv(id, paidBy, context);
  const folder = path.join(context.home, BRK_FOLDER);
  const json = (...args: string[]): unknown =>
    parseJson(context.exec(AGENTS[id].command, args, folder, { env, timeoutMs: 60_000 }).stdout);
  const reading = { agent: id, at: new Date().toISOString() };
  if (id === "antigravity") {
    return { ...reading, plan: null, windows: quotaWindows(json("usage", "--json")) };
  }
  const auth = authSchema.safeParse(json("auth", "status", "--json"));
  const usage = usageSchema.safeParse(
    json(
      ...["--print", "/usage", "--output-format", "json", "--no-session-persistence"],
      // No hooks or servers of the person start for this.
      ...["--setting-sources", "project", "--strict-mcp-config"],
    ),
  );
  return {
    ...reading,
    plan: auth.success ? auth.data.subscriptionType : null,
    windows: usage.success ? usageWindows(usage.data.result, new Date()) : [],
  };
}

/** The limits of now: the last reading while it is fresh, and otherwise a new one. */
export function currentReading(id: RunnerId, paidBy: string, context: CliContext): PlanReading {
  const last = latest(context.home, id);
  const isFresh =
    last !== undefined &&
    Date.now() - new Date(last.at).getTime() < FRESH &&
    // A run says nothing about the plan, so the first one after it asks.
    (id !== "claude" || last.plan !== null || last.windows.length === 0);
  return isFresh ? last : keepReading(context.home, ask(id, paidBy, context));
}

/** Why a limit leaves no room for a new run, or null. Without an answer, nothing stops. */
export function whyFull(
  id: RunnerId,
  { windows }: PlanReading,
  keepWeek: number,
  now: Date,
): string | null {
  const full = windows.find(
    ({ window, used, resetsAt }) =>
      (resetsAt === null || new Date(resetsAt) > now) &&
      used >= (window === "week" ? (100 - keepWeek) / 100 : NEARLY),
  );
  if (!full) {
    return null;
  }
  const name = full.window === "week" ? "weekly" : "5-hour";
  const until = full.resetsAt === null ? "" : ` until ${showTime(new Date(full.resetsAt), now)}`;
  const kept = full.window === "week" ? `, and ${String(keepWeek)}% is kept for you` : "";
  return `${AGENTS[id].title} has used ${String(Math.round(full.used * 100))}% of its ${name} limit${kept}, so it waits${until}`;
}
