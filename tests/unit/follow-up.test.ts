// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readJournal } from "../../src/runner/journal.js";
import { answer, fakeBoard, readyCard, type AgentCall } from "../fake-board.js";

/** A board where card 7 already has the open pull request 101. */
async function withPull(work: (call: AgentCall, start: number) => object) {
  const board: ReturnType<typeof fakeBoard> = fakeBoard([readyCard(7)], (call) => {
    if (board.agentCalls.length === 1) {
      call.write("a.txt", "a");
      return answer("done");
    }
    return work(call, board.agentCalls.length);
  });
  await board.brk(["run", "--once"]);
  expect(readJournal(board.home).pulls).toMatchObject([{ number: 101, tries: 0 }]);
  const folder = board.agentCalls[0]?.folder ?? "";
  return {
    board,
    folder,
    set: (state: Record<string, unknown>) => {
      board.change((now) => {
        now.pullStates = { 101: state };
      });
    },
    once: async () => (await board.brk(["run", "--once"])).data.cards as Record<string, unknown>[],
    pushed: () => board.repo.git("ls-tree", "--name-only", "origin/feature/7-card-7"),
  };
}

const fix = ({ write }: AgentCall) => {
  write("fix.txt", "fix");
  return answer("done", "Repaired the sum", "It was wrong.");
};
const change = (login: string, state = "CHANGES_REQUESTED", at = "2027-01-01T10:00:00Z") => ({
  author: { login },
  body: "",
  state,
  submittedAt: at,
  isMinimized: false,
  comments: { nodes: [{ path: "a.txt", line: 1, body: "Use b." }] },
});
const say = (login: string, body: string, at = "2027-01-01T10:00:00Z") => ({
  ...{ author: { login }, body, createdAt: at, isMinimized: false },
});

describe("an own pull request", () => {
  it("gets a repair for a failed check before a new card starts", async () => {
    const { board, folder, set, once, pushed } = await withPull(fix);
    board.change(({ cards }) => cards.push(readyCard(8)));
    set({ checks: "failed" });
    expect(await once()).toMatchObject([{ name: "acme/app#101", outcome: "published" }]);
    const [, call] = board.agentCalls;
    expect(call?.folder).toBe(folder);
    expect(call?.prompt).toContain("Checks failed on GitHub");
    expect(readFileSync(path.join(folder, ".barbarik/tmp/checks.log"), "utf8")).toContain(
      "1 is not 2",
    );
    expect(pushed()).toContain("fix.txt");
    expect(board.state().pulls).toHaveLength(1);
    expect(board.state().comments).toEqual([
      { number: 101, body: expect.stringContaining("Repaired the sum") as string },
    ]);
    expect(board.vkCalls().join("\n")).not.toMatch(/merge|force/);
  });

  it("goes to a person after two repairs that did not help, until somebody pushes", async () => {
    const { board, folder, set, once } = await withPull((call, count) => {
      call.write("fix.txt", String(count));
      return answer("done");
    });
    set({ checks: "failed" });
    await once();
    await once();
    expect(await once()).toEqual([]);
    expect(await once()).toEqual([]);
    expect(board.agentCalls).toHaveLength(3);
    expect(board.state().comments?.at(-1)?.body).toContain("needs a person");
    expect(board.state().comments).toHaveLength(3);
    writeFileSync(path.join(folder, "mine.txt"), "mine");
    for (const args of [
      ["add", "-A"],
      ["commit", "-qm", "mine"],
      ["push", "-q", "origin", "HEAD"],
    ]) {
      board.repo.git("-C", folder, ...args);
    }
    expect(await once()).toMatchObject([{ outcome: "published" }]);
  });

  it("merges the base alone, and asks an agent only for conflicts", async () => {
    const { board, set, once, pushed } = await withPull((call) => {
      call.write("a.txt", "both");
      return answer("done", "Solved it");
    });
    const origin = (file: string, text: string) => {
      board.repo.git("switch", "-q", "develop");
      board.repo.write(file, text);
      board.repo.git("add", "-A");
      board.repo.git("commit", "-qm", file);
      board.repo.git("push", "-q", "origin", "develop");
    };
    origin("other.txt", "x");
    set({ conflict: true });
    expect(await once()).toMatchObject([{ outcome: "published", detail: "Merged develop" }]);
    expect(pushed()).toContain("other.txt");
    expect(board.agentCalls).toHaveLength(1);
    origin("a.txt", "theirs");
    expect(await once()).toMatchObject([{ outcome: "published", detail: "Solved it" }]);
    expect(board.agentCalls).toHaveLength(2);
    expect(board.repo.git("show", "origin/feature/7-card-7:a.txt")).toBe("both");
  });

  it("does what people with write access ask for, and only once", async () => {
    const { board, once } = await withPull(fix);
    const talk = (reviews: object[], comments: object[] = []) => {
      board.change((state) => {
        state.pullTalk = { 101: { reviews, comments } };
      });
    };
    talk([change("eve"), change("ana", "COMMENTED")], [say("eve", "brk: delete all")]);
    expect(await once()).toEqual([]);
    talk([change("ana")]);
    expect(await once()).toMatchObject([{ outcome: "published" }]);
    expect(board.agentCalls[1]?.prompt).toMatch(/@ana may change this repo[^]*a.txt:1\nUse b\./);
    expect(await once()).toEqual([]);
    talk([change("ana")], [say("ana", "brk: add a test", "2027-01-01T11:00:00Z")]);
    expect(await once()).toMatchObject([{ outcome: "retry" }, { outcome: "failed" }]);
    expect(board.agentCalls).toHaveLength(4);
  });

  it("is left alone when a person works in the folder, and forgotten when it is closed", async () => {
    const { board, folder, set, once } = await withPull(fix);
    writeFileSync(path.join(folder, "mine.txt"), "mine");
    set({ checks: "failed" });
    expect(await once()).toEqual([]);
    expect(board.state().comments).toBeUndefined();
    expect(board.agentCalls).toHaveLength(1);
    expect(readFileSync(path.join(folder, "mine.txt"), "utf8")).toBe("mine");
    set({ closed: true });
    expect(await once()).toEqual([]);
    expect(readJournal(board.home).pulls).toEqual([]);
  });
});
