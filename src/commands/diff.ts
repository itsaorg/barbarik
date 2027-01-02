// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BRK_FOLDER } from "../config/files.js";
import { checkRepoVersion } from "../config/load.js";
import { readChange } from "../git/change.js";
import type { CliContext, CommandResult, GlobalOptions } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

/** `brk diff`: puts the change of this branch into a file for parikshak, which has no shell. */
export function diff(
  context: CliContext,
  options: GlobalOptions & { base?: string },
): CommandResult {
  const root = findRepoRoot(context.cwd);
  checkRepoVersion(root);
  const { base, text, files, untracked } = readChange(root, options.base, context);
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
  const head = [`Changes since ${base}.`, ...untracked.map((name) => `Untracked: ${name}`), ""];
  writeFileSync(path.join(root, file), [...head, text].join("\n"));
  return { data, text: [`Wrote ${file} with ${count}.`] };
}
