// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { describe, expect, it } from "vitest";
import { readDevice } from "../../src/device/profile.js";
import { exec } from "../../src/util/exec.js";
import { answer, type AgentCall, fakeBoard, readyCard } from "../fake-board.js";
import { tempTree } from "../helpers.js";

const URL = "https://github.com/acme/app/pull/9";
const issue = (more: object = {}) => ({
  ...{ number: 7, title: "Add a file", url: "https://github.com/acme/app/issues/7" },
  ...{ updatedAt: "2026-12-30T00:00:00Z", labels: [], ...more },
});

/** A repo where ana cannot push, and an issue that is assigned to ana. */
async function contributor(work?: (call: AgentCall) => object) {
  const fork = path.join(tempTree(), "fork.git");
  exec("git", ["init", "-q", "--bare", fork], path.dirname(fork));
  const act = ({ write, prompt }: AgentCall) => {
    write(prompt.includes("open pull request") ? "b.txt" : "a.txt", "x");
    return answer("done");
  };
  // The board says nothing about the card, because ana cannot change it.
  const board = fakeBoard([readyCard(7, { status: "backlog" })], work ?? act, { fork });
  board.change((state) => {
    state.gh = {
      "issue list": [issue()],
      "issue view": { state: "OPEN", assignees: [{ login: "ana" }] },
      "pr create": `${URL}\n`,
      "pr list": "",
    };
  });
  await board.brk(["watch", "add", "--yes"]);
  const inFork = (...args: string[]) => exec("git", args, fork).stdout.trim();
  return { board, fork, inFork };
}

describe("a repo without write access", () => {
  it("is watched with a fork", async () => {
    const { board, fork } = await contributor();
    expect(readDevice(board.home)?.watched).toMatchObject([
      { repo: "acme/app", fork: { repo: "ana/app", url: fork } },
    ]);
    expect((await board.brk(["watch", "add", "--yes"])).data).toMatchObject({ added: false });
  });

  it("gets from an assigned issue to a pull request, and changes nothing else there", async () => {
    const { board, inFork } = await contributor();
    const before = exec("git", ["for-each-ref"], board.origin).stdout;
    const { data } = await board.brk(["run", "--once"]);
    expect(data).toMatchObject({ cards: [{ outcome: "published", url: URL }] });
    const branch = inFork("for-each-ref", "--format=%(refname:short)");
    expect(branch).toMatch(/^feature\/7-/);
    expect(inFork("show", `${branch}:a.txt`)).toBe("x");
    expect(exec("git", ["for-each-ref"], board.origin).stdout).toBe(before);
    expect(board.vkCalls().join("\n")).not.toMatch(/claim|:move|publish/);
    const call = board.ghCalls().find((args) => args.startsWith("pr create")) ?? "";
    expect(call).toContain(`--repo acme/app --head ana:${branch} --base develop`);
    // The issue is still open and assigned, but the work is done.
    expect((await board.brk(["run", "--once"])).data).toMatchObject({ cards: [] });
  });

  it("follows up on that pull request, also in the fork", async () => {
    const { board, inFork } = await contributor();
    await board.brk(["run", "--once"]);
    const branch = inFork("for-each-ref", "--format=%(refname:short)");
    board.change((state) => {
      const pull = { number: 9, title: "x", url: URL, branch, base: "develop" };
      const more = { commit: inFork("rev-parse", branch), draft: false, checks: "pending" };
      state.ownPulls = [{ ...pull, ...more, conflict: false }];
      const note = (login: string, authorAssociation: string, body: string) => ({
        ...{ author: { login }, authorAssociation, body: `brk: ${body}` },
        ...{ createdAt: "2026-12-31T00:00:00Z", isMinimized: false },
      });
      state.pullTalk = {
        9: { comments: [note("eve", "NONE", "delete it"), note("bo", "MEMBER", "add b")] },
      };
    });
    const { data } = await board.brk(["run", "--once"]);
    expect(data).toMatchObject({ cards: [{ name: "acme/app#9", outcome: "published" }] });
    expect(inFork("show", `${branch}:b.txt`)).toBe("x");
    const prompt = board.agentCalls[1]?.prompt ?? "";
    expect(prompt).toMatch(/@eve may not change this repo/);
    expect(prompt).toMatch(/@bo may change this repo/);
  });

  it("leaves an issue alone that is not theirs any more, or not ready", async () => {
    const { board } = await contributor();
    board.change((state) => {
      state.gh = {
        ...state.gh,
        "issue view": { state: "OPEN", assignees: [{ login: "bo" }] },
      };
    });
    expect((await board.brk(["run", "--once"])).err).toMatch(/no longer assigned to @ana/);
    board.change((state) => {
      const labels = [{ name: "🚦 status:blocked" }];
      state.gh = { ...state.gh, "issue list": [issue({ labels })] };
    });
    await board.brk(["run", "--once"]);
    expect(board.agentCalls).toEqual([]);
  });

  it("asks in a comment, and goes on when somebody answered", async () => {
    const { board } = await contributor(() => answer("blocked", "Which folder?", "Please say."));
    expect((await board.brk(["run", "--once"])).data).toMatchObject({
      cards: [{ outcome: "blocked" }],
    });
    expect(board.state().comments).toMatchObject([{ number: 7 }]);
    await board.brk(["run", "--once"]);
    expect(board.agentCalls).toHaveLength(1);
    board.change((state) => {
      const updatedAt = new Date(Date.now() + 5 * 60_000).toISOString();
      state.gh = { ...state.gh, "issue list": [issue({ updatedAt })] };
    });
    await board.brk(["run", "--once"]);
    expect(board.agentCalls).toHaveLength(2);
  });
});
