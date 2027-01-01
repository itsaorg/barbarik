// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isDue, readMarks, setMark } from "../../src/schedules/marker.js";
import { periodOf } from "../../src/schedules/period.js";
import { buildScheduleSchema, scheduleSchema } from "../../src/schedules/schema.js";
import { TEMPLATES } from "../../src/schedules/templates.js";
import { exec } from "../../src/util/exec.js";
import type { ScheduleMark } from "../../src/types/index.js";
import { answer, fakeBoard, readyCard } from "../fake-board.js";
import { fakeContext, tempTree } from "../helpers.js";

const FILE = ".barbarik/schedules/sort-issues.json";
const DAY = 24 * 60 * 60_000;
const files = { [FILE]: TEMPLATES["sort-issues"] };
const issue = (number: number, more: object = {}) => ({
  ...{ number, title: "It crashes", body: "Help", updatedAt: "2026-12-30T00:00:00Z", labels: [] },
  ...more,
});
const mark = (more: Partial<ScheduleMark> = {}): ScheduleMark => ({
  ...{ commit: "", at: new Date().toISOString(), state: "done", tries: 0 },
  ...{ until: new Date(0).toISOString(), issue: null, seen: null },
  ...more,
});
/** A board with one schedule that this device runs. */
const scheduled = (...[work, more]: [Parameters<typeof fakeBoard>[1]?, object?]) => {
  const talks = [31, 32, 501].map((number) => readyCard(number, { status: "backlog" }));
  const board = fakeBoard(talks, work ?? (() => answer("done", "Two issues", "#31 is a bug.")), {
    files,
    ...more,
  });
  board.change((state) => {
    state.gh = { "issue list": [issue(31)], "issue view": "OPEN" };
  });
  return board;
};
/** Moves the last run of the schedule into the past. */
const makeOld = (root: string) => {
  const context = fakeContext({ exec });
  const last = readMarks(root, context).get("sort-issues") ?? null;
  const at = new Date(Date.now() - DAY).toISOString();
  setMark(root, "sort-issues", last, { ...mark(), ...last, at }, context);
};

describe("when a schedule is due", () => {
  it("counts in days, weeks and months of UTC", () => {
    const time = new Date("2027-01-03T23:30:00Z");
    expect(periodOf("day", time)).toBe("2027-01-03");
    // A Sunday belongs to the week that started in December.
    expect(periodOf("week", time)).toBe("2026-12-28");
    expect(periodOf("month", time)).toBe("2027-01");
  });

  const now = new Date("2027-01-04T10:00:00Z");
  const later = "2027-01-04T11:00:00Z";
  it.each([
    ["never ran", null, true],
    ["ran today", mark({ at: "2027-01-04T01:00:00Z" }), false],
    ["ran two weeks ago, which makes one run", mark({ at: "2026-12-20T01:00:00Z" }), true],
    ["runs elsewhere", mark({ at: later, state: "running", until: later }), false],
    [
      "was left by a device that is gone",
      mark({ at: "2027-01-04T01:00:00Z", state: "running", tries: 1 }),
      true,
    ],
    ["failed twice today", mark({ at: "2027-01-04T01:00:00Z", state: "running", tries: 2 }), false],
  ])("%s", (_, last, due) => {
    expect(isDue("day", last, now)).toBe(due);
  });
});

it("has valid templates, and a schema for editors", () => {
  for (const template of Object.values(TEMPLATES)) {
    expect(scheduleSchema.parse(template)).toEqual(template);
  }
  expect(JSON.parse(readFileSync("schema/schedule.schema.json", "utf8"))).toEqual(
    buildScheduleSchema(),
  );
});

