// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { answer, fakeBoard } from "../fake-board.js";

describe("a pull request that waits for a review", () => {
  it("gets a draft on this device, and nothing on GitHub", async () => {
    const board = fakeBoard([], ({ folder }) => {
      expect(readFileSync(path.join(folder, ".barbarik/tmp/review.diff"), "utf8")).toContain(
        "evil",
      );
      expect(readFileSync(path.join(folder, "README.md"), "utf8")).toContain("hello");
      return answer("done", "Needs changes", "`b.txt:1` is evil.");
    });
    const pull = {
      ...{ number: 5, title: "From bo", url: "https://github.com/acme/app/pull/5" },
      ...{ branch: "x", base: "develop", commit: "abcdef123", draft: false },
      ...{ checks: "green", conflict: false },
    };
    board.change((state) => {
      state.reviews = [pull];
    });
    const first = await board.brk(["run", "--once"]);
    expect(first.data).toMatchObject({ cards: [{ name: "acme/app#5", outcome: "published" }] });
    const file = path.join(board.home, ".barbarik", "reviews", "acme-app-5.md");
    expect(readFileSync(file, "utf8")).toMatch(/^# Needs changes[^]*is evil/);
    expect(board.vkCalls().join("\n")).not.toMatch(/gh:pr:review|gh:comment/);
    expect(board.repo.git("worktree", "list").trim().split("\n")).toHaveLength(1);
    expect(readdirSync(tmpdir()).filter((name) => name.startsWith("brk-review-"))).toEqual([]);
    expect((await board.brk(["run", "--once"])).data).toMatchObject({ cards: [] });
    expect((await board.brk(["service", "status"])).data).toMatchObject({ reviews: [{ file }] });
    board.change((state) => {
      state.reviews = [];
    });
    await board.brk(["run", "--once"]);
    expect(existsSync(file)).toBe(false);
  });
});
