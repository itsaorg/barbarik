// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { approve } from "../cli/approve.js";
import { CliError } from "../cli/cli-error.js";
import { githubRepo } from "../git/github.js";
import { checkPack, installPack, isComplete, removePack } from "../packs/apply.js";
import { fetchPack } from "../packs/fetch.js";
import { readPacks } from "../packs/state.js";
import type {
  CliContext,
  CommandResult,
  Confirm,
  GlobalOptions,
  InstalledPack,
  Pack,
} from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

const TRUST = "A pack tells your agents what to do, so only add one that you trust.";
const names = ({ skills, subagents }: Pack): string =>
  [
    skills.length > 0 ? `skills ${skills.join(", ")}` : "",
    subagents.length > 0 ? `subagents ${subagents.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join(" and ");

/** Finds an installed pack. Names on GitHub do not depend on upper and lower case. */
function findPack(packs: InstalledPack[], repo: string): InstalledPack {
  const pack = packs.find((item) => item.repo.toLowerCase() === repo.toLowerCase());
  if (!pack) {
    const known = packs.map((item) => item.repo).join(", ");
    throw new CliError(
      `${repo} is not installed here. ${known ? `Installed: ${known}.` : ""}`.trim(),
    );
  }
  return pack;
}

/** `brk pro add`: installs a pack from a repo on GitHub, private or public. */
export async function proAdd(
  repo: string,
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const name = githubRepo.safeParse(repo);
  if (!name.success) {
    throw new CliError(name.error.issues[0]?.message ?? "Use the name on GitHub.");
  }
  const root = findRepoRoot(context.cwd);
  if (readPacks(root).some((pack) => pack.repo.toLowerCase() === repo.toLowerCase())) {
    throw new CliError(`${repo} is already here. Get its newest version with: brk pro update`);
  }
  const pack = fetchPack(repo, context);
  checkPack(root, pack, undefined);
  const { commit, skills, subagents } = pack;
  const data = { repo, commit, skills, subagents, dryRun: options.dryRun };
  if (options.dryRun) {
    return { data: { ...data, added: false }, text: [`Would add ${names(pack)} from ${repo}.`] };
  }
  if (!options.yes && context.interactive && !options.json) {
    context.stderr(`${TRUST}\n`);
  }
  if (!(await approve(context, options, confirm, `Add ${names(pack)} from ${repo}?`))) {
    return { data: { ...data, added: false }, text: ["Nothing was changed."] };
  }
  installPack(root, pack, context);
  return {
    data: { ...data, added: true },
    text: [`Added ${names(pack)} from ${repo}. Git ignores these files.`],
  };
}

/** `brk pro update`: gets the newest version of one pack, or of all. */
export async function proUpdate(
  repo: string | undefined,
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const root = findRepoRoot(context.cwd);
  const packs = readPacks(root);
  const chosen = repo === undefined ? packs : [findPack(packs, repo)];
  const fresh = chosen
    .map((old) => ({ old, pack: fetchPack(old.repo, context) }))
    .filter(({ old, pack }) => old.commit !== pack.commit || !isComplete(root, old));
  for (const { old, pack } of fresh) {
    checkPack(root, pack, old);
  }
  const lines = fresh.map(({ pack }) => `${pack.repo} at ${pack.commit.slice(0, 7)}`);
  const result = (updated: boolean, text: string[]): CommandResult => ({
    data: {
      packs: fresh.map(({ old, pack }) => ({ repo: pack.repo, from: old.commit, to: pack.commit })),
      updated,
      dryRun: options.dryRun,
    },
    text,
  });
  if (fresh.length === 0) {
    return result(false, [
      packs.length === 0 ? "No pack is installed." : "Every pack is up to date.",
    ]);
  }
  if (options.dryRun) {
    return result(false, ["Would update:", ...lines]);
  }
  if (!(await approve(context, options, confirm, `Update ${lines.join(" and ")}?`))) {
    return result(false, ["Nothing was changed."]);
  }
  for (const { pack } of fresh) {
    installPack(root, pack, context);
  }
  return result(true, ["Updated:", ...lines]);
}

/** `brk pro remove`: takes a pack out again and leaves no trace of it. */
export async function proRemove(
  repo: string,
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const root = findRepoRoot(context.cwd);
  const pack = findPack(readPacks(root), repo);
  const files = Object.keys(pack.files);
  const result = (removed: boolean, text: string[]): CommandResult => ({
    data: { repo: pack.repo, files, removed, dryRun: options.dryRun },
    text,
  });
  if (options.dryRun) {
    return result(false, ["Would delete:", ...files]);
  }
  const count = `${String(files.length)} files of ${pack.repo}`;
  if (!(await approve(context, options, confirm, `Delete the ${count}?`))) {
    return result(false, ["Nothing was changed."]);
  }
  removePack(root, pack, context);
  return result(true, [`Deleted the ${count}.`]);
}