describe("brk schedule", () => {
  it("writes a file, which does nothing before it is merged", async () => {
    const board = fakeBoard([]);
    expect((await board.brk(["schedule", "add", "sort-issues"])).code).toBe(0);
    expect(existsSync(path.join(board.repo.root, FILE))).toBe(true);
    expect((await board.brk(["schedule", "add", "sort-issues"])).err).toMatch(/already there/);
    expect((await board.brk(["schedule", "add", "x"])).err).toMatch(/There is no schedule x/);
    const on = await board.brk(["schedule", "on", "sort-issues", "--yes"]);
    expect(on.err).toMatch(/default branch of acme\/app has no schedule/);
    expect((await board.brk(["schedule", "list"])).data).toMatchObject({
      repo: [{ name: "sort-issues", isMerged: false, isOn: false, lastRun: null }],
    });
  });

  it("is turned on by a maintainer only, and turned off again", async () => {
    const other = scheduled(undefined, { login: "bo" });
    expect((await other.brk(["schedule", "on", "sort-issues", "--yes"])).err).toMatch(
      /Only a maintainer/,
    );
    const board = scheduled();
    expect((await board.brk(["run", "--once"])).data).toMatchObject({ cards: [] });
    await board.brk(["schedule", "on", "sort-issues", "--yes"]);
    expect((await board.brk(["schedule", "list"])).data).toMatchObject({ repo: [{ isOn: true }] });
    await board.brk(["schedule", "off", "sort-issues"]);
    expect((await board.brk(["run", "--once"])).data).toMatchObject({ cards: [] });
    expect(board.agentCalls).toEqual([]);
  });
});

