// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { readGit, splitNames, tryGit } from "../git/run.js";
import type { CliContext } from "../types/index.js";
import { trustedCommit } from "./trusted-config.js";

/** The skills, subagents and written rules that an agent runs under. */
export const RULE_PATHS = [
  "AGENTS.md",
  "CLAUDE.md",
  ".agents/skills",
  ".claude/skills",
  ".agents/agents",
  ".claude/agents",
];

type SavedEntry =
  | { kind: "file"; data: Buffer }
  | { kind: "link"; target: string; junction: boolean }
  | { kind: "dir" }
  | { kind: "missing" };

/** Normalizes line endings so Windows CRLF checkouts match LF blobs in Git. */
const norm = (text: string): string => text.replaceAll("\r\n", "\n");

/** Converts a POSIX relative path from Git to a path inside `folder`. */
const toFull = (folder: string, rel: string): string => path.join(folder, ...rel.split("/"));

/** Reads every rule and skill entry from a commit on origin. */
function readTrusted(
  root: string,
  commit: string,
  context: CliContext,
): Map<string, { isLink: boolean; text: string }> {
  const args = ["ls-tree", "-r", "-z", commit, "--", ...RULE_PATHS];
  const entries = new Map<string, { isLink: boolean; text: string }>();
  for (const line of splitNames(readGit(root, args, context))) {
    const tab = line.indexOf("\t");
    if (tab === -1) {
      continue;
    }
    const mode = line.slice(0, line.indexOf(" "));
    const rel = line.slice(tab + 1);
    const text = readGit(root, ["show", `${commit}:${rel}`], context);
    entries.set(rel, { isLink: mode === "120000", text });
  }
  return entries;
}

/** Whether a symlink in `.claude/skills/<name>` points at the repo's `.agents/skills/<name>`. */
function isSkillLink(
  folder: string,
  rel: string,
  target: string,
  trusted: Map<string, { isLink: boolean; text: string }>,
): boolean {
  const match = /^\.claude\/skills\/([^/]+)$/.exec(rel);
  if (!match) {
    return false;
  }
  const name = match[1] ?? "";
  const resolved = path.resolve(path.dirname(toFull(folder, rel)), target);
  const expected = path.join(folder, ".agents", "skills", name);
  const prefix = `.agents/skills/${name}/`;
  return resolved === expected && [...trusted.keys()].some((key) => key.startsWith(prefix));
}

/** Walks one rule path on disk and records files, symlinks and conflicting directories. */
function walkDisk(
  folder: string,
  rel: string,
  trusted: Map<string, { isLink: boolean; text: string }>,
  out: Map<string, SavedEntry>,
): void {
  const full = toFull(folder, rel);
  const stats = lstatSync(full, { throwIfNoEntry: false });
  if (!stats) {
    return;
  }
  if (stats.isSymbolicLink()) {
    const target = readlinkSync(full);
    if (isSkillLink(folder, rel, target, trusted)) {
      return;
    }
    const junction =
      process.platform === "win32" &&
      existsSync(full) &&
      statSync(full, { throwIfNoEntry: false })?.isDirectory() === true;
    out.set(rel, { kind: "link", target, junction });
    return;
  }
  if (stats.isFile()) {
    out.set(rel, { kind: "file", data: readFileSync(full) });
    return;
  }
  if (stats.isDirectory()) {
    // Only record a directory when the trusted tree expects a file or link at that exact path.
    if (trusted.has(rel)) {
      out.set(rel, { kind: "dir" });
      return;
    }
    for (const name of readdirSync(full)) {
      walkDisk(folder, `${rel}/${name}`, trusted, out);
    }
  }
}

/** Reads every rule and skill entry currently on disk in `folder`. */
function readDisk(
  folder: string,
  trusted: Map<string, { isLink: boolean; text: string }>,
): Map<string, SavedEntry> {
  const out = new Map<string, SavedEntry>();
  for (const rel of RULE_PATHS) {
    walkDisk(folder, rel, trusted, out);
  }
  return out;
}

/** Whether a disk entry matches what the default branch has at the same path. */
function sameEntry(
  disk: SavedEntry | undefined,
  want: { isLink: boolean; text: string } | undefined,
): boolean {
  if (!disk && !want) {
    return true;
  }
  if (!disk || !want || disk.kind === "dir" || disk.kind === "missing") {
    return false;
  }
  if (want.isLink) {
    return disk.kind === "link" && disk.target === want.text;
  }
  return disk.kind === "file" && norm(disk.data.toString("utf8")) === norm(want.text);
}

