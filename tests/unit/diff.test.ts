// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { exec } from "../../src/util/exec.js";
import { fakeContext, fakeVk, tempTree } from "../helpers.js";

const INFO = { ok: true, config: { value: { gitFlow: { branches: { develop: "develop" } } } } };

it("writes the change of a branch for parikshak", async () => {
  const cwd = tempTree({
    ".gitignore": "node_modules/\n",
    "a.txt": "one\n",
    ...fakeVk(`console.log(${JSON.stringify(JSON.stringify(INFO))})`),
  });
  const git = (...args: string[]) => {
    const user = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
    const result = exec("git", [...user, "-c", "commit.gpgsign=false", ...args], cwd);
    expect(result.code, result.stderr).toBe(0);
    return result.stdout;
  };
  const brk = async (...args: string[]) => {
    const context = fakeContext({ cwd, exec });
    return { code: await runCli([...args, "--json"], context), out: context.out() };
  };
  git("init", "-q", "-b", "develop");
  git("add", "--all");
  git("commit", "-qm", "first");
  git("switch", "-qc", "feature/1-x");
  writeFileSync(path.join(cwd, "a.txt"), "two\n");
  git("commit", "-qam", "second");
  writeFileSync(path.join(cwd, "a.txt"), "three\n");
  writeFileSync(path.join(cwd, "ü.txt"), "new\n");

  const file = path.join(cwd, ".barbarik/tmp/review.diff");
  await brk("diff", "--dry-run");
  expect(existsSync(file)).toBe(false);
  expect(JSON.parse((await brk("diff")).out)).toMatchObject({
    base: "develop",
    files: ["a.txt"],
    untracked: ["ü.txt"],
  });
  const text = readFileSync(file, "utf8");
  expect(text).toMatch(/^Changes since develop\.\nUntracked: ü\.txt\n/);
  expect(text).toContain("-one\n+three\n");
  expect(git("status", "--porcelain", "-uall")).not.toContain(".barbarik");

  const wrong = await brk("diff", "--base", "nope");
  expect(wrong.code).toBe(1);
  expect(wrong.out).toContain("There is no nope here");
});
