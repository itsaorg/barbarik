// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { BRK_FOLDER } from "../config/files.js";
import { readGit, splitNames } from "../git/run.js";
import type { CliContext, InstalledPack } from "../types/index.js";
import { readJson } from "../util/read-json.js";

export const PACKS_FILE = `${BRK_FOLDER}/packs.json`;
const START = "# Barbarik packs: these files are private and must stay out of Git";
const END = "# Barbarik packs end";

const shape = z.object({
  packs: z.array(
    z.object({
      repo: z.string(),
      commit: z.string(),
      skills: z.array(z.string()),
      files: z.record(z.string(), z.string()),
    }),
  ),
});

/** The packs in a repo. */
export function readPacks(root: string): InstalledPack[] {
  const file = path.join(root, PACKS_FILE);
  const value = readJson(file);
  if (value === undefined) {
    return [];
  }
  const packs = shape.safeParse(value);
  if (!packs.success) {
    throw new CliError(`${file} is damaged. Delete it and add the packs again.`);
  }
  return packs.data.packs;
}

/** Remembers the packs in a repo. Without any, the file goes away. */
export function writePacks(root: string, packs: InstalledPack[]): void {
  const file = path.join(root, PACKS_FILE);
  if (packs.length === 0) {
    rmSync(file, { force: true });
    return;
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ packs }, null, 2)}\n`);
}

/** The lines that make Git ignore some packs. */
function ignoreLines(packs: InstalledPack[], prefix: string): string[] {
  const names = packs.flatMap(({ skills, files }) => [
    ...skills.flatMap((name) => [`.agents/skills/${name}/`, `.claude/skills/${name}`]),
    ...Object.keys(files).filter((file) => !file.startsWith(".agents/skills/")),
  ]);
  // The folder of the repo can have characters that mean something in an ignore file.
  const start = prefix.replace(/[\\*?[\] ]/g, "\\$&");
  return [PACKS_FILE, ...names].map((name) => `/${start}${name}`);
}

/**
 * Makes Git ignore the files of these packs, and proves it before anything private is written.
 * It uses `info/exclude`, which is never committed, so not even the names become public. All
 * worktrees share that file, so the packs of the other worktrees stay in it.
 */
export function hidePacks(root: string, packs: InstalledPack[], context: CliContext): void {
  const git = (...args: string[]) => readGit(root, args, context).replace(/\r?\n$/, "");
  const prefix = git("rev-parse", "--show-prefix");
  const exclude = path.resolve(root, git("rev-parse", "--git-path", "info/exclude"));
  const here = realpathSync.native(root);
  const others = git("worktree", "list", "--porcelain")
    .split(/\r?\n/)
    .filter((line) => line.startsWith("worktree "))
    .map((line) => path.join(line.slice("worktree ".length), prefix))
    .filter((folder) => existsSync(folder) && realpathSync.native(folder) !== here)
    .flatMap(readPacks);
  const before = existsSync(exclude) ? readFileSync(exclude, "utf8") : "";
  const from = before.indexOf(`\n${START}\n`);
  const to = before.indexOf(`\n${END}\n`);
  const own =
    from >= 0 && to > from ? before.slice(0, from) + before.slice(to + END.length + 2) : before;
  const all = [...packs, ...others];
  const lines = [...new Set(ignoreLines(all, prefix))];
  const after = all.length > 0 ? `${own}\n${[START, ...lines, END].join("\n")}\n` : own;
  if (after !== before) {
    mkdirSync(path.dirname(exclude), { recursive: true });
    writeFileSync(exclude, after);
  }
  const names = packs.flatMap(({ files, skills }) => [
    ...Object.keys(files),
    ...skills.map((name) => `.claude/skills/${name}`),
  ]);
  if (names.length === 0) {
    return;
  }
  // A `.gitignore` of the repo can win over this file, so ask Git what it really does.
  const wanted = [PACKS_FILE, ...names];
  const { stdout } = context.exec("git", ["check-ignore", "-z", "--stdin"], root, {
    input: wanted.join("\0"),
  });
  const ignored = new Set(splitNames(stdout));
  const open = wanted.find((name) => !ignored.has(name));
  if (open !== undefined) {
    writeFileSync(exclude, before);
    throw new CliError(
      `Git would not ignore ${open}, so private text could land in a commit. Look at the .gitignore files of this repo. Nothing was changed.`,
    );
  }
}
