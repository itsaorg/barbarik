// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { loadConfig, parseConfig } from "../config/load.js";
import { NO_QUESTIONS } from "../git/github.js";
import { readGit, tryGit } from "../git/run.js";
import type { BrkConfig, CliContext } from "../types/index.js";

const FILE = ".barbarik/brk.json";
const NETWORK = { timeoutMs: 60_000, env: NO_QUESTIONS };

/** Asks origin for its default branch and the newest commit on it. */
function defaultBranch(root: string, context: CliContext): { branch: string; commit: string } {
  const args = ["ls-remote", "--symref", "origin", "HEAD"];
  const { code, stdout, stderr } = context.exec("git", args, root, NETWORK);
  const branch = /^ref: refs\/heads\/(\S+)\tHEAD$/m.exec(stdout)?.[1];
  const commit = /^([0-9a-f]{40,64})\tHEAD$/m.exec(stdout)?.[1];
  if (code !== 0 || !branch || !commit) {
    // Rules from this checkout could be the ones that a pull request wants to change.
    throw new CliError(
      `Could not read the rules of this repo from origin. ${stderr.trim()}`.trim(),
    );
  }
  return { branch, commit };
}

/** Ensures `commit` from origin exists in the local Git object store. */
function ensureCommit(root: string, commit: string, context: CliContext): void {
  if (tryGit(root, ["cat-file", "-e", `${commit}^{commit}`], context) === null) {
    const args = ["fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "origin", commit];
    const { code, stderr } = context.exec("git", args, root, NETWORK);
    if (code !== 0) {
      throw new CliError(`Could not read the rules of this repo from origin. ${stderr.trim()}`);
    }
  }
}

/** The newest commit of the default branch on origin, ready to read. Null without an origin. */
export function trustedCommit(
  root: string,
  context: CliContext,
): { branch: string; commit: string } | null {
  if (tryGit(root, ["remote", "get-url", "origin"], context) === null) {
    return null;
  }
  const { branch, commit } = defaultBranch(root, context);
  ensureCommit(root, commit, context);
  return { branch, commit };
}

/**
 * The commit where `folder`'s branch left `branch` on origin (`git merge-base HEAD origin/<branch>`).
 * Falls back to the tip of `branch` on origin when there is no common ancestor. Null without an origin.
 */
export function baseCommit(
  root: string,
  folder: string,
  branch: string,
  context: CliContext,
): { branch: string; commit: string } | null {
  if (tryGit(root, ["remote", "get-url", "origin"], context) === null) {
    return null;
  }
  const ref = `refs/heads/${branch}`;
  const { code, stdout, stderr } = context.exec("git", ["ls-remote", "origin", ref], root, NETWORK);
  const tip = /^([0-9a-f]{40,64})\t/m.exec(stdout)?.[1];
  if (code !== 0 || !tip) {
    throw new CliError(
      `Could not read the rules of this repo from origin. ${stderr.trim()}`.trim(),
    );
  }
  ensureCommit(root, tip, context);
  const merged = tryGit(folder, ["merge-base", "HEAD", tip], context)?.trim();
  return { branch, commit: merged || tip };
}

/**
 * Reads the config from the default branch on origin. A pull request can change its own copy,
 * but not this one. A repo without origin has no pull requests, so there the file counts.
 */
export function trustedConfig(
  root: string,
  context: CliContext,
): { config: BrkConfig; from: string } {
  const trusted = trustedCommit(root, context);
  if (trusted === null) {
    return { config: loadConfig(root).config, from: "this folder, because there is no origin" };
  }
  const { branch, commit } = trusted;
  const from = `${branch} on origin (${commit.slice(0, 7)})`;
  const isThere = readGit(root, ["ls-tree", "--full-tree", commit, "--", FILE], context) !== "";
  if (!isThere) {
    return { config: parseConfig({}, "The default config"), from };
  }
  const text = readGit(root, ["show", `${commit}:${FILE}`], context);
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new CliError(`${FILE} on ${from} is not valid JSON.`);
  }
  return { config: parseConfig(raw, `${FILE} on ${from}`, root), from };
}
