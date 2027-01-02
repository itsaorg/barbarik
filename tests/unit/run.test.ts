// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { getFileInfo } from "prettier";
import { describe, expect, it, vi } from "vitest";
import { readResult, startAgent } from "../../src/runner/agents.js";
import { tidy } from "../../src/runner/session.js";
import { keepClaim } from "../../src/runner/lease.js";
import type { LaunchResult } from "../../src/types/index.js";
import { card } from "../cards.js";
import { answer, fakeBoard, readyCard } from "../fake-board.js";
import { fakeContext, fakeVk, tempTree } from "../helpers.js";

describe("brk run", () => {
  it("takes the most urgent card to a pull request, without the agent pushing", async () => {
    const urgent = readyCard(8, { labels: ["🔥 priority:high"], body: "Add done.txt." });
    const board = fakeBoard([readyCard(7), urgent], ({ write }) => {
      write("done.txt", "done");
      return answer("done", "feat: add done.txt");
    });
    const { code, data } = await board.brk(["run", "--once"]);
    expect(data).toMatchObject({
      cards: [{ outcome: "published", url: "https://github.com/acme/app/pull/101" }],
    });
    expect(code).toBe(0);
    expect(board.state().cards.map(({ status }) => status)).toEqual(["ready", "in-review"]);
    expect(board.state().pulls).toEqual([
      {
        branch: "feature/8-card-8",
        title: "feat: add done.txt",
        body: "It adds a file.\n",
        draft: false,
      },
    ]);
    const calls = board.vkCalls().join("\n");
    expect(calls).toContain("gh:issue:claim 8 --agent claude --lease 30");
    expect(calls).not.toMatch(/merge/);
    const [call] = board.agentCalls;
    expect(call?.prompt).toContain("Add done.txt.");
    expect(call?.args).toEqual(expect.arrayContaining(["--max-turns", "100", "--model", "sonnet"]));
    expect(call?.folder).not.toBe(board.repo.root);
  });

  it("shows what it would take, and changes nothing", async () => {
    const board = fakeBoard([readyCard(7)]);
    const { data } = await board.brk(["run", "--dry-run"]);
    expect(data).toMatchObject({ card: { number: 7 }, agent: "claude" });
    expect(board.agentCalls).toEqual([]);
    expect(board.state().cards[0]?.status).toBe("ready");
  });

  it.each([
    ["no commit", false, "", /made no commit/],
    ["files that are not committed", false, "x.txt", /not committed/],
  ])("counts %s as a failure", async (_name, commit, file, reason) => {
    const board = fakeBoard([readyCard(7)], ({ write }) => {
      if (file) {
        write("first.txt", "1");
        // Every try leaves something else behind.
        write(file, String(Math.random()), commit);
      }
      return answer("done");
    });
    const { code, data } = await board.brk(["run", "--once"]);
    expect(code).toBe(1);
    expect(data).toMatchObject({
      cards: [
        { outcome: "retry" },
        { outcome: "failed", detail: expect.stringMatching(reason) as string },
      ],
    });
    expect(board.agentCalls).toHaveLength(2);
    expect(board.agentCalls[1]?.prompt).toMatch(reason);
    expect(board.state().pulls).toBeUndefined();
    expect(board.state().cards[0]?.status).toBe("blocked");
    expect(board.state().comments).toEqual([
      { number: 7, body: expect.stringMatching(/tried 2 times[^]*1\. [^]*2\. /) as string },
    ]);
  });

  it("writes the questions of an agent on the card", async () => {
    const token = `ghp_${"a".repeat(36)}`;
    const board = fakeBoard([readyCard(7)], () =>
      answer("blocked", "Which file?", `There are two. ${token}`),
    );
    expect((await board.brk(["run", "--once"])).data).toMatchObject({
      cards: [{ outcome: "blocked", detail: "Which file?" }],
    });
    expect(board.state().comments).toEqual([
      { number: 7, body: expect.stringContaining("There are two. [hidden]") as string },
    ]);
  });

  it("goes on with the next card when somebody was faster", async () => {
    const board = fakeBoard([readyCard(7), readyCard(9)], ({ write }) => {
      write("done.txt", "done");
      return answer("done");
    });
    board.repo.git("branch", "feature/7-card-7");
    const { data } = await board.brk(["run", "--once"]);
    expect(data).toMatchObject({ cards: [{ card: { number: 9 }, outcome: "published" }] });
    expect(data.warnings).toEqual([expect.stringContaining("already exists")]);
  });

  it("looks again until somebody stops it", async () => {
    const controller = new AbortController();
    const waits: number[] = [];
    const board = fakeBoard([], ({ write }) => {
      write("a.txt", "a");
      return answer("done");
    });
    const { code, data } = await board.brk(["run"], {
      whenStopped: () => controller.signal,
      sleep: (seconds) => {
        waits.push(seconds);
        if (waits.length === 3) {
          board.change(({ cards }) => cards.push(readyCard(7)));
        } else if (waits.length >= 5) {
          controller.abort();
        }
        return Promise.resolve();
      },
    });
    expect(waits).toEqual([60, 90, 135, 60, 90]);
    expect(code).toBe(0);
    expect(data).toMatchObject({ cards: [{ card: { number: 7 } }] });
  });

  it("stops the agent when somebody ends it, and keeps the work", async () => {
    const controller = new AbortController();
    const board = fakeBoard([readyCard(7)], ({ write, signal }) => {
      write("half.txt", "half");
      controller.abort();
      expect(signal?.aborted).toBe(true);
      return { code: null, stdout: "", stderr: "", stopped: "signal" };
    });
    const { data } = await board.brk(["run"], { whenStopped: () => controller.signal });
    expect(data).toMatchObject({ cards: [{ outcome: "stopped" }] });
    expect(existsSync(path.join(board.agentCalls[0]?.folder ?? "", "half.txt"))).toBe(true);
    expect(board.state().pulls).toBeUndefined();
  });

  it("starts nothing without answers, for another account, or for an agent that is not allowed", async () => {
    const cards = [readyCard(7)];
    const nobody = fakeBoard(cards, undefined, { device: { watched: [] } });
    expect((await nobody.brk(["run", "--once"])).err).toContain("brk watch add");
    const other = fakeBoard(cards, undefined, { login: "bo" });
    expect((await other.brk(["run", "--once"])).data.warnings).toEqual([
      expect.stringContaining("@bo is signed in"),
    ]);
    const rules = { ".barbarik/brk.json": { rules: { agents: ["antigravity"] } } };
    const strict = fakeBoard(cards, undefined, { files: rules });
    expect((await strict.brk(["run", "--once"])).data.warnings).toEqual([
      expect.stringContaining("no agent is allowed"),
    ]);
    const all = [...nobody.agentCalls, ...other.agentCalls, ...strict.agentCalls];
    expect(all).toEqual([]);
  });
});

