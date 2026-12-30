// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { BRK_FOLDER } from "../config/files.js";
import type { CliContext, CommandResult, GlobalOptions } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";
import { callVk } from "../vk/call.js";

const branchSchema = z.object({
  config: z.object({
    value: z.object({ gitFlow: z.object({ branches: z.object({ develop: z.string() }) }) }),
  }),
});

/**
 * `brk diff`: puts the change of this branch into a file for parikshak, which has no shell.
 * It holds everything since the branch left its base, also what is not committed yet.
 */
export function diff(
  context: CliContext,
  options: GlobalOptions & { base?: string },
): CommandResult {
  const root = findRepoRoot(context.cwd);
  const git = (...args: string[]) =>
    context.exec("git", ["-c", "core.quotepath=off", ...args], root);
  const must = (...args: string[]): string => {
    const { code, stdout, stderr } = git(...args);
    if (code !== 0) {
      throw new CliError(`git ${args[0] ?? ""} failed: ${stderr.trim()}`);
    }
    return stdout;
  };

  let names = options.base === undefined ? [] : [options.base];
  if (names.length === 0) {
    const { develop } = callVk(root, ["info"], branchSchema, context).data.config.value.gitFlow
      .branches;
    names = [`origin/${develop}`, develop];
  }
  const base = names.find(
    (name) =>
      git("rev-parse", "--verify", "--quiet", "--end-of-options", `${name}^{commit}`).code === 0,
  );
  if (base === undefined) {
    throw new CliError(`There is no ${names.join(" or ")} here. Name another one with --base.`);
  }
  const start = must("merge-base", base, "HEAD").trim();
  const changes = must("diff", "--no-ext-diff", "--no-color", start);
  const files = must("diff", "--name-only", start).split("\n").filter(Boolean);
  const untracked = must("ls-files", "--others", "--exclude-standard").split("\n").filter(Boolean);
  const file = `${BRK_FOLDER}/tmp/review.diff`;
  const data = { base, file, files, untracked, dryRun: options.dryRun };
  const count = `${String(files.length)} changed and ${String(untracked.length)} untracked files since ${base}`;
  if (options.dryRun) {
    return { data, text: [`Would write ${file} with ${count}.`] };
  }
  const folder = path.join(root, BRK_FOLDER, "tmp");
  mkdirSync(folder, { recursive: true });
  // Ignores itself too, so nothing in this folder ever shows up in Git.
  writeFileSync(path.join(folder, ".gitignore"), "*\n");
  writeFileSync(
    path.join(root, file),
    [`Changes since ${base}.`, ...untracked.map((name) => `Untracked: ${name}`), "", changes].join(
      "\n",
    ),
  );
  return { data, text: [`Wrote ${file} with ${count}.`] };
}
