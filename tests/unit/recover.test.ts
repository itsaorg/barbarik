// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawn } from "node:child_process";
import { once } from "node:events";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { describe, expect, it } from "vitest";
import { readJournal, updateJournal } from "../../src/runner/journal.js";
import { addressOf, beTheOnlyOne } from "../../src/runner/only-one.js";
import type { CliContext, Launch } from "../../src/types/index.js";
import { launch } from "../../src/util/launch.js";
import { endLeftover, startOf } from "../../src/util/programs.js";
import { answer, fakeBoard, readyCard } from "../fake-board.js";
import { tempTree } from "../helpers.js";

const work = ({ write }: { write: (file: string, text: string) => void }) => {
  write("a.txt", "a");
  return answer("done");
};

/**
 * Lets `brk run` stop for ever at one program, as after a cut of the power, and returns a home
 * folder with what was on the disk at that moment.
 */
async function crashAt(
  board: ReturnType<typeof fakeBoard>,
  isHere: (args: string[], calls: number) => boolean,
): Promise<{ home: string; end: () => Promise<unknown> }> {
  const home = tempTree();
  const controller = new AbortController();
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  const real = board.launch;
  const hangs: Launch = async (file, args, cwd, options) => {
    if (!isHere(args, board.agentCalls.length)) {
      return real(file, args, cwd, options);
    }
    cpSync(path.join(board.home, ".barbarik"), path.join(home, ".barbarik"), { recursive: true });
    resolve();
    await once(controller.signal, "abort");
    return { code: null, stdout: "", stderr: "", stopped: "signal" };
  };
  const before = board.state();
  const running = board.brk(["run", "--once"], {
    launch: hangs,
    whenStopped: () => controller.signal,
  });
  await promise;
  const held = board.state();
  expect(held.cards[0]?.status).not.toBe(before.cards[0]?.status);
  return {
    home,
    end: async () => {
      controller.abort();
      await running;
      // The crashed program would not have given the card back.
      board.change((state) => {
        state.cards = held.cards;
      });
    },
  };
}

describe("brk run after a crash", () => {
  it.each([
    ["while the folder gets ready", (args: string[]) => args.includes("setup"), 1],
    ["before the agent", (args: string[]) => args.includes("--print"), 1],
    ["before the pull request", (args: string[]) => args.includes("gf:feature:publish"), 1],
  ])("goes on %s", async (_name, isHere, agentRuns) => {
    const board = fakeBoard([readyCard(7)], work);
    const { home, end } = await crashAt(board, isHere);
    await end();
    const again: Partial<CliContext> = { home };
    const { data } = await board.brk(["run", "--once"], again);
    expect(data).toMatchObject({ cards: [{ outcome: "published" }] });
    expect(board.state().cards[0]?.status).toBe("in-review");
    expect(board.state().pulls).toHaveLength(1);
    expect(board.agentCalls).toHaveLength(agentRuns);
    expect(readJournal(home).unfinished).toEqual([]);
    expect(readJournal(home).runs.map(({ outcome }) => outcome)).toEqual(["stopped", "done"]);
  });

  it.each([true, false])(
    "finds a card that was claimed just before (worktree: %s)",
    async (made) => {
      const board = fakeBoard([readyCard(7)], work);
      const { card, ...entry } = {
        ...{ repo: "acme/app", branch: "", path: "", role: null, claim: null, start: "" },
        ...{ problems: [], isReady: false, answer: null, process: null },
        since: new Date().toISOString(),
        card: readyCard(7),
      };
      updateJournal(board.home, () => ({ unfinished: [{ ...entry, card }] }));
      board.change(({ cards: [first] }) => {
        if (first) {
          first.status = "in-progress";
        }
      });
      const folder = path.join(board.home, "worktrees", "feature", "7-card-7");
      if (made) {
        board.repo.git("worktree", "add", "-q", "-b", "feature/7-card-7", folder, "origin/develop");
      }
      // The old claim still counts, so nobody knows whose it is.
      expect((await board.brk(["run", "--once"])).data).toMatchObject({ cards: [] });
      board.change((state) => {
        state.leaseOver = true;
      });
      expect((await board.brk(["run", "--once"])).data).toMatchObject({
        cards: [{ outcome: "published" }],
      });
      expect(board.agentCalls[0]?.folder).toBe(folder);
    },
  );

  it("goes on in the same folder when a person sets a failed card to Ready again", async () => {
    let tries = 0;
    const board = fakeBoard([readyCard(7)], (call) => {
      tries += 1;
      return tries > 2 ? work(call) : answer("done");
    });
    await board.brk(["run", "--once"]);
    board.change(({ cards: [first] }) => {
      if (first) {
        first.status = "ready";
      }
    });
    const { data } = await board.brk(["run", "--once"]);
    expect(data).toMatchObject({ cards: [{ outcome: "published" }] });
    expect(new Set(board.agentCalls.map(({ folder }) => folder)).size).toBe(1);
  });
});

