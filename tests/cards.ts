// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import path from "node:path";
import { expect } from "vitest";
import { runCli } from "../src/cli/program.js";
import type { Card, CliContext } from "../src/types/index.js";
import { exec } from "../src/util/exec.js";
import { fakeContext, tempTree } from "./helpers.js";

/** A ready card on GitHub that everybody can take. */
export const card: Card = {
  repo: "acme/app",
  number: 7,
  title: "✨ FR: Add login",
  url: null,
  status: "ready",
  priority: null,
  role: null,
  agent: null,
  labels: [],
};
const TASKS = [
  { id: 1, title: "Not yet", status: "backlog" },
  { id: 2, title: "🐞 BUG: Fix login", labels: ["type:bug"], priority: "low" },
  { id: 3, title: "For agy", agent: "agy", priority: "high" },
  { id: 4, title: "Plan it", role: "sutradhar", priority: "medium" },
];

/** Uses the real vk of this repo as the global one, wherever the test repo is. */
export const withVk = (cwd: string, overrides: Partial<CliContext> = {}) =>
  fakeContext({ cwd, exec, platform: "win32", env: { Path: process.cwd() }, ...overrides });

/** Runs brk with `--json` and the real vk. */
export async function brk(cwd: string, args: string[], overrides: Partial<CliContext> = {}) {
  const context = withVk(cwd, overrides);
  const code = await runCli([...args, "--json"], context);
  return { code, data: JSON.parse(context.out()) as Record<string, unknown>, err: context.err() };
}

/** A repo without GitHub, with a develop branch and a few tasks. Its worktrees go next to it. */
export function localRepo(): string {
  const skill = "---\nname: hello\ndescription: Says hello.\n---\n";
  const root = path.join(
    tempTree({
      "app/.agents/tasks.json": { tasks: TASKS },
      "app/.agents/skills/hello/SKILL.md": skill,
      "app/.claude/skills/.gitignore": "# Made by Barbarik\n/hello\n",
    }),
    "app",
  );
  const git = (...args: string[]) => {
    const user = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
    const result = exec("git", [...user, "-c", "commit.gpgsign=false", ...args], root);
    expect(result.code, result.stderr).toBe(0);
  };
  git("init", "-q", "-b", "develop");
  git("add", "--all");
  git("commit", "-qm", "first");
  return root;
}

/** Reads one task of a repo without GitHub. */
export const task = (root: string, id: number) =>
  (
    JSON.parse(readFileSync(path.join(root, ".agents/tasks.json"), "utf8")) as {
      tasks: { id: number; status?: string; agent?: string }[];
    }
  ).tasks.find((item) => item.id === id);
