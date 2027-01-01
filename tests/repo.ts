// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect } from "vitest";
import { exec } from "../src/util/exec.js";
import type { Exec } from "../src/types/index.js";
import { tempTree } from "./helpers.js";

/** A real Git repo with these files committed on develop. Ignored files are added too. */
export function gitRepo(files: Record<string, unknown>) {
  const root = tempTree(files);
  const git = (...args: string[]) => {
    const user = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
    const result = exec("git", [...user, "-c", "commit.gpgsign=false", ...args], root);
    expect(result.code, result.stderr).toBe(0);
    return result.stdout;
  };
  git("init", "-q", "-b", "develop");
  // Real repos ignore this folder. Without it, the fake vk would count as a new file.
  mkdirSync(path.join(root, ".git", "info"), { recursive: true });
  writeFileSync(path.join(root, ".git", "info", "exclude"), "node_modules/\n");
  git("add", "--all", "--force", "--", ".", ":!node_modules");
  git("commit", "-qm", "first");
  const write = (file: string, text: string) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  return { root, git, write };
}

/** A GitHub that is really a folder on this machine. It has these repos of `acme`. */
export function fakeGithub(repos: Record<string, ReturnType<typeof gitRepo>>) {
  const folder = tempTree();
  const push = (name: string) => {
    const target = path.join(folder, `${name}.git`);
    repos[name]?.git("push", "-q", target, "develop");
  };
  for (const [name, repo] of Object.entries(repos)) {
    repo.git("clone", "-q", "--bare", repo.root, path.join(folder, `${name}.git`));
  }
  const rewrite = `url.${folder.replaceAll("\\", "/")}/.insteadOf=https://github.com/acme/`;
  // vk starts Git itself, so for that the same setting goes along in the environment.
  const env = {
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: rewrite.split("=")[0] ?? "",
    GIT_CONFIG_VALUE_0: "https://github.com/acme/",
  };
  const run: Exec = (file, args, cwd, options) =>
    file === "git"
      ? exec(file, ["-c", rewrite, ...args], cwd, options)
      : exec(file, args, cwd, { ...options, env: { ...options?.env, ...env } });
  return { exec: run, push };
}
