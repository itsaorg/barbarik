// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { approve } from "../cli/approve.js";
import { CliError } from "../cli/cli-error.js";
import { readDevice, updateDevice } from "../device/profile.js";
import { sameRepo, signedInAs } from "../git/github.js";
import { canPush, makeFork } from "../git/fork.js";
import { readGit } from "../git/run.js";
import type { CliContext, CommandResult, Confirm, GlobalOptions } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";
import { repoName } from "../vk/repo-name.js";

/** `brk watch add`: lets Barbarik work on the cards of this person in a repo. */
export async function watchAdd(
  folder: string | undefined,
  context: CliContext,
  options: GlobalOptions & { unprotected?: boolean },
  confirm: Confirm,
): Promise<CommandResult> {
  const start = findRepoRoot(path.resolve(context.cwd, folder ?? "."));
  const common = ["rev-parse", "--path-format=absolute", "--git-common-dir"];
  // A worktree goes away after its card, so the main checkout counts.
  const root = path.dirname(path.normalize(readGit(start, common, context).trim()));
  const repo = repoName(root, context);
  if (repo === null) {
    throw new CliError(`${root} is not on GitHub, so there are no cards to watch.`);
  }
  const watched = readDevice(context.home)?.watched ?? [];
  const known = watched.find((item) => sameRepo(item.repo, repo));
  const account = signedInAs(root, context);
  const unprotected = options.unprotected ?? known?.unprotected ?? false;
  const schedules = known?.schedules ?? [];
  const needsFork = canPush(root, repo, context) === false;
  const fork = needsFork ? (known?.fork ?? null) : null;
  const entry = { ...known, repo, folder: root, account, unprotected, fork, schedules };
  const result = (added: boolean, text: string[]): CommandResult => ({
    data: {
      ...{ added, dryRun: options.dryRun, repo, folder: root, account, unprotected },
      fork: entry.fork?.repo ?? null,
    },
    text,
    warnings:
      account === null ? ["gh is not signed in, so nobody knows whose cards these are."] : [],
  });
  if (
    known?.folder === root &&
    known.account === account &&
    known.unprotected === unprotected &&
    needsFork === (known.fork !== null)
  ) {
    return result(false, [`${repo} is already watched.`]);
  }
  if (options.dryRun) {
    const more = needsFork ? ", and push to your fork, because you cannot push there" : "";
    return result(false, [`Would watch ${repo} in ${root}${more}`]);
  }
  const who = account === null ? "you" : `@${account}`;
  const question = needsFork
    ? `You cannot push to ${repo}. Let Barbarik work on its issues that are assigned to ${who}, and push to your own fork? GitHub makes the fork when you have none.`
    : `Let Barbarik work on the cards of ${repo} that are assigned to ${who}?`;
  if (!(await approve(context, options, confirm, question))) {
    return result(false, ["Nothing was changed."]);
  }
  if (needsFork) {
    entry.fork ??= makeFork(root, repo, context);
  }
  updateDevice(context.home, (device) => ({
    ...device,
    watched: [...device.watched.filter((item) => !sameRepo(item.repo, repo)), entry],
  }));
  const more = entry.fork ? ` Branches go to ${entry.fork.repo}.` : "";
  return result(true, [
    `${repo} is on the list.${more} Take it off with: brk watch remove ${repo}`,
  ]);
}

/** `brk watch remove` */
export function watchRemove(
  name: string | undefined,
  context: CliContext,
  options: GlobalOptions,
): CommandResult {
  const repo = name ?? repoName(findRepoRoot(context.cwd), context);
  const watched = readDevice(context.home)?.watched ?? [];
  if (repo === null || !watched.some((item) => sameRepo(item.repo, repo))) {
    const list = watched.map((item) => item.repo).join(", ") || "none";
    throw new CliError(`${repo ?? "This repo"} is not watched. Watched: ${list}.`);
  }
  if (!options.dryRun) {
    updateDevice(context.home, (device) => ({
      ...device,
      watched: device.watched.filter((item) => !sameRepo(item.repo, repo)),
    }));
  }
  return {
    data: { repo, removed: !options.dryRun, dryRun: options.dryRun },
    text: [`${options.dryRun ? "Would take" : "Took"} ${repo} off the list. Its folder stays.`],
  };
}

/** `brk watch list` */
export function watchList(context: CliContext): CommandResult {
  const watched = (readDevice(context.home)?.watched ?? []).map(({ repo, folder, account }) => ({
    repo,
    folder,
    account,
    isThere: existsSync(folder),
  }));
  return {
    data: { watched },
    text:
      watched.length > 0
        ? watched.map(
            ({ repo, folder, account, isThere }) =>
              `${repo}  ${folder}${isThere ? "" : " (gone)"}${account ? `  as @${account}` : ""}`,
          )
        : ["No repo is watched. Add this one with: brk watch add"],
  };
}
