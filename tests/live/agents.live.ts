// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { exec } from "../../src/util/exec.js";
import { fakeBoard, readyCard } from "../fake-board.js";

// These use the plan of the person who runs them, so `npm run agents:try` is the only way in.
describe.concurrent.each(["claude", "antigravity"])("%s", (agent) => {
  it("takes a card to a pull request alone", { timeout: 600_000 }, async () => {
    const body =
      "Add `sum.mjs`, which exports a function `sum(a, b)`. There is no check in this repo, and vk cannot commit here, so commit with git.";
    const board = fakeBoard(
      [readyCard(7, { title: "✨ FR: Add a sum function", body })],
      undefined,
      {
        real: true,
        device: { agents: { [agent]: {} } },
      },
    );
    const { data, err } = await board.brk(["run", "--once"]);
    console.log(agent, err, JSON.stringify(data), board.state().pulls);
    expect(data).toMatchObject({ cards: [{ outcome: "published" }] });
    const [pull] = board.state().pulls ?? [];
    const made = exec("git", ["show", `${pull?.branch ?? ""}:sum.mjs`], board.origin);
    expect(made.stdout).toContain("sum");
  });
});
