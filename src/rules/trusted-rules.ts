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
import { BRK_FOLDER } from "../config/files.js";
import { readGit, splitNames, tryGit } from "../git/run.js";
import type { CliContext } from "../types/index.js";
import { baseCommit, trustedCommit } from "./trusted-config.js";

/** The skills, subagents and written rules that an agent runs under. */
export const RULE_PATHS = [
  "AGENTS.md",
  "CLAUDE.md",
  ".agents/skills",
  ".claude/skills",
  ".agents/agents",
  ".claude/agents",
];

const MARKER_NAME = "swapped-rules.txt";
const EXCLUDE_START = "# brk-swapped-rules:start";
const EXCLUDE_END = "# brk-swapped-rules:end";

type SavedEntry =
  | { kind: "file"; data: Buffer }
  | { kind: "link"; target: string; junction: boolean }
  | { kind: "dir" }
  | { kind: "missing" };

/** Normalizes line endings so Windows CRLF checkouts match LF blobs in Git. */
const norm = (text: string): string => text.replaceAll("\r\n", "\n");

/** Converts a POSIX relative path from Git to a path inside `folder`. */
const toFull = (folder: string, rel: string): string => path.join(folder, ...rel.split("/"));

const isRulePath = (rel: string): boolean =>
  RULE_PATHS.some((item) => rel === item || rel.startsWith(`${item}/`));

const markerPath = (folder: string): string => path.join(folder, BRK_FOLDER, "tmp", MARKER_NAME);

function writeMarker(folder: string, paths: string[]): void {
  const temp = path.join(folder, BRK_FOLDER, "tmp");
  mkdirSync(temp, { recursive: true });
  writeFileSync(path.join(temp, ".gitignore"), "*\n");
  writeFileSync(path.join(temp, MARKER_NAME), JSON.stringify(paths));
}

function readMarker(folder: string): string[] | null {
  const file = markerPath(folder);
  if (!existsSync(file)) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    return Array.isArray(parsed) && parsed.every((item): item is string => typeof item === "string")
      ? parsed
      : [];
  } catch {
    return [];
  }
}

function excludePath(folder: string, context: CliContext): string | null {
  const out = tryGit(
    folder,
    ["rev-parse", "--path-format=absolute", "--git-path", "info/exclude"],
    context,
  );
  return out ? out.trim() : null;
}

const escapeExclude = (rel: string): string => `/${rel.replace(/([\\#*?[\]!])/g, "\\$1")}`;

function stripExcludeBlock(text: string): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  let skipping = false;
  for (const line of lines) {
    if (line === EXCLUDE_START) {
      skipping = true;
      continue;
    }
    if (skipping) {
      if (line === EXCLUDE_END) {
        skipping = false;
      }
      continue;
    }
    out.push(line);
  }
  return out.join(eol);
}

