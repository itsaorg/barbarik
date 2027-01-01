// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, Fork } from "../types/index.js";
import { githubRepo } from "./github.js";
import { tryGit } from "./run.js";

const shape = z.object({ full_name: githubRepo, clone_url: z.string(), ssh_url: z.string() });

/** Whether the person who is signed in may push to a repo. Null when GitHub does not say. */
export function canPush(root: string, repo: string, context: CliContext): boolean | null {
  const args = ["api", `repos/${repo}`, "--jq", ".permissions.push"];
  const { code, stdout } = context.exec("gh", args, root);
  const answer = stdout.trim();
  return code === 0 && ["true", "false"].includes(answer) ? answer === "true" : null;
}

/** Makes the fork of the person, or finds the one that is there. GitHub gives the same answer. */
export function makeFork(root: string, repo: string, context: CliContext): Fork {
  const args = ["api", "--method", "POST", `repos/${repo}/forks`];
  const { code, stdout, stderr } = context.exec("gh", args, root, { timeoutMs: 120_000 });
  let raw: unknown = null;
  try {
    raw = JSON.parse(stdout);
  } catch {
    // The check below says what is wrong.
  }
  const fork = shape.safeParse(raw);
  if (code !== 0 || !fork.success) {
    throw new CliError(`GitHub made no fork of ${repo}. ${stderr.trim()}`.trim());
  }
  const origin = tryGit(root, ["remote", "get-url", "origin"], context) ?? "";
  // The person signs in to Git the way the clone does.
  const isSsh = /^(?:ssh:|[^/:]+@)/.test(origin.trim());
  return { repo: fork.data.full_name, url: isSsh ? fork.data.ssh_url : fork.data.clone_url };
}
