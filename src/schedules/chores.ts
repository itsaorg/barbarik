// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { AGENTS } from "../device/agents.js";
import { readGit, tryGit } from "../git/run.js";
import { RUNNER_IDS } from "../runner/agents.js";
import { readJournal, updateJournal } from "../runner/journal.js";
import { isOffline } from "../runner/session.js";
import { askSignIns } from "../setup/sign-in.js";
import type { Chore, CliContext, Device, OwnFolder, Schedule } from "../types/index.js";
import { checkUpdates, tellUpdates } from "../updates/check.js";
import { periodOf } from "./period.js";

/** How often each chore comes up. None of them starts an agent. */
export const CHORES: Record<Chore, { title: string; every: Schedule["every"] }> = {
  "sign-ins": { title: "Check the sign-ins", every: "day" },
  "clean-up": { title: "Remove the folders of merged pull requests", every: "day" },
  updates: { title: "Look for new versions", every: "day" },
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

/** Looks for newer versions, and tells the person. Nothing is installed here. */
async function lookForUpdates(context: CliContext): Promise<string[]> {
  await checkUpdates(context);
  return [];
}

const HOUR_MS = 60 * 60_000;

/** Whether a chore is due. Updates are also looked for when Barbarik starts, as at the login. */
function isDue(name: Chore, last: string | undefined, { updates }: Device, isStart: boolean) {
  if (name === "updates" && updates === "off") {
    return false;
  }
  const now = new Date();
  const every = name === "updates" && updates !== "off" ? updates : CHORES[name].every;
  return (
    last === undefined ||
    periodOf(every, new Date(last)) < periodOf(every, now) ||
    (name === "updates" && isStart && now.getTime() - new Date(last).getTime() > HOUR_MS)
  );
}

/** Does the chores that are due. Without a network, they stay due. */
export async function doChores(
  device: Device,
  context: CliContext,
  isStart = false,
): Promise<void> {
  const work: Record<Chore, () => string[] | Promise<string[]>> = {
    "sign-ins": () => checkSignIns(device, context),
    "clean-up": () => cleanUp(context),
    updates: () => lookForUpdates(context),
  };
  const { chores } = readJournal(context.home);
  const now = new Date();
  for (const name of Object.keys(CHORES) as Chore[]) {
    const { title } = CHORES[name];
    if (!isDue(name, chores[name]?.at, device, isStart)) {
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
  if (device.updates !== "off") {
    tellUpdates(context);
  }
}
