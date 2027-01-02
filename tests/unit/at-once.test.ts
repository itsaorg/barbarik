// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { describe, expect, it } from "vitest";
import { readJournal } from "../../src/runner/journal.js";
import { answer, fakeBoard, readyCard, type AgentCall } from "../fake-board.js";
import { tempTree } from "../helpers.js";
import { gitRepo } from "../repo.js";

/** Another repo with an origin, on the same board. */
function secondRepo(): string {
  const repo = gitRepo({ "README.md": "web\n" });
  const origin = path.join(tempTree(), "web.git");
  repo.git("clone", "-q", "--bare", repo.root, origin);
  repo.git("remote", "add", "origin", origin);
  repo.git("fetch", "-q", "origin");
  return repo.root;
}

/** Lets `brk run` go on until this many agents have ended, and counts how many worked at once. */
async function runUntil(count: number, repos: string[], stopEarly = false) {
  const controller = new AbortController();
  let working = 0;
  let most = 0;
  let ended = 0;
  let both = (): void => undefined;
  const met = new Promise<void>((resolve) => {
    both = resolve;
  });
  const status: string[] = [];
  const work = async ({ program, write, signal }: AgentCall) => {
    working += 1;
    most = Math.max(most, working);
    if (working === count) {
      status.push(readJournal(board.home).now?.text ?? "");
      if (stopEarly) {
        controller.abort();
      }
      both();
    } else if (new Set(repos).size > 1) {
      // It would wait forever when the other one only starts afterwards.
      await met;
    }
    write(`${program}-${String(working)}.txt`, "x");
    working -= 1;
    ended += 1;
    if (signal?.aborted) {
      return { code: null, stdout: "", stderr: "", stopped: "aborted" };
    }
    const { structured_output } = answer("done");
    return program.includes("agy")
      ? { status: "SUCCESS", structured_output, response: JSON.stringify(structured_output) }
      : answer("done");
  };
  const other = secondRepo();
  const board = fakeBoard(
    repos.map((repo, at) => readyCard(7 + at, { repo })),
    work,
    {
      device: {
        agents: { claude: {}, antigravity: {} },
        limits: { atOnce: 2 },
      },
    },
  );
  const { root } = board.repo;
  board.watch([
    { repo: "acme/app", folder: root, account: "ana" },
    { repo: "acme/web", folder: other, account: "ana" },
  ]);
  const { data, err } = await board.brk(["run"], {
    whenStopped: () => controller.signal,
    sleep: (_seconds, signal) =>
      new Promise((resolve) => {
        // After the agents, their work is still published.
        if (ended >= count && readJournal(board.home).now?.text === "Waits for work") {
          controller.abort();
        }
        if (signal?.aborted) {
          resolve(undefined);
        }
        // It looks again after a while, as the real one does.
        const timer = setTimeout(resolve, 500);
        signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          resolve(undefined);
        });
      }),
  });
  return { board, data, err, most, status };
}

describe("brk run with at-once 2", () => {
  it("lets two agents work at the same time, each in its own repo", async () => {
    const { board, data, err, most, status } = await runUntil(2, ["acme/app", "acme/web"]);
    expect(most, err).toBe(2);
    expect(data.cards).toMatchObject([{ outcome: "published" }, { outcome: "published" }]);
    // The second one goes to the agent that is free.
    expect(board.agentCalls.map(({ program }) => path.basename(program)).sort()).toEqual([
      expect.stringContaining("agy"),
      expect.stringContaining("claude"),
    ]);
    expect(status[0]).toMatch(/acme\/app#7 [^]*\n.*acme\/web#8 /);
    expect(readJournal(board.home).now).toBeNull();
  });

  it("does the cards of one repo one after the other", async () => {
    const { data, err, most } = await runUntil(2, ["acme/app", "acme/app"]);
    expect(most, err).toBe(1);
    expect(data.cards).toMatchObject([{ outcome: "published" }, { outcome: "published" }]);
  });

  it("waits for both agents when somebody stops it", async () => {
    const { board, data } = await runUntil(2, ["acme/app", "acme/web"], true);
    expect(data.cards).toMatchObject([{ outcome: "stopped" }, { outcome: "stopped" }]);
    expect(readJournal(board.home).runs.map(({ outcome }) => outcome)).toEqual([
      "stopped",
      "stopped",
    ]);
  });
});
