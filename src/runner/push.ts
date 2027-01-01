// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { workBranches } from "../rules/protected.js";
import type { Assignment, CliContext } from "../types/index.js";
import { launchVk } from "../vk/call.js";
import { LONG } from "./session.js";

const publishSchema = z.object({ url: z.string().nullable() });

/** What a new pull request says. */
interface NewPull {
  title: string;
  /** A file with the text. */
  file: string;
  isDraft: boolean;
}

/** Pushes to the fork of the person. The hooks of the repo run, as with every push. */
async function pushToFork(
  folder: string,
  branch: string,
  remote: string,
  context: CliContext,
  signal: AbortSignal,
): Promise<void> {
  const args = ["push", "--quiet", remote, `refs/heads/${branch}:refs/heads/${branch}`];
  const { code, stderr } = await context.launch("git", args, folder, { timeoutMs: LONG, signal });
  if (code !== 0) {
    throw new CliError(`Could not push ${branch} to your fork. ${stderr.trim()}`);
  }
}

/** Pushes new commits of a pull request that is open already. */
export async function pushAgain(
  folder: string,
  { branch, remote }: { branch: string; remote: string },
  context: CliContext,
  signal: AbortSignal,
): Promise<void> {
  if (remote !== "origin") {
    await pushToFork(folder, branch, remote, context, signal);
    return;
  }
  const [type = "feature"] = branch.split("/");
  const options = { timeoutMs: LONG, signal };
  await launchVk(folder, [`gf:${type}:publish`, "--yes"], publishSchema, context, options);
}

/** Pushes a branch and opens its pull request in the original repo. Returns its address. */
export async function openPull(
  { root, repo, fork }: Assignment,
  folder: string,
  branch: string,
  { title, file, isDraft }: NewPull,
  context: CliContext,
  signal: AbortSignal,
): Promise<string | null> {
  const draft = isDraft ? ["--draft"] : [];
  const text = ["--title", title, "--body-file", file, ...draft];
  if (!fork) {
    const [type = "feature"] = branch.split("/");
    const args = [`gf:${type}:publish`, ...text, "--yes"];
    const options = { timeoutMs: LONG, signal };
    return (await launchVk(folder, args, publishSchema, context, options)).data.url;
  }
  await pushToFork(folder, branch, fork.url, context, signal);
  const [owner = ""] = fork.repo.split("/");
  const place = ["--repo", repo, "--head", `${owner}:${branch}`];
  const find = ["pr", "list", "--repo", repo, "--head", branch, "--author", "@me"];
  // It can be open already, when the last try ended right after this step.
  const open = context.exec("gh", [...find, "--json", "url", "--jq", ".[0].url // empty"], root);
  if (open.code === 0 && open.stdout.trim() !== "") {
    return open.stdout.trim();
  }
  const base = ["--base", workBranches(root, context).develop];
  const made = context.exec("gh", ["pr", "create", ...place, ...base, ...text], folder);
  const url = /https:\/\/\S+\/pull\/\d+/.exec(made.stdout)?.[0];
  if (made.code !== 0 || !url) {
    throw new CliError(`${branch} is in your fork, but has no pull request. ${made.stderr.trim()}`);
  }
  return url;
}
