// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { approve } from "../cli/approve.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type {
  CliContext,
  CommandResult,
  Confirm,
  GlobalOptions,
  Workspace,
} from "../types/index.js";
import { findWorkspace, readList, saveList } from "../workspace/list.js";
import { cloneRepo, fetchRepo, placeOf, repoState } from "../workspace/repos.js";

const plural = (count: number, word: string) => `${String(count)} ${word}${count === 1 ? "" : "s"}`;

/** Finds the workspace, or starts one in this folder from a list. */
async function openWorkspace(
  from: string | undefined,
  context: CliContext,
): Promise<{ root: string; list: Workspace; isNew: boolean }> {
  const found = findWorkspace(context.cwd);
  if (from === undefined) {
    if (!found) {
      throw new CliError(
        "This folder has no workspace yet. Name a list with --from <file or address>.",
      );
    }
    return { ...found, isNew: false };
  }
  const list = await readList(from, context.cwd);
  if (found && JSON.stringify(found.list) !== JSON.stringify(list)) {
    throw new CliError(
      `${path.join(found.root, ".barbarik", "workspace.json")} has another list. Edit that file, or start in another folder.`,
    );
  }
  return found
    ? { ...found, isNew: false }
    : { root: path.resolve(context.cwd), list, isNew: true };
}

/** `brk ws:bootstrap`: clones every repo of the list that is missing, and touches no other. */
export async function workspaceBootstrap(
  context: CliContext,
  options: GlobalOptions & { from?: string },
  confirm: Confirm,
): Promise<CommandResult> {
  const { root, list, isNew } = await openWorkspace(options.from, context);
  const places = list.repos.map((repo) => ({ repo, place: placeOf(root, repo, context) }));
  const missing = places.filter(({ place }) => place.state === "missing");
  const blocked = places.flatMap(({ repo, place }) =>
    place.state === "blocked" ? [`${repo.path} was left alone, because ${place.reason}.`] : [],
  );
  const present = places.length - missing.length - blocked.length;
  const results: { path: string; repo: string; state: string; error?: string }[] = places.map(
    ({ repo, place }) => ({ path: repo.path, repo: repo.repo, state: place.state }),
  );
  const finish = (text: string[], failed: boolean): CommandResult => ({
    data: { name: list.name, root, repos: results, dryRun: options.dryRun },
    text: [...text, `${plural(present, "repo")} already here.`],
    warnings: blocked,
    ...(failed || blocked.length > 0 ? { exitCode: ExitCode.error } : {}),
  });
  const names = missing.map(({ repo }) => `  ${repo.path} from ${repo.repo}`);
  if (options.dryRun) {
    return finish(
      missing.length > 0 ? [`Would clone into ${root}:`, ...names] : ["Nothing to clone."],
      false,
    );
  }
  if (missing.length === 0 && !isNew) {
    return finish(["Nothing to clone."], false);
  }
  if (!options.yes && context.interactive && !options.json) {
    context.stderr(`${names.join("\n")}\n`);
  }
  if (
    !(await approve(
      context,
      options,
      confirm,
      `Clone ${plural(missing.length, "repo")} into ${root}?`,
    ))
  ) {
    return finish(["Nothing was changed."], false);
  }
  if (isNew) {
    saveList(root, list);
  }
  const text: string[] = [];
  for (const { repo } of missing) {
    context.stderr(`Cloning ${repo.repo}\n`);
    const error = cloneRepo(root, repo, context);
    const result = results.find((item) => item.path === repo.path);
    if (result) {
      result.state = error === null ? "cloned" : "failed";
      if (error !== null) {
        result.error = error;
      }
    }
    text.push(
      error === null
        ? `Cloned ${repo.path}.`
        : `Could not clone ${repo.path}: ${error.split("\n")[0] ?? ""}`,
    );
  }
  return finish(
    text,
    results.some(({ state }) => state === "failed"),
  );
}

/** `brk ws:status`: branch, uncommitted work and distance from the remote for each repo. */
export function workspaceStatus(
  context: CliContext,
  options: GlobalOptions & { fetch?: boolean },
): CommandResult {
  const found = findWorkspace(context.cwd);
  if (!found) {
    throw new CliError(
      "This folder has no workspace yet. Start one with: brk ws:bootstrap --from <list>",
    );
  }
  const { root, list } = found;
  const warnings: string[] = [];
  const width = Math.max(...list.repos.map((repo) => repo.path.length));
  const text: string[] = [];
  const repos = list.repos.map((repo) => {
    const place = placeOf(root, repo, context);
    const say = (words: string) => text.push(`${repo.path.padEnd(width)}  ${words}`);
    if (place.state !== "present") {
      say(place.state === "missing" ? "missing" : `left alone, because ${place.reason}`);
      return { path: repo.path, repo: repo.repo, ...place };
    }
    const folder = path.join(root, repo.path);
    const failure = options.fetch && !options.dryRun ? fetchRepo(folder, context) : null;
    if (failure !== null) {
      warnings.push(`Could not ask GitHub about ${repo.path}: ${failure}`);
    }
    const state = repoState(folder, context);
    if ("error" in state) {
      say(`Git failed: ${state.error}`);
      return { path: repo.path, repo: repo.repo, state: "failed", ...state };
    }
    const { branch, uncommitted, ahead, behind } = state;
    const distance =
      ahead === null || behind === null
        ? "not on the remote"
        : ahead + behind === 0
          ? "up to date"
          : [ahead && `${String(ahead)} ahead`, behind && `${String(behind)} behind`]
              .filter(Boolean)
              .join(", ");
    const work = uncommitted === 0 ? "clean" : `${plural(uncommitted, "file")} not committed`;
    say(`${branch ?? "no branch"}  ${work}, ${distance}`);
    return { path: repo.path, repo: repo.repo, ...place, ...state };
  });
  if (!options.fetch) {
    text.push("The distance is from the last fetch. Ask GitHub again with --fetch.");
  }
  return {
    data: { name: list.name, root, repos, fetched: Boolean(options.fetch) && !options.dryRun },
    text,
    warnings,
  };
}
