// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { readResult } from "../../src/runner/agents.js";
import { readJournal } from "../../src/runner/journal.js";
import { readReadings, usageWindows, whyFull } from "../../src/runner/usage.js";
import type { PlanReading, PlanWindow } from "../../src/types/index.js";
import { writeJson } from "../../src/util/write-json.js";
import { answer, fakeBoard, readyCard } from "../fake-board.js";

const inHours = (hours: number) => new Date(Date.now() + hours * 60 * 60_000).toISOString();

/** What the programs print. `week` is the used percent of the week. */
const plans =
  (week: number) =>
  (program: string, args: string[]): string => {
    if (program === "agy") {
      const bucket = (window: string, left: number) => ({
        ...{ window, remaining_fraction: left, reset_time: inHours(2) },
      });
      const buckets = [bucket("weekly", 1 - week / 100), bucket("5h", 0.75)];
      return JSON.stringify({
        command: { data: { groups: [{ name: "Gemini Models", buckets }] } },
      });
    }
    return args[0] === "auth"
      ? JSON.stringify({ loggedIn: true, subscriptionType: "pro", email: "ana@example.com" })
      : JSON.stringify({
          num_turns: 0,
          result: `Current session: 25% used · resets 11:59pm\nCurrent week (all models): ${String(week)}% used\n`,
        });
  };

const both = { agents: { claude: {}, antigravity: {} } };
const work = ({ write }: { write: (file: string, text: string) => void }) => {
  write("a.txt", "a");
  return answer("done");
};

it("reads the text of /usage, with its time zone and over the turn of a year", () => {
  const now = new Date("2026-12-31T10:00:00Z");
  const text = [
    "Current session: 25% used · 2h of 5h · resets Dec 31, 4:40pm (Asia/Kolkata)",
    "Current week (all models): 64% used · day 6 of 7 · resets Jan 4, 3am (Asia/Kolkata)",
    "Current week (Opus): 0% used",
    "  91%  Start fresh",
  ].join("\n");
  expect(usageWindows(text, now)).toEqual([
    { window: "5h", group: null, used: 0.25, resetsAt: "2026-12-31T11:10:00.000Z" },
    { window: "week", group: null, used: 0.64, resetsAt: "2027-01-03T21:30:00.000Z" },
    { window: "week", group: "Opus", used: 0, resetsAt: null },
  ]);
});

it("takes the answer and the limits out of the stream of a run", () => {
  const share = (utilization: number) => ({ utilization, resetsAt: 1_800_000_000 });
  const event = {
    type: "rate_limit_event",
    rate_limit_info: { unifiedWindows: { five_hour: share(0.25), seven_day: share(0.63) } },
  };
  const read = (...lines: object[]) =>
    readResult("claude", {
      code: 0,
      stdout: lines.map((line) => JSON.stringify(line)).join("\n"),
      stderr: "",
      stopped: null,
    });
  expect(read(event, { type: "result", ...answer("done") })).toMatchObject({
    answer: { outcome: "done" },
    windows: [
      { window: "5h", used: 0.25 },
      { window: "week", used: 0.63 },
    ],
  });
  // A stream that breaks off is no answer, and its events are no message about a used up plan.
  const broken = read(event);
  expect(broken.answer).toBeNull();
  expect(broken).not.toHaveProperty("pause");
});

it.each([
  ["week", 0.69, 1, false],
  ["week", 0.7, 1, true],
  ["week", 0.7, -1, false],
  ["5h", 0.89, 1, false],
  ["5h", 0.9, 1, true],
] as const)("a %s limit at %f that resets in %i h is full: %s", (window, used, hours, full) => {
  const one: PlanWindow = { window, used, group: null, resetsAt: inHours(hours) };
  const reading: PlanReading = { agent: "claude", at: inHours(0), plan: null, windows: [one] };
  expect(whyFull("claude", reading, 30, new Date()) !== null).toBe(full);
});

