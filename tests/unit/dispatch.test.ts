// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Exec } from "../../src/types/index.js";
import { exec } from "../../src/util/exec.js";
import { brk, localRepo, task } from "../cards.js";

describe("brk dispatch", () => {
  it("claims the first card that fits and opens its worktree", async () => {
    const root = localRepo();
    const args = ["dispatch", "--agent", "claude", "--role", "shilpi"];
    const dry = await brk(root, [...args, "--dry-run"]);
    expect(dry.data).toMatchObject({ branch: "bugfix/2-fix-login", dryRun: true });
    expect(task(root, 2)?.status).toBeUndefined();
    expect(readdirSync(path.dirname(root))).toEqual(["app"]);
    const { code, data } = await brk(root, args);
    expect(code).toBe(0);
    expect(existsSync(path.join(data.path as string, ".claude/skills/hello/SKILL.md"))).toBe(true);
    expect(task(root, 2)).toMatchObject({ status: "in-progress", agent: "claude" });
    expect((await brk(root, args)).code).toBe(2);
  });

  it("releases the claim when the worktree fails to open", async () => {
    const root = localRepo();
    const failing = (alsoRelease: boolean): Exec => {
      return (file, args, cwd, options) => {
        const start = args[1] === "gf:feature:start" && !args.includes("--dry-run");
        const release = args[1] === "gh:issue:move" && alsoRelease;
        return start || release
          ? { code: 1, stdout: "", stderr: "disk full" }
          : exec(file, args, cwd, options);
      };
    };
    const args = ["dispatch", "4", "--agent", "claude"];
    const released = await brk(root, args, { exec: failing(false) });
    expect(released.code).toBe(1);
    expect(released.err).toMatch(/disk full\nThe claim is released again/);
    expect(task(root, 4)).toMatchObject({ status: "ready", agent: null });
    const stuck = await brk(root, args, { exec: failing(true) });
    expect(stuck.err).toContain("Release it with: vk gh:issue:move 4 --status ready");
  });

  it("does not claim a card that already has a branch, and takes the next one", async () => {
    const root = localRepo();
    exec("git", ["branch", "feature/4-plan-it"], root);
    expect((await brk(root, ["dispatch", "4", "--agent", "claude"])).code).toBe(2);
    expect(task(root, 4)?.status).toBeUndefined();
    const { data } = await brk(root, ["dispatch", "--agent", "claude"]);
    expect(data).toMatchObject({ branch: "bugfix/2-fix-login" });
    expect(data.warnings).toEqual([expect.stringContaining("Skipped #4")]);
  });
});
