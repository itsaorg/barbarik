// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import type { CliContext } from "../types/index.js";

/** Runs a Git command that only reads, and returns its output, or null when it failed. */
export function tryGit(root: string, args: string[], context: CliContext): string | null {
  const { code, stdout } = context.exec("git", ["-c", "core.quotepath=off", ...args], root);
  return code === 0 ? stdout : null;
}

/** Runs a Git command that only reads, and stops with its message when it failed. */
export function readGit(root: string, args: string[], context: CliContext): string {
  const { code, stdout, stderr } = context.exec("git", ["-c", "core.quotepath=off", ...args], root);
  if (code !== 0) {
    throw new CliError(`git ${args[0] ?? ""} failed: ${stderr.trim()}`);
  }
  return stdout;
}

/** Splits the output of a Git command with `-z`. */
export const splitNames = (text: string): string[] => text.split("\0").filter(Boolean);
