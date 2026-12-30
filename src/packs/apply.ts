// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { linkFolder } from "../subagents/apply.js";
import { LINKS, SKILLS, sharesSkills } from "../subagents/plan.js";
import type { CliContext, InstalledPack, Pack } from "../types/index.js";
import { hidePacks, PACKS_FILE, readPacks, writePacks } from "./state.js";

const hash = (content: Buffer) => createHash("sha256").update(content).digest("hex");
const isThere = (file: string) => lstatSync(file, { throwIfNoEntry: false }) !== undefined;

/** Removes the folders above a path that are empty now, but never the repo itself. */
function removeEmpty(root: string, file: string): void {
  for (let dir = path.dirname(file); dir !== "."; dir = path.dirname(dir)) {
    try {
      rmdirSync(path.join(root, dir));
    } catch {
      // It has other files, or another program holds it open. Both are fine.
      return;
    }
  }
}

/** Stops when a person changed a file of a pack, because the change would be lost. */
function refuseEdits(root: string, { repo, files }: InstalledPack): void {
  const edited = Object.entries(files).filter(([name, before]) => {
    const file = path.join(root, name);
    return existsSync(file) && hash(readFileSync(file)) !== before;
  });
  if (edited.length > 0) {
    throw new CliError(
      `You changed files of ${repo}: ${edited.map(([name]) => name).join(", ")}. Move your changes away and delete these files first. Nothing was changed.`,
    );
  }
}

/** Says whether every file of a pack is there as it should be. */
export function isComplete(root: string, pack: InstalledPack): boolean {
  return (
    Object.keys(pack.files).every((name) => existsSync(path.join(root, name))) &&
    (sharesSkills(root) ||
      pack.skills.every((name) => existsSync(path.join(root, LINKS, name, "SKILL.md"))))
  );
}

/** Checks that a pack can go into a repo without touching anything else. It changes nothing. */
export function checkPack(root: string, pack: Pack, old: InstalledPack | undefined): void {
  if (old) {
    refuseEdits(root, old);
  }
  const mine = (name: string) => old?.files[name] !== undefined;
  const newSkills = pack.skills.filter((name) => !old?.skills.includes(name));
  const wanted = [
    ...newSkills.flatMap((name) => [`${SKILLS}/${name}`, `${LINKS}/${name}`]),
    ...[...pack.files.keys()].filter((name) => !mine(name)),
  ];
  const taken = wanted.find((name) => isThere(path.join(root, name)));
  if (taken !== undefined) {
    throw new CliError(
      `${taken} already exists and is not from ${pack.repo}. Nothing was changed.`,
    );
  }
}

/** Takes the files and links of a pack away that a newer version does not have. */
function removeOld(root: string, old: InstalledPack, keep: Pack | null): void {
  for (const name of old.skills.filter((item) => !keep?.skills.includes(item))) {
    const link = path.join(root, LINKS, name);
    if (lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) {
      unlinkSync(link);
      removeEmpty(root, `${LINKS}/${name}`);
    }
  }
  for (const name of Object.keys(old.files).filter((item) => !keep?.files.has(item))) {
    rmSync(path.join(root, name), { force: true });
    removeEmpty(root, name);
  }
}

/** Puts a pack into a repo, or a newer version over the old one. */
export function installPack(root: string, pack: Pack, context: CliContext): void {
  const packs = readPacks(root);
  const old = packs.find(({ repo }) => repo === pack.repo);
  checkPack(root, pack, old);
  const { repo, commit, skills } = pack;
  const files = Object.fromEntries([...pack.files].map(([name, text]) => [name, hash(text)]));
  const now = [...packs.filter((item) => item !== old), { repo, commit, skills, files }];
  // The order matters: Git ignores the files first, and only then they are written.
  hidePacks(root, old ? [...now, old] : now, context);
  writePacks(root, now);
  if (old) {
    removeOld(root, old, pack);
  }
  for (const [name, content] of pack.files) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), content);
  }
  if (!sharesSkills(root)) {
    for (const name of skills) {
      const link = path.join(root, LINKS, name);
      if (!existsSync(link)) {
        rmSync(link, { force: true });
        mkdirSync(path.dirname(link), { recursive: true });
        linkFolder(link, path.join(root, SKILLS, name));
      }
    }
  }
  hidePacks(root, now, context);
}

/** Takes a pack out of a repo and leaves no trace of it. */
export function removePack(root: string, pack: InstalledPack, context: CliContext): void {
  refuseEdits(root, pack);
  const rest = readPacks(root).filter(({ repo }) => repo !== pack.repo);
  removeOld(root, pack, null);
  writePacks(root, rest);
  removeEmpty(root, PACKS_FILE);
  hidePacks(root, rest, context);
}