it("leaves out the line that a program writes about itself", () => {
  const body =
    "It adds a file.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n";
  const given = { outcome: "done" as const, title: "t", body };
  expect(tidy(given, tempTree(), fakeContext()).body).toBe("It adds a file.");
});

describe("an agent", () => {
  const ended = (stdout: unknown, more: Partial<LaunchResult> = {}): LaunchResult => ({
    code: 0,
    stdout: typeof stdout === "string" ? stdout : JSON.stringify(stdout),
    stderr: "",
    stopped: null,
    ...more,
  });
  const done = { outcome: "done", title: "t", body: "b" };

  it("gives Antigravity its task in a file that Git ignores", async () => {
    const folder = tempTree();
    let args: string[] = [];
    const context = fakeContext({
      launch: (_file, list) => {
        args = list;
        return Promise.resolve(ended({ status: "SUCCESS", structured_output: done }));
      },
    });
    const gitFolder = path.join(folder, "repo.git");
    const task = { folder, gitFolder, prompt: "Do it", model: null, turns: 5, minutes: 5, env: {} };
    const result = await startAgent("antigravity", task, context, new AbortController().signal);
    expect(result.answer).toEqual(done);
    expect(args.join(" ")).toContain(`--mode auto --sandbox --add-dir ${gitFolder}`);
    const temp = path.join(folder, ".barbarik/tmp");
    expect(readFileSync(path.join(temp, "task.txt"), "utf8")).toBe("Do it");
    const { permissions } = JSON.parse(readFileSync(path.join(temp, "settings.txt"), "utf8")) as {
      permissions: { allow: string[]; deny: string[] };
    };
    expect(permissions.allow).toEqual([`read_file(${path.join(folder, ".git")})`]);
    expect(permissions.deny).toEqual(expect.arrayContaining(["command(git push)", "command(gh)"]));
    // Prettier does not read the .gitignore in that folder, and would stop the commit.
    for (const name of readdirSync(temp)) {
      expect((await getFileInfo(path.join(temp, name))).inferredParser, name).toBeNull();
    }
    expect(readFileSync(path.join(folder, ".barbarik/tmp/.gitignore"), "utf8")).toBe("*\n");
  });

  it.each([
    ["claude", ended({ is_error: true, terminal_reason: "max_turns" }), /all its turns/],
    ["claude", ended({ is_error: true, result: "Something broke" }), /Something broke/],
    ["claude", ended("", { code: 1, stderr: "no sign-in" }), /gave no answer. no sign-in/],
    ["claude", ended({ result: "fine" }), /without saying/],
    ["claude", ended("", { stopped: "time" }), /too long/],
    ["antigravity", ended({ status: "ERROR", error: "invalid model" }), /invalid model/],
    ["antigravity", ended({ status: "CANCELED" }), /CANCELED/],
    ["antigravity", ended("oops"), /gave no answer. oops/],
  ] as const)("says why %s failed", (id, result, reason) => {
    expect(readResult(id, result)).toMatchObject({
      answer: null,
      reason: expect.stringMatching(reason) as string,
    });
  });
});

describe("a claim", () => {
  it("is renewed, and ends the work when it no longer counts", () => {
    vi.useFakeTimers();
    try {
      let code = 0;
      let asked = 0;
      const root = tempTree(fakeVk(""));
      const context = fakeContext({
        exec: () => {
          asked += 1;
          const reply = code === 0 ? { ok: true } : { ok: false, error: { message: "no" } };
          return { code, stdout: JSON.stringify(reply), stderr: "" };
        },
      });
      const lease = keepClaim(root, card, "claim-1", context);
      vi.advanceTimersByTime(25 * 60_000);
      expect(asked).toBe(2);
      code = 1;
      vi.advanceTimersByTime(25 * 60_000);
      expect(lease.signal.aborted).toBe(false);
      vi.advanceTimersByTime(10 * 60_000);
      expect(lease.signal.aborted).toBe(true);
      lease.end();

      code = 2;
      const lost = keepClaim(root, card, "claim-1", context);
      vi.advanceTimersByTime(10 * 60_000);
      expect(lost.signal.aborted).toBe(true);
      lost.end();
    } finally {
      vi.useRealTimers();
    }
  });
});