/** Removes whatever sits at `full` without following symlinks. */
function clearPath(full: string): void {
  const stats = lstatSync(full, { throwIfNoEntry: false });
  if (!stats) {
    return;
  }
  if (stats.isSymbolicLink()) {
    unlinkSync(full);
  } else {
    rmSync(full, { recursive: true, force: true });
  }
}

/** Writes one trusted entry into `folder`. */
function writeTrusted(folder: string, rel: string, want: { isLink: boolean; text: string }): void {
  const full = toFull(folder, rel);
  clearPath(full);
  mkdirSync(path.dirname(full), { recursive: true });
  if (want.isLink) {
    symlinkSync(want.text, full);
  } else {
    writeFileSync(full, want.text);
  }
}

/** Restores one saved entry back into `folder`. */
function restoreEntry(folder: string, rel: string, entry: SavedEntry): void {
  const full = toFull(folder, rel);
  if (entry.kind === "dir") {
    return;
  }
  clearPath(full);
  if (entry.kind === "missing") {
    let dir = path.dirname(full);
    while (dir.startsWith(folder + path.sep) && existsSync(dir) && readdirSync(dir).length === 0) {
      rmSync(dir, { recursive: true, force: true });
      dir = path.dirname(dir);
    }
    return;
  }
  mkdirSync(path.dirname(full), { recursive: true });
  if (entry.kind === "file") {
    writeFileSync(full, entry.data);
  } else if (entry.junction) {
    symlinkSync(entry.target, full, "junction");
  } else {
    symlinkSync(entry.target, full);
  }
}

/** Whether a new commit picked up any temporarily swapped rule or skill content. */
function committedSwappedRules(
  folder: string,
  headBefore: string | null,
  changed: string[],
  trusted: Map<string, { isLink: boolean; text: string }>,
  context: CliContext,
): boolean {
  const headAfter = tryGit(folder, ["rev-parse", "HEAD"], context)?.trim() ?? null;
  if (headBefore === null || headAfter === null || headAfter === headBefore) {
    return false;
  }
  return changed.some((rel) => {
    const before = tryGit(folder, ["show", `${headBefore}:${rel}`], context);
    const after = tryGit(folder, ["show", `${headAfter}:${rel}`], context);
    if (before === after) {
      return false;
    }
    const want = trusted.get(rel);
    return want ? after !== null && norm(after) === norm(want.text) : after === null;
  });
}

/**
 * Runs `work` with the skills, subagents and written rules from the default branch on origin.
 * When `folder` differs on any of them, the default branch copies are put in place for the run
 * and the branch's own files are restored afterwards.
 */
export async function withTrustedRules<T>(
  root: string,
  folder: string,
  context: CliContext,
  work: () => Promise<T>,
): Promise<{ value: T; committedSwapped: boolean }> {
  const trustedInfo = trustedCommit(root, context);
  if (trustedInfo === null) {
    return { value: await work(), committedSwapped: false };
  }
  const trusted = readTrusted(root, trustedInfo.commit, context);
  const disk = readDisk(folder, trusted);
  const all = new Set([...trusted.keys(), ...disk.keys()]);
  const changed = [...all].filter((rel) => !sameEntry(disk.get(rel), trusted.get(rel)));
  if (changed.length === 0) {
    return { value: await work(), committedSwapped: false };
  }
  const conflict = changed.find((rel) => trusted.has(rel) && disk.get(rel)?.kind === "dir");
  if (conflict !== undefined) {
    throw new CliError(
      `${conflict} is a folder here, but a file on the default branch. A person needs to look at this.`,
    );
  }
  const saved = new Map<string, SavedEntry>(
    changed.map((rel) => [rel, disk.get(rel) ?? { kind: "missing" }]),
  );
  const headBefore = tryGit(folder, ["rev-parse", "HEAD"], context)?.trim() ?? null;
  for (const rel of changed) {
    const want = trusted.get(rel);
    if (want) {
      writeTrusted(folder, rel, want);
    } else if (disk.get(rel)?.kind !== "dir") {
      clearPath(toFull(folder, rel));
    }
  }
  let value: T;
  try {
    value = await work();
  } finally {
    for (const [rel, entry] of saved) {
      restoreEntry(folder, rel, entry);
    }
  }
  return {
    value,
    committedSwapped: committedSwappedRules(folder, headBefore, changed, trusted, context),
  };
}
