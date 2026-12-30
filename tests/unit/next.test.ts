// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import type { Card, Exec } from "../../src/types/index.js";
import { brk, card, localRepo } from "../cards.js";
import { tempTree } from "../helpers.js";

describe("brk next", () => {
  it("returns only ready cards that fit, in a repo without GitHub", async () => {
    const root = localRepo();
    const numbers = async (...args: string[]) =>
      ((await brk(root, ["next", ...args])).data.cards as Card[]).map(({ number }) => number);
    expect(await numbers()).toEqual([3, 4, 2]);
    expect(await numbers("--agent", "claude")).toEqual([4, 2]);
    expect(await numbers("--agent", "claude", "--role", "shilpi")).toEqual([2]);
  });

  /** A vk whose board answers with these lists, one after the other. */
  function board(answers: (Card[] | null | "fails")[]): { exec: Exec; asked: string[][] } {
    const asked: string[][] = [];
    const reply = (data: object, code = 0) => ({ code, stdout: JSON.stringify(data), stderr: "" });
    return {
      asked,
      exec: (_file, args) => {
        if (args[1] === "info") {
          return reply({ ok: true, owner: "acme", repo: "app" });
        }
        asked.push(args.slice(2));
        const cards = answers[Math.min(asked.length, answers.length) - 1];
        if (cards === "fails") {
          return reply({ ok: false, error: { message: "offline" } }, 1);
        }
        const etag = `e${String(asked.length)}`;
        return reply({ ok: true, changed: !!cards, etag, ...(cards ? { cards } : {}) });
      },
    };
  }

  it("shows this repo, or every repo with --all", async () => {
    const other = { ...card, number: 8, repo: "acme/other" };
    const count = async (...args: string[]) => {
      const { data } = await brk(tempTree(), ["next", ...args], board([[card, other]]));
      return (data.cards as Card[]).length;
    };
    expect(await count()).toBe(1);
    expect(await count("--all")).toBe(2);
  });

  it("asks every 60 seconds, slows to 5 minutes, and speeds up after a change", async () => {
    const waits: number[] = [];
    const sleep = (seconds: number) => {
      waits.push(seconds);
      return Promise.resolve();
    };
    const vk = board([[], null, "fails", null, null, null, null, null, [], null, [card]]);
    const { code, data } = await brk(tempTree(), ["next", "--watch"], { exec: vk.exec, sleep });
    expect(code).toBe(0);
    expect(data.cards).toHaveLength(1);
    expect(waits).toEqual([60, 90, 90, 135, 202.5, 300, 300, 300, 60, 90]);
    expect(vk.asked[1]).toContain("e1");
  });

  it("stops after the timeout, and when the board keeps failing", async () => {
    const late = await brk(tempTree(), ["next", "--watch", "--timeout", "3"], board([[], null]));
    expect(late).toMatchObject({ code: 0, data: { cards: [] } });
    const offline = await brk(tempTree(), ["next", "--watch"], board([[], "fails"]));
    expect(offline.code).toBe(1);
    expect((await brk(tempTree(), ["next", "--timeout", "soon"], board([[]]))).code).toBe(1);
  });
});
