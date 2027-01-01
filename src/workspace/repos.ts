// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { BRK_FOLDER } from "../config/files.js";
import { NO_QUESTIONS } from "../git/github.js";
import type { CliContext, RepoPlace, WorkspaceRepo } from "../types/index.js";
import { callVk } from "../vk/call.js";

const MINUTE = 60_000;

/** The name on GitHub behind the address of a remote, in lower case, or null. */
export function githubName(url: string): string | null {
  const match =
    /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([^/]+\/[^/]+?)(?:\.git)?\/?$/i.exec(
      url.trim(),
    );
  return match?.[1]?.toLowerCase() ?? null;
}

/** The file that is there while a repo is being cloned. */
const markerOf = (root: string, repo: WorkspaceRepo) =>
  path.join(root, BRK_FOLDER, "tmp", `${repo.path.replaceAll("/", "+")}.cloning`);

/** Looks at the folder of a repo and changes nothing. */
export function placeOf(root: string, repo: WorkspaceRepo, context: CliContext): RepoPlace {
  const folder = path.join(root, repo.path);
  if (!existsSync(folder)) {
    return { state: "missing" };
  }
  if (!lstatSync(folder).isDirectory()) {
    return { state: "blocked", reason: "it is not a folder" };
  }
  if (!existsSync(path.join(folder, ".git"))) {
    return readdirSync(folder).length === 0
      ? { state: "missing" }
      : { state: "blocked", reason: "it has files, but is not a Git repo" };
  }
  if (existsSync(markerOf(root, repo))) {
    return {
      state: "blocked",
      reason: "an earlier clone stopped halfway. Delete the folder and run this again",
    };
  }
  // `git remote get-url` would show an address that the person's own config rewrites.
  const { stdout } = context.exec("git", ["config", "--get", "remote.origin.url"], folder);
  return githubName(stdout) === repo.repo.toLowerCase()
    ? { state: "present" }
    : { state: "blocked", reason: `it is a clone of ${stdout.trim() || "nothing on GitHub"}` };
}

/**
 * Clones a repo into its place, through vk. A clone that fails leaves no folder. When it is
 * killed, the folder and its marker stay, so the half clone never counts as the repo.
 */
export function cloneRepo(root: string, repo: WorkspaceRepo, context: CliContext): string | null {
  const marker = markerOf(root, repo);
  mkdirSync(path.dirname(marker), { recursive: true });
  writeFileSync(marker, "");
  const branch = repo.branch ? ["--branch", repo.branch] : [];
  const args = ["vcs", "clone", repo.repo, repo.path, ...branch];
  try {
    callVk(root, args, z.object({}), context, { timeoutMs: 20 * MINUTE, env: NO_QUESTIONS });
  } catch (error) {
    if (placeOf(root, repo, context).state === "missing") {
      rmSync(marker);
    }
    return error instanceof Error ? error.message : String(error);
  }
  rmSync(marker);
  return null;
}

/** Updates what a repo knows about GitHub. Its branches and files stay as they are. */
export function fetchRepo(folder: string, context: CliContext): string | null {
  const { code, stderr } = context.exec("git", ["fetch", "--quiet", "origin"], folder, {
    timeoutMs: 5 * MINUTE,
    env: NO_QUESTIONS,
  });
  return code === 0 ? null : stderr.trim() || "git gave no reason";
}

/** The branch of a repo, how many files are not committed, and how far it is from its remote. */
export function repoState(folder: string, context: CliContext) {
  const { code, stdout, stderr } = context.exec(
    "git",
    ["--no-optional-locks", "status", "--porcelain=v2", "--branch"],
    folder,
  );
  if (code !== 0) {
    return { error: stderr.trim() };
  }
  const lines = stdout.split("\n").filter(Boolean);
  const head = /^# branch\.head (.+)$/m.exec(stdout)?.[1] ?? "";
  const distance = /^# branch\.ab \+(\d+) -(\d+)$/m.exec(stdout);
  return {
    branch: head === "(detached)" ? null : head,
    uncommitted: lines.filter((line) => !line.startsWith("#")).length,
    // Null when the branch follows none on the remote.
    ahead: distance ? Number(distance[1]) : null,
    behind: distance ? Number(distance[2]) : null,
  };
}