function setExcludeBlock(folder: string, rels: string[], context: CliContext): void {
  const file = excludePath(folder, context);
  if (!file) {
    return;
  }
  const existing = existsSync(file) ? readFileSync(file, "utf8") : "";
  const cleaned = stripExcludeBlock(existing);
  if (rels.length === 0) {
    if (cleaned !== existing) {
      writeFileSync(file, cleaned);
    }
    return;
  }
  const prefix = cleaned === "" || cleaned.endsWith("\n") ? cleaned : `${cleaned}\n`;
  const block = [EXCLUDE_START, ...rels.map(escapeExclude), EXCLUDE_END].join("\n") + "\n";
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${prefix}${block}`);
}

const isTracked = (folder: string, rel: string, context: CliContext): boolean =>
  (tryGit(folder, ["ls-files", "-z", "--", rel], context) ?? "") !== "";

const isUnmerged = (folder: string, rel: string, context: CliContext): boolean =>
  (tryGit(folder, ["ls-files", "-u", "-z", "--", rel], context) ?? "") !== "";

function setSkipWorktree(folder: string, rels: string[], on: boolean, context: CliContext): void {
  if (rels.length === 0) {
    return;
  }
  const flag = on ? "--skip-worktree" : "--no-skip-worktree";
  tryGit(folder, ["update-index", flag, "--", ...rels], context);
}

function skipWorktreeRules(folder: string, context: CliContext): string[] {
  const out = tryGit(folder, ["ls-files", "-v", "-z"], context);
  if (!out) {
    return [];
  }
  return splitNames(out)
    .filter((line) => (line.startsWith("S ") || line.startsWith("s ")) && isRulePath(line.slice(2)))
    .map((line) => line.slice(2));
}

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

/** Whether a disk entry matches what the trusted commit has at the same path. */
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

function pruneEmptyDirs(folder: string, full: string): void {
  let dir = path.dirname(full);
  while (dir.startsWith(folder + path.sep) && existsSync(dir) && readdirSync(dir).length === 0) {
    rmSync(dir, { recursive: true, force: true });
    dir = path.dirname(dir);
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
    pruneEmptyDirs(folder, full);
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

function restoreFromHead(folder: string, rel: string, context: CliContext): void {
  if (isUnmerged(folder, rel, context)) {
    return;
  }
  if (isTracked(folder, rel, context)) {
    setSkipWorktree(folder, [rel], false, context);
  }
  const inHead = (tryGit(folder, ["ls-tree", "-z", "HEAD", "--", rel], context) ?? "") !== "";
  const full = toFull(folder, rel);
  if (inHead) {
    clearPath(full);
    tryGit(folder, ["checkout", "HEAD", "--", rel], context);
  } else {
    clearPath(full);
    pruneEmptyDirs(folder, full);
  }
}

/**
 * Restores rule and skill files left swapped behind by a run that ended without cleanup.
 * Uses `HEAD` as the source of truth and clears any skip-worktree or exclude entries.
 */
export function restoreSwappedRules(folder: string, context: CliContext): boolean {
  const marked = readMarker(folder);
  const skipped = skipWorktreeRules(folder, context);
  if (marked === null && skipped.length === 0) {
    return false;
  }
  const paths = [...new Set([...(marked ?? []), ...skipped])];
  setExcludeBlock(folder, [], context);
  if (tryGit(folder, ["rev-parse", "--verify", "HEAD"], context) !== null) {
    for (const rel of paths) {
      restoreFromHead(folder, rel, context);
    }
  } else {
    setSkipWorktree(folder, skipped, false, context);
  }
  rmSync(markerPath(folder), { force: true });
  return paths.length > 0;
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
 * Runs `work` with the skills, subagents and written rules from where the branch left `base` on
 * origin (`git merge-base HEAD origin/<base>`). Falls back to the default branch on origin when
 * `base` is omitted. Swapped files are hidden from `git add --all` and restored afterwards; if a
 * previous run was cut off, its swapped files are restored from `HEAD` first.
 */
export async function withTrustedRules<T>(
  root: string,
  folder: string,
  context: CliContext,
  work: () => Promise<T>,
  base?: string,
): Promise<{ value: T; committedSwapped: boolean }> {
  restoreSwappedRules(folder, context);
  const trustedInfo =
    base === undefined ? trustedCommit(root, context) : baseCommit(root, folder, base, context);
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
      `${conflict} is a folder here, but a file on ${trustedInfo.branch}. A person needs to look at this.`,
    );
  }
  const saved = new Map<string, SavedEntry>(
    changed.map((rel) => [rel, disk.get(rel) ?? { kind: "missing" }]),
  );
  const headBefore = tryGit(folder, ["rev-parse", "HEAD"], context)?.trim() ?? null;
  const tracked: string[] = [];
  const excluded: string[] = [];
  for (const rel of changed) {
    if (isTracked(folder, rel, context)) {
      if (!isUnmerged(folder, rel, context)) {
        tracked.push(rel);
      }
    } else if (trusted.has(rel)) {
      excluded.push(rel);
    }
  }
  writeMarker(folder, changed);
  let value: T;
  try {
    setSkipWorktree(folder, tracked, true, context);
    if (excluded.length > 0) {
      setExcludeBlock(folder, excluded, context);
    }
    for (const rel of changed) {
      const want = trusted.get(rel);
      if (want) {
        writeTrusted(folder, rel, want);
      } else if (disk.get(rel)?.kind !== "dir") {
        clearPath(toFull(folder, rel));
      }
    }
    value = await work();
  } finally {
    for (const [rel, entry] of saved) {
      restoreEntry(folder, rel, entry);
    }
    setSkipWorktree(folder, tracked, false, context);
    if (excluded.length > 0) {
      setExcludeBlock(folder, [], context);
    }
    rmSync(markerPath(folder), { force: true });
  }
  return {
    value,
    committedSwapped: committedSwappedRules(folder, headBefore, changed, trusted, context),
  };
}