it("takes the tokens that a run used out of its answer", () => {
  const read = (id: "claude" | "antigravity", more: object) =>
    readResult(id, { code: 0, stdout: JSON.stringify(more), stderr: "", stopped: null });
  const model = { inputTokens: 1, outputTokens: 2, cacheReadInputTokens: 3, costUSD: 9 };
  const claude = { type: "result", ...answer("done"), modelUsage: { a: model, b: model } };
  expect(read("claude", claude).tokens).toBe(12);
  const agy = { status: "ERROR", usage: { input_tokens: 5, output_tokens: 7 } };
  expect(read("antigravity", agy).tokens).toBe(12);
  expect(read("claude", { type: "result", ...answer("done") })).not.toHaveProperty("tokens");
});

it("keeps the tokens of a run in the log", async () => {
  const modelUsage = { sonnet: { inputTokens: 40, outputTokens: 2 } };
  const board = fakeBoard([readyCard(1)], (call) => ({ ...work(call), modelUsage }));
  await board.brk(["run", "--once"]);
  expect(readJournal(board.home).runs).toMatchObject([{ card: "acme/app#1", tokens: 42 }]);
});

describe("brk device limits", () => {
  it("shows the limits, and calls no model", async () => {
    const board = fakeBoard([], work, { device: both, plans: plans(64) });
    expect((await board.brk(["device", "limits"])).data).toMatchObject({
      keepWeek: 30,
      agents: [
        {
          agent: "claude",
          plan: "pro",
          isReadable: true,
          windows: [
            { window: "5h", usedPercent: 25 },
            { window: "week", usedPercent: 64, resetsAt: null },
          ],
        },
        { agent: "antigravity", plan: null, windows: [{ usedPercent: 64 }, { usedPercent: 25 }] },
      ],
    });
    const { out } = await board.show(["device", "limits"]);
    expect(out).toContain("Weekly: 64% used");
    expect(out).not.toMatch(/token|example\.com/i);
    // The second time, the reading was still fresh.
    expect(board.planCalls).toEqual([
      "claude auth status --json",
      "claude --print /usage --output-format json --no-session-persistence --setting-sources project --strict-mcp-config",
      "agy usage --json",
    ]);
    expect(board.agentCalls).toEqual([]);
  });

  it("says when the limits are not readable, and does not take the text of a model", async () => {
    const board = fakeBoard([readyCard(7)], work, {
      plans: () => JSON.stringify({ num_turns: 1, result: "Current session: 99% used" }),
    });
    expect((await board.show(["device", "limits"])).out).toContain("not readable");
    expect((await board.brk(["run", "--once"])).data).toMatchObject({
      cards: [{ outcome: "published" }],
    });
  });

  it("removes readings after 35 days, and asks again when one is old", async () => {
    const board = fakeBoard([], work, { plans: plans(1) });
    const old = (days: number) => ({
      ...{ agent: "claude", at: inHours(-24 * days), plan: "pro", windows: [] },
    });
    writeJson(`${board.home}/.barbarik/limits.json`, { readings: [old(36), old(34)] });
    await board.brk(["device", "limits"]);
    expect(readReadings(board.home).map(({ windows }) => windows.length)).toEqual([0, 2]);
  });
});

describe("brk run and the limits of a plan", () => {
  it("starts no run when the kept share of the week is reached", async () => {
    const board = fakeBoard([readyCard(7)], work, { plans: plans(75) });
    expect((await board.brk(["run", "--once"])).data.warnings).toEqual([
      expect.stringContaining("30% is kept for you"),
    ]);
    expect(board.agentCalls).toEqual([]);
    await board.brk(["device", "set", "keep-week", "10"]);
    expect((await board.brk(["run", "--once"])).data).toMatchObject({
      cards: [{ outcome: "published" }],
    });
  });

  it("keeps what a run says about the limits", async () => {
    const share = { utilization: 0.5, resetsAt: 1_900_000_000 };
    const event = {
      type: "rate_limit_event",
      rate_limit_info: { unifiedWindows: { five_hour: share, seven_day: share } },
    };
    const board = fakeBoard(
      [readyCard(7)],
      (call) => {
        const stdout = [event, work(call)].map((line) => JSON.stringify(line)).join("\n");
        return { code: 0, stdout, stderr: "", stopped: null };
      },
      { plans: plans(1) },
    );
    await board.brk(["run", "--once"]);
    expect(readReadings(board.home).at(-1)).toMatchObject({
      plan: "pro",
      windows: [{ used: 0.5 }, { used: 0.5 }],
    });
  });
});
