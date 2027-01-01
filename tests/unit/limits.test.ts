// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readResult } from "../../src/runner/agents.js";
import { readJournal, updateJournal } from "../../src/runner/journal.js";
import { isInHours, readPause, resetTime } from "../../src/runner/limits.js";
import type { CardRun } from "../../src/types/index.js";
import { answer, fakeBoard, readyCard } from "../fake-board.js";
import { tempTree } from "../helpers.js";

// A Friday.
const now = new Date(2027, 0, 1, 14, 0);
const inHours = (hours: number) => new Date(Date.now() + hours * 60 * 60_000).toISOString();
const isWindows = process.platform === "win32";

const run = (more: Partial<CardRun> = {}): CardRun => ({
  id: "1",
  subagent: "shilpi",
  model: "sonnet",
  card: "acme/app#1",
  startedAt: new Date().toISOString(),
  endedAt: new Date().toISOString(),
  outcome: "done",
  agent: "claude",
  detail: "feat: add a file",
  url: "https://github.com/acme/app/pull/1",
  ...more,
});

describe("the message of a plan", () => {
  it.each([
    ["You've hit your session limit · resets 3:45pm", new Date(2027, 0, 1, 15, 45)],
    ["You've hit your session limit · resets 1am", new Date(2027, 0, 2, 1, 0)],
    ["You've hit your weekly limit · resets Mon 12:00am", new Date(2027, 0, 4, 0, 0)],
    ["You've hit your weekly limit · resets Fri 9am", new Date(2027, 0, 8, 9, 0)],
    ["Quota exceeded. Try again in 2h 5m.", new Date(2027, 0, 1, 16, 5)],
    ["Quota exceeded.", null],
  ])("%s", (text, time) => {
    expect(resetTime(text, now)).toEqual(time);
    expect(readPause(text, now)).toMatchObject({
      why: "limit",
      until: (time ?? new Date(2027, 0, 1, 15, 0)).toISOString(),
    });
  });

  it("is not mixed up with a card that failed", () => {
    expect(readPause("Login expired · Please run /login", now)?.why).toBe("signed-out");
    expect(readPause("The tests of the login page failed", now)).toBeNull();
    const result = { code: 1, stdout: "", stderr: "", stopped: null };
    const limit = { is_error: true, result: "You've hit your session limit · resets 3:45pm" };
    expect(readResult("claude", { ...result, stdout: JSON.stringify(limit) })).toMatchObject({
      answer: null,
      pause: { why: "limit" },
    });
  });
});

it.each([
  [null, 3, true],
  ["09:00-17:00", 14, true],
  ["09:00-17:00", 17, false],
  ["22:00-06:00", 23, true],
  ["22:00-06:00", 5, true],
  ["22:00-06:00", 14, false],
])("the hours %s at %i", (hours, hour, allowed) => {
  expect(isInHours(hours, new Date(2027, 0, 1, hour))).toBe(allowed);
});

