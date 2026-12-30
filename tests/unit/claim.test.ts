// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import type { Exec } from "../../src/types/index.js";
import { exec } from "../../src/util/exec.js";
import { brk, localRepo, task, withVk } from "../cards.js";

describe("brk claim", () => {
  it("lets exactly one of two agents win", async () => {
    const root = localRepo();
    let rival: { code: number } | undefined;
    const context = withVk(root);
    // The rival claims the card after this agent has seen that it is ready.
    const between: Exec = (file, args, cwd, options) => {
      if (args[1] === "gh:issue:claim" && !rival) {
        const { code } = exec(file, [...args.slice(0, 4), "agy", "--yes"], cwd);
        rival = { code: code ?? -1 };
      }
      return exec(file, args, cwd, options);
    };
    context.exec = between;
    expect(await runCli(["claim", "2", "--agent", "claude", "--json"], context)).toBe(2);
    expect(rival).toEqual({ code: 0 });
    expect(task(root, 2)).toMatchObject({ status: "in-progress", agent: "agy" });
  });

  it("takes the role of the card, and changes nothing in a dry run", async () => {
    const root = localRepo();
    const dry = await brk(root, ["claim", "#4", "--agent", "claude", "--dry-run"]);
    expect(dry).toMatchObject({ code: 0, data: { role: "sutradhar", dryRun: true } });
    expect(task(root, 4)?.status).toBeUndefined();
    expect((await brk(root, ["claim", "4", "--agent", "claude"])).code).toBe(0);
    expect(task(root, 4)).toMatchObject({ agent: "claude", role: "sutradhar" });
    expect((await brk(root, ["claim", "x", "--agent", "claude"])).code).toBe(1);
  });
});
