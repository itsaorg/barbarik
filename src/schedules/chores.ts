// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { AGENTS } from "../device/agents.js";
import { readGit, tryGit } from "../git/run.js";
import { RUNNER_IDS } from "../runner/agents.js";
import { readJournal, updateJournal } from "../runner/journal.js";
import { isOffline } from "../runner/session.js";
import { askSignIns } from "../setup/sign-in.js";
import type { Chore, CliContext, Device, OwnFolder, Schedule } from "../types/index.js";
import { isOnPath } from "../util/on-path.js";
import { ownVersion, PACKAGE_NAME } from "../util/own-package.js";
import { findVk, isAtLeast } from "../vk/find.js";
import { periodOf } from "./period.js";

const versionSchema = z.object({ version: z.string() });

/** How often each chore comes up. None of them starts an agent. */
export const CHORES: Record<Chore, { title: string; every: Schedule["every"] }> = {
  "sign-ins": { title: "Check the sign-ins", every: "day" },
  "clean-up": { title: "Remove the folders of merged pull requests", every: "day" },
  updates: { title: "Look for new versions", every: "week" },
};

/** Who has to sign in again. */
function checkSignIns({ agents }: Device, context: CliContext): string[] {
  const ids = RUNNER_IDS.filter((id) => agents[id]).map((id) => AGENTS[id].vkTool);
  return askSignIns(context.home, [...ids, "gh"], context)
    .filter(({ status }) => status === "signed-out")
    .map(({ id, title }) => `${title} is not signed in. Sign in with: vk machine signin ${id}`);
}

/** Whether everything in a folder is in the pull request, and that is merged. */
function isMerged({ root, repo, path: folder, number }: OwnFolder, context: CliContext): boolean {
  const args = ["pr", "view", String(number), "--repo", repo, "--json", "state,headRefOid"];
  const jq = ["--jq", '.state + " " + .headRefOid'];
  const { code, stdout, stderr } = context.exec("gh", [...args, ...jq], root);
  if (code !== 0) {
    throw new Error(`Could not read ${repo}#${String(number)}. ${stderr.trim()}`);
  }
  return stdout.trim() === `MERGED ${readGit(folder, ["rev-parse", "HEAD"], context).trim()}`;
}

/** Whether a folder still is the worktree that Barbarik made. */
function isOurs({ root, path: folder, branch }: OwnFolder, context: CliContext): boolean {
  const same = (one: string): boolean => path.relative(one, folder) === "";
  return readGit(root, ["worktree", "list", "--porcelain"], context)
    .split("\n\n")
    .some((entry) => {
      const lines = entry.split("\n");
      const place = lines.find((line) => line.startsWith("worktree "))?.slice(9) ?? "";
      return same(path.normalize(place)) && lines.includes(`branch refs/heads/${branch}`);
    });
}

/** Removes the worktrees and branches of merged pull requests, and leaves everything else. */
function cleanUp(context: CliContext): string[] {
  const { folders, pulls, unfinished } = readJournal(context.home);
  const isUsed = (folder: OwnFolder): boolean =>
    [...pulls, ...unfinished].some((item) => item.path === folder.path);
  const gone: string[] = [];
  const notes = folders
    .filter((folder) => !isUsed(folder))
    .flatMap((folder): string[] => {
      const { root, path: place, branch, repo, number } = folder;
      if (!existsSync(place)) {
        gone.push(place);
        return [];
      }
      const kept = (why: string): string[] => [`${place} stays, because ${why}.`];
      if (!existsSync(root) || !isOurs(folder, context)) {
        return kept("somebody changed it");
      }
      if (readGit(place, ["status", "--porcelain"], context).trim() !== "") {
        return kept("it has changes that are not committed");
      }
      if (!isMerged(folder, context)) {
        return kept(`not everything in it is merged with ${repo}#${String(number)}`);
      }
      // Without --force, Git refuses when something was added meanwhile.
      if (tryGit(root, ["worktree", "remove", place], context) === null) {
        return kept("Git could not remove it");
      }
      // On Windows, Git leaves linked folders behind. Only the links go, not what they point to.
      rmSync(place, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      tryGit(root, ["branch", "--quiet", "-D", branch], context);
      context.progress(`Removed ${place}, because ${repo}#${String(number)} is merged.`);
      gone.push(place);
      return [];
    });
  if (gone.length > 0) {
    updateJournal(context.home, (journal) => ({
      folders: journal.folders.filter((item) => !gone.includes(item.path)),
    }));
  }
  return notes;
}

/** The newest version of a package on npm, or null when npm does not answer. */
async function newest(name: string): Promise<string | null> {
  const address = `https://registry.npmjs.org/${name.replace("/", "%2f")}/latest`;
  const response = await fetch(address, { signal: AbortSignal.timeout(20_000) });
  return response.ok
    ? (versionSchema.safeParse(await response.json()).data?.version ?? null)
    : null;
}

/** Which tools have a new version. A person installs it. */
async function lookForUpdates({ agents }: Device, context: CliContext): Promise<string[]> {
  const tools = [
    { title: "brk", name: PACKAGE_NAME, here: ownVersion(), id: "barbarik" },
    {
      ...{ title: "vk", name: "@itsaorg/vishwakarma", id: null },
      here: findVk(context.home, context).version,
    },
  ];
  if (agents.claude && isOnPath("claude", context)) {
    const { stdout } = context.exec("claude", ["--version"], context.home, { timeoutMs: 20_000 });
    const here = /^\d+\.\d+\.\d+/.exec(stdout.trim())?.[0];
    if (here) {
      const { title, vkTool: id } = AGENTS.claude;
      tools.push({ title, name: "@anthropic-ai/claude-code", here, id });
    }
  }
  const notes = await Promise.all(
    tools.map(async ({ title, name, here, id }) => {
      const version = await newest(name);
      const command = id ? `vk machine update ${id}` : `npm install --global ${name}@latest`;
      return version === null || isAtLeast(here, version)
        ? []
        : [`${title} ${version} is out, and this device has ${here}. Update it with: ${command}`];
    }),
  );
  return notes.flat();
}

/** Does the chores that are due. Without a network, they stay due. */
export async function doChores(device: Device, context: CliContext): Promise<void> {
  const work: Record<Chore, () => string[] | Promise<string[]>> = {
    "sign-ins": () => checkSignIns(device, context),
    "clean-up": () => cleanUp(context),
    updates: () => lookForUpdates(device, context),
  };
  const { chores } = readJournal(context.home);
  const now = new Date();
  for (const name of Object.keys(CHORES) as Chore[]) {
    const { every, title } = CHORES[name];
    const last = chores[name]?.at;
    if (last !== undefined && periodOf(every, new Date(last)) >= periodOf(every, now)) {
      continue;
    }
    let notes: string[];
    try {
      notes = await work[name]();
      for (const note of notes) {
        context.progress(note);
      }
    } catch (error) {
      if (isOffline(error)) {
        continue;
      }
      notes = [`${title} did not work: ${error instanceof Error ? error.message : String(error)}`];
    }
    const done = { at: now.toISOString(), notes };
    updateJournal(context.home, (journal) => ({ chores: { ...journal.chores, [name]: done } }));
  }
}