describe("brk run with limits", () => {
  const work = ({ write }: { write: (file: string, text: string) => void }) => {
    write("a.txt", "a");
    return answer("done");
  };
  const both = { agents: { claude: {}, antigravity: {} } };

  it("lets another agent take over when a plan has no room left", async () => {
    const board = fakeBoard(
      [readyCard(7)],
      (call) =>
        path.basename(call.program).startsWith("claude")
          ? { is_error: true, result: "You've hit your session limit · resets 3:45pm" }
          : { status: "SUCCESS", ...work(call) },
      { device: both },
    );
    const { data } = await board.brk(["run", "--once"]);
    expect(data).toMatchObject({ cards: [{ outcome: "paused" }, { outcome: "published" }] });
    const folders = board.agentCalls.map(({ folder }) => folder);
    expect(folders[0]).toBe(folders[1]);
    expect(readJournal(board.home).pauses.claude?.why).toBe("limit");
    expect((await board.brk(["service", "status"])).data).toMatchObject({
      running: false,
      agents: [{ agent: "claude", pause: { why: "limit" } }, { agent: "antigravity" }],
    });
  });

  it("waits with a reason, and goes on after the reset", async () => {
    const board = fakeBoard([readyCard(7)], work);
    const pause = (until: string) => ({ claude: { why: "limit" as const, text: "", until } });
    updateJournal(board.home, () => ({ pauses: pause(inHours(1)) }));
    expect((await board.brk(["run", "--once"])).data.warnings).toEqual([
      expect.stringContaining("no room left until"),
    ]);
    updateJournal(board.home, () => ({ pauses: pause(inHours(-1)) }));
    expect((await board.brk(["run", "--once"])).data).toMatchObject({
      cards: [{ outcome: "published" }],
    });
  });

  it("keeps the runs a day of the person and of the repo", async () => {
    const rules = { ".barbarik/brk.json": { rules: { runsPerDay: 1 } } };
    const board = fakeBoard([readyCard(7)], work, {
      files: rules,
      device: { agents: { claude: { runsPerDay: 2 } } },
    });
    const look = async () => (await board.brk(["run", "--once"])).data.warnings;
    updateJournal(board.home, () => ({ runs: [run()] }));
    expect(await look()).toEqual([expect.stringContaining("1 runs that acme/app allows")]);
    updateJournal(board.home, () => ({ runs: [run({ card: "a/b#1" }), run({ card: "a/b#2" })] }));
    expect(await look()).toEqual([expect.stringContaining("had its 2 runs for today")]);
    updateJournal(board.home, () => ({ runs: [run({ startedAt: inHours(-48) })] }));
    expect(await look()).toEqual([]);
  });

  it("starts nothing new while it is paused or outside the hours", async () => {
    const board = fakeBoard([readyCard(7)], work);
    await board.brk(["pause"]);
    expect((await board.brk(["run", "--once"])).data.warnings).toEqual([
      expect.stringContaining("brk resume"),
    ]);
    expect((await board.brk(["service", "status"])).data.reasons).toEqual([
      expect.stringContaining("brk resume"),
    ]);
    await board.brk(["resume"]);
    expect((await board.brk(["run", "--once"])).data).toMatchObject({
      cards: [{ outcome: "published" }],
    });
    const hour = (new Date().getHours() + 2) % 24;
    const clock = (value: number) => `${String(value % 24).padStart(2, "0")}:00`;
    const night = fakeBoard([readyCard(7)], work, {
      device: { hours: `${clock(hour)}-${clock(hour + 1)}` },
    });
    expect((await night.brk(["run", "--once"])).data.warnings).toEqual([
      expect.stringContaining("may start only during"),
    ]);
    expect(night.agentCalls).toEqual([]);
  });

  it("finishes the current card after brk pause", async () => {
    const board = fakeBoard([readyCard(7), readyCard(8)], async (call) => {
      await board.brk(["pause"]);
      return work(call);
    });
    const controller = new AbortController();
    const { data } = await board.brk(["run"], {
      whenStopped: () => controller.signal,
      sleep: () => {
        controller.abort();
        return Promise.resolve();
      },
    });
    expect(data).toMatchObject({ cards: [{ outcome: "published" }] });
    expect(readJournal(board.home).pausedSince).not.toBeNull();
  });
});

describe("what people see", () => {
  it("shows each run, and warns before a sign-in ends", async () => {
    const board = fakeBoard([]);
    updateJournal(board.home, () => ({
      runs: [run(), run({ id: "2", outcome: "failed", url: null, detail: "it made no commit" })],
      signInEnds: { claude: inHours(24) },
    }));
    const shown = (await board.brk(["log", "--last", "1"])).data;
    expect(shown.runs).toMatchObject([{ id: "2", outcome: "failed" }]);
    expect((await board.brk(["service", "status"])).data.warnings).toEqual([
      expect.stringContaining("vk machine signin"),
    ]);
  });

  it("does not write the folders of a person on GitHub", async () => {
    const board = fakeBoard([readyCard(7)], () =>
      answer("blocked", "Where?", `See ${path.join(board.home, "secret-place")}`),
    );
    await board.brk(["run", "--once"]);
    const body = board.state().comments?.[0]?.body ?? "";
    expect(body).toContain(isWindows ? "~\\secret-place" : "~/secret-place");
  });

  it("starts with an empty journal, and says when a file is broken", () => {
    expect(readJournal(tempTree()).runs).toEqual([]);
    const home = tempTree({ ".barbarik/runs.json": { runs: [{ id: 1 }] } });
    expect(() => readJournal(home)).toThrow(/runs\.json is not valid/);
    expect(existsSync(path.join(home, ".barbarik/runs.json"))).toBe(true);
  });
});
