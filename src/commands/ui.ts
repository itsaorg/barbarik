// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { parseDevice, readDevice } from "../device/profile.js";
import { readJournal } from "../runner/journal.js";
import { readReadings } from "../runner/usage.js";
import { isServiceOn } from "../service/find.js";
import type {
  CliContext,
  CommandInfo,
  CommandResult,
  GlobalOptions,
  PageJobs,
} from "../types/index.js";
import { historyOf } from "../ui/history.js";
import { createJobs } from "../ui/jobs.js";
import { readPages } from "../ui/pages.js";
import { plansOf } from "../ui/plans.js";
import { servePage } from "../ui/server.js";
import { readSystem } from "../ui/system.js";
import { readUpdates } from "../updates/state.js";
import { ownVersion } from "../util/own-package.js";
import { findRepoRoot } from "../util/repo-root.js";
import { pause, resume, serviceStatus } from "./service.js";

const LAST_RUNS = 100;
const VERSION = ownVersion();
const LOGIN_MS = 60_000;

/** The folders that the page may use: where `brk ui` started, and the watched repos. */
function foldersOf(context: CliContext): string[] {
  const watched = (readDevice(context.home)?.watched ?? []).map(({ folder }) => folder);
  const all = [
    ...new Set([findRepoRoot(context.cwd), ...watched.map((folder) => path.resolve(folder))]),
  ].filter((folder) => existsSync(folder));
  // GitHub knows nothing about a folder that is no repo, such as the home folder.
  const repos = all.filter((folder) => existsSync(path.join(folder, ".git")));
  return repos.length > 0 ? repos : all;
}

/** Everything that the page shows by itself. The rest comes from the commands that it runs. */
function stateOf(context: CliContext, atLogin: boolean, jobs: PageJobs): object {
  const device = readDevice(context.home);
  const folders = foldersOf(context);
  const { runs } = readJournal(context.home);
  return {
    folders,
    jobs: jobs.list(),
    status: serviceStatus(context, atLogin).data,
    device: device ?? parseDevice({}, "An empty device"),
    updates: readUpdates(context.home),
    // After an update of brk, this page still is the old one.
    isOld: ownVersion() !== VERSION,
    home: context.home,
    limits: device?.limits ?? null,
    hours: device?.hours ?? null,
    watched: (device?.watched ?? []).map(({ repo, folder, account }) => ({
      ...{ repo, folder, account, isThere: existsSync(folder) },
    })),
    runs: runs.slice(-LAST_RUNS).reverse(),
    history: historyOf(runs),
    plans: plansOf(readReadings(context.home)),
    system: readSystem([context.home, ...folders]),
  };
}

/** `brk ui`: runs `vk` and `brk` from a page of this device. Its end does not stop the agents. */
export async function ui(
  context: CliContext,
  { open, dryRun }: GlobalOptions & { open: boolean },
  openAddress: (address: string) => Promise<boolean>,
  commands: CommandInfo[],
  pagesFolder?: string,
): Promise<CommandResult> {
  if (dryRun) {
    return { data: { dryRun }, text: ["Would show the page in your browser."] };
  }
  const pages = readPages(pagesFolder);
  const options = { yes: true, json: false, dryRun: false, verbose: false };
  // The page asks every few seconds, and this answer needs a program of the system.
  let login = { isOn: false, until: 0 };
  const atLogin = (): boolean => {
    if (Date.now() > login.until) {
      login = { isOn: isServiceOn(context), until: Date.now() + LOGIN_MS };
    }
    return login.isOn;
  };
  const jobs = createJobs(context, () => foldersOf(context), commands);
  const server = await servePage(
    {
      jobs,
      state: () => stateOf(context, atLogin(), jobs),
      pause: () => void pause(context, options),
      resume: () => void resume(context, options),
    },
    pages,
  );
  try {
    const isOpen = open && (await openAddress(server.ticketAddress()));
    context.progress(
      `${isOpen ? "The page is open in your browser. Its address" : "Open this address"}, only for you: ${server.address}`,
    );
    context.progress(
      "End it with Ctrl+C. The agents go on, and commands that the page started are stopped. Only an update or an installation finishes first.",
    );
    const signal = context.whenStopped();
    await new Promise<void>((resolve) => {
      if (signal.aborted) {
        resolve();
      }
      signal.addEventListener("abort", () => {
        resolve();
      });
    });
    await jobs.finishInstalls(() => {
      context.progress(
        "An update or an installation still runs, and stopping it halfway could break an app. The page ends when it is done. To leave at once, press Ctrl+C again.",
      );
    });
  } finally {
    await jobs.stopAll();
    await server.close();
  }
  return { data: { dryRun }, text: ["The page has ended. The agents go on."] };
}