describe("a schedule that is on", () => {
  it("writes one issue a day, and a comment when there is news", async () => {
    const board = scheduled();
    await board.brk(["schedule", "on", "sort-issues", "--yes"]);
    const first = await board.brk(["run", "--once"]);
    expect(first.data).toMatchObject({
      cards: [{ name: "acme/app#sort-issues", outcome: "published" }],
    });
    expect(board.state().created).toEqual([
      { title: "Two issues", body: "#31 is a bug.\n\nSchedule: `sort-issues`\n" },
    ]);
    expect(board.agentCalls[0]?.prompt).toMatch(/Issue #31/);

    await board.brk(["run", "--once"]);
    makeOld(board.repo.root);
    // The same issues as yesterday need no agent.
    await board.brk(["run", "--once"]);
    expect(board.agentCalls).toHaveLength(1);

    makeOld(board.repo.root);
    board.change((state) => {
      state.gh = { ...state.gh, "issue list": [issue(31), issue(32)] };
    });
    await board.brk(["run", "--once"]);
    expect(board.agentCalls[1]?.prompt).toMatch(/Your last report/);
    expect(board.state().created).toHaveLength(1);
    expect(board.state().comments).toMatchObject([{ number: 501 }]);
    expect(board.repo.git("worktree", "list").trim().split("\n")).toHaveLength(1);
    expect(readdirSync(tmpdir()).filter((name) => name.startsWith("brk-read-"))).toEqual([]);
  });

  it("names the other open issues, and turns links into the folder into paths", async () => {
    const board = scheduled(({ folder }) =>
      answer("done", "One", `[b.mjs](${pathToFileURL(folder).href}/b.mjs#L1)`),
    );
    board.change((state) => {
      const known = issue(30, { title: "Same", labels: [{ name: "status:backlog" }] });
      state.gh = { "issue list": [issue(31), known] };
    });
    await board.brk(["schedule", "on", "sort-issues", "--yes"]);
    await board.brk(["run", "--once"]);
    expect(board.agentCalls[0]?.prompt).toContain("#30 Same");
    expect(board.state().created?.[0]?.body).toMatch(/^\[b\.mjs\]\(b\.mjs#L1\)/);
  });

  it("starts no agent when there is nothing to look at", async () => {
    const board = scheduled();
    board.change((state) => {
      const sorted = issue(31, { labels: [{ name: "🚦 status:ready" }] });
      state.gh = { "issue list": [sorted, issue(40, { body: "x\n\nSchedule: `docs-check`" })] };
    });
    await board.brk(["schedule", "on", "sort-issues", "--yes"]);
    expect((await board.brk(["run", "--once"])).data).toMatchObject({
      cards: [{ outcome: "nothing" }],
    });
    expect(board.agentCalls).toEqual([]);
  });

  it("tries a failed run once more, and then waits for the next day", async () => {
    const board = scheduled(() => ({ is_error: true, result: "broken" }));
    await board.brk(["schedule", "on", "sort-issues", "--yes"]);
    await board.brk(["run", "--once"]);
    await board.brk(["run", "--once"]);
    await board.brk(["run", "--once"]);
    expect(board.agentCalls).toHaveLength(2);
    expect(board.state().created).toBeUndefined();
  });

  it("gives one run to one of two devices", () => {
    const { repo } = scheduled();
    const context = fakeContext({ exec });
    const set = (last: ScheduleMark | null) => setMark(repo.root, "x", last, mark(), context);
    const first = set(null);
    expect(first).not.toBeNull();
    expect(set(null)).toBeNull();
    expect(set(first)).not.toBeNull();
    // The other device still has the old one.
    expect(set(first)).toBeNull();
    expect(readMarks(repo.root, context).get("x")?.state).toBe("done");
    expect(repo.git("branch", "-a")).not.toMatch(/schedules/);
  });
});

describe("the regular work of the device", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("names sign-ins that ended and new versions, once a day and a week", async () => {
    const ask = vi.fn(() => Promise.resolve(Response.json({ version: "99.0.0" })));
    vi.stubGlobal("fetch", ask);
    const board = fakeBoard([], undefined, { chores: true });
    board.change((state) => {
      state.signIns = [{ id: "claude", title: "Claude Code", status: "signed-out" }];
    });
    await board.brk(["run", "--once"]);
    const { data } = await board.brk(["service", "status"]);
    expect(data.notes).toContain(
      "Claude Code is not signed in. Sign in with: vk machine signin claude",
    );
    expect(String(data.notes)).toMatch(/brk 99\.0\.0 is out/);
    const before = ask.mock.calls.length;
    await board.brk(["run", "--once"]);
    expect(ask).toHaveBeenCalledTimes(before);
    expect(board.agentCalls).toEqual([]);
  });

  it("removes only folders that are merged and that nobody changed", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed")));
    const board = fakeBoard([], undefined, { chores: true });
    const keep = tempTree({ "precious.txt": "keep me" });
    const make = (name: string, number: number) => {
      const folder = path.join(board.home, "worktrees", name);
      board.repo.git("worktree", "add", "-q", "-b", `feature/${name}`, folder, "origin/develop");
      return {
        repo: "acme/app",
        root: board.repo.root,
        path: folder,
        number,
        branch: `feature/${name}`,
      };
    };
    const merged = make("merged", 101);
    const changed = make("changed", 102);
    const moved = { ...make("moved", 103), branch: "feature/other" };
    writeFileSync(path.join(changed.path, "mine.txt"), "x");
    // Skills are linked like this on Windows. What the link points to has to survive.
    mkdirSync(path.join(board.repo.root, ".git", "info"), { recursive: true });
    writeFileSync(path.join(board.repo.root, ".git", "info", "exclude"), "linked\n");
    symlinkSync(keep, path.join(merged.path, "linked"), "junction");
    const file = path.join(board.home, ".barbarik", "runs.json");
    const write = (folders: object[]) => {
      writeFileSync(file, JSON.stringify({ folders }));
    };
    const head = board.repo.git("rev-parse", "origin/develop").trim();
    const view = (text: string) => {
      board.change((state) => {
        state.gh = { "pr view": text };
      });
    };
    view(`CLOSED ${head}`);
    write([merged, changed, moved]);
    await board.brk(["run", "--once"]);
    expect([merged, changed, moved].map((item) => existsSync(item.path))).toEqual([
      true,
      true,
      true,
    ]);
    view(`MERGED ${head}`);
    write([merged, changed, moved]);
    await board.brk(["run", "--once"]);
    expect([merged, changed, moved].map((item) => existsSync(item.path))).toEqual([
      false,
      true,
      true,
    ]);
    expect(readFileSync(path.join(keep, "precious.txt"), "utf8")).toBe("keep me");
    expect(board.repo.git("branch", "--list", "feature/merged")).toBe("");
    expect(String((await board.brk(["service", "status"])).data.notes)).toMatch(/not committed/);
  });
});