describe("brk run without a network", () => {
  it("keeps the work of the agent, and publishes it later", async () => {
    const board = fakeBoard([readyCard(7)], (call) => {
      board.change((state) => {
        offline(state, all);
      });
      return work(call);
    });
    const offline = (state: { fail?: Record<string, string> }, names: string[]) => {
      state.fail = Object.fromEntries(
        names.map((name) => [name, "error connecting to api.github.com"]),
      );
    };
    const all = ["gf:feature:publish", "gh:issue:move", "gh:issue:list", "gh:issue:renew"];
    const first = await board.brk(["run", "--once"]);
    expect(first.data).toMatchObject({ cards: [{ outcome: "paused" }] });
    expect(readJournal(board.home).unfinished).toMatchObject([
      { claim: "claim-1", answer: { outcome: "done" } },
    ]);
    board.change((state) => {
      offline(state, []);
    });
    expect((await board.brk(["run", "--once"])).data).toMatchObject({
      cards: [{ outcome: "published" }],
    });
    expect(board.agentCalls).toHaveLength(1);
  });
});

describe("one brk run on a device", () => {
  it("refuses a second one, and starts again after the first", async () => {
    const board = fakeBoard([]);
    const giveBack = await beTheOnlyOne(board.home);
    const second = await board.brk(["run", "--once"]);
    expect(second.code).toBe(2);
    expect(second.err + JSON.stringify(second.data)).toContain("Another brk run");
    expect((await board.brk(["run", "--dry-run"])).code).toBe(0);
    await giveBack();
    expect((await board.brk(["run", "--once"])).code).toBe(0);
  });

  it("does not wait for one that crashed", async () => {
    const home = tempTree();
    const address = addressOf(home);
    if (process.platform !== "win32") {
      mkdirSync(path.dirname(address), { recursive: true });
    }
    const script =
      'require("node:net").createServer((socket) => socket.destroy()).listen(process.argv[1], () => console.log("held"))';
    const child = spawn(process.execPath, ["-e", script, address], {
      stdio: ["ignore", "pipe", "inherit"],
    });
    await once(child.stdout, "data");
    await expect(beTheOnlyOne(home)).rejects.toThrow("Another brk run");
    child.kill("SIGKILL");
    await once(child, "exit");
    await (
      await beTheOnlyOne(home)
    )();
  });

  it("ends an agent that is left over, but no other program with the same number", async () => {
    let pid = 0;
    const running = launch(process.execPath, ["-e", "setInterval(() => {}, 1000)"], tempTree(), {
      onStart: (id) => {
        pid = id;
      },
      timeoutMs: 30_000,
    });
    const startedAt = new Date().toISOString();
    expect(startOf(pid)).not.toBeNull();
    expect(endLeftover(pid, new Date(Date.now() - 600_000).toISOString())).toBe(false);
    expect(endLeftover(pid, startedAt)).toBe(true);
    expect(await running).toMatchObject({ stopped: null });
    expect(startOf(pid)).toBeNull();
  });
});

it("forgets a folder that is gone", async () => {
  const board = fakeBoard([readyCard(7)], () => answer("blocked", "Which?", "?"));
  await board.brk(["run", "--once"]);
  const [entry] = readJournal(board.home).unfinished;
  expect(existsSync(entry?.path ?? "")).toBe(true);
  updateJournal(board.home, ({ unfinished }) => ({
    unfinished: unfinished.map((item) => ({ ...item, path: path.join(board.home, "gone") })),
  }));
  await board.brk(["run", "--once"]);
  expect(readJournal(board.home).unfinished).toEqual([]);
});
