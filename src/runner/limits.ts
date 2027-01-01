// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Device, Journal, Pause, RepoRules, RunnerId } from "../types/index.js";
import { AGENTS } from "../device/agents.js";
import { runsToday } from "./journal.js";

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const LIMIT =
  /(?:hit|reached|exceeded) your [\w ]*limit|limit reached|usage limit|quota|rate.?limit|resource.?exhausted|too many requests/i;
const SIGNED_OUT =
  /not (?:logged|signed) in|authentication.?(?:required|error)|\/login|log in again|token (?:has )?expired|invalid (?:api key|authentication)/i;

/** Reads when a limit ends from a message such as "resets 3:45pm" or "resets Mon 12am". */
export function resetTime(text: string, now: Date): Date | null {
  const epoch = /\|(\d{10})\b/.exec(text)?.[1];
  if (epoch) {
    return new Date(Number(epoch) * 1000);
  }
  const wait = /\bin (?:(\d+)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?\b/i.exec(text);
  if (wait && (wait[1] ?? wait[2])) {
    const minutes = Number(wait[1] ?? 0) * 60 + Number(wait[2] ?? 0);
    return new Date(now.getTime() + minutes * 60_000);
  }
  const clock =
    /resets?\b[^\d\n]*?(?:\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b[^\d\n]*)?(\d{1,2})(?::(\d\d))?\s*([ap]m)/i.exec(
      text,
    );
  if (!clock) {
    return null;
  }
  const [, weekday, hour, minute = "0", half = ""] = clock;
  const at = new Date(now);
  at.setHours((Number(hour) % 12) + (half.toLowerCase() === "pm" ? 12 : 0), Number(minute), 0, 0);
  if (weekday) {
    at.setDate(at.getDate() + ((WEEKDAYS.indexOf(weekday.toLowerCase()) - at.getDay() + 7) % 7));
  }
  if (at <= now) {
    at.setDate(at.getDate() + (weekday ? 7 : 1));
  }
  return at;
}

/** Whether a message is about the plan or the sign-in, and not about the card. */
export function readPause(text: string, now: Date): Pause | null {
  const short = text.replace(/\s+/g, " ").trim().slice(0, 200);
  if (SIGNED_OUT.test(text)) {
    return { why: "signed-out", text: short, until: null };
  }
  return LIMIT.test(text)
    ? {
        why: "limit",
        text: short,
        until: (resetTime(text, now) ?? new Date(now.getTime() + HOUR)).toISOString(),
      }
    : null;
}

/** A time for people: only the clock when it is soon. */
export function showTime(time: Date, now: Date): string {
  const clock = time.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const isSoon = time.getTime() - now.getTime() < DAY;
  return isSoon
    ? clock
    : `${clock} on ${time.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}`;
}

/** Whether agents may start at this time of day. The hours may go past midnight. */
export function isInHours(hours: string | null, now: Date): boolean {
  const [from = 0, to = 0] = (hours ?? "")
    .split("-")
    .map((time) => time.split(":").map(Number))
    .map(([hour = 0, minute = 0]) => hour * 60 + minute);
  const at = now.getHours() * 60 + now.getMinutes();
  return from === to || (from < to ? at >= from && at < to : at >= from || at < to);
}

/** Why an agent cannot start now, or null when it can. */
export function whyNot(
  id: RunnerId,
  repo: string,
  rules: RepoRules,
  device: Device,
  journal: Journal,
  now: Date,
): string | null {
  const { title, vkTool } = AGENTS[id];
  const pause = journal.pauses[id];
  if (pause?.why === "signed-out") {
    return `${title} is not signed in. Run: vk machine signin ${vkTool}`;
  }
  if (pause?.until && new Date(pause.until) > now) {
    return `the plan of ${title} has no room left until ${showTime(new Date(pause.until), now)}`;
  }
  const own = device.agents[id]?.runsPerDay ?? 0;
  if (runsToday(journal, id, now).length >= own) {
    return `${title} had its ${String(own)} runs for today`;
  }
  const most = rules.runsPerDay;
  if (most !== undefined && runsToday(journal, id, now, repo).length >= most) {
    return `${title} had the ${String(most)} runs that ${repo} allows a day`;
  }
  return null;
}
