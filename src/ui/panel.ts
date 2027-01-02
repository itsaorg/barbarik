// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { pause, resume, serviceStatus } from "../commands/service.js";
import { parseDevice, readDevice } from "../device/profile.js";
import { readJournal } from "../runner/journal.js";
import { readReadings } from "../runner/usage.js";
import { isServiceOn } from "../service/find.js";
import type { CliContext, CommandInfo, PageJobs, Panel } from "../types/index.js";
import { readUpdates } from "../updates/state.js";
import { ownVersion } from "../util/own-package.js";
import { newSecret, portsOf, removeDoor, writeDoor } from "./door.js";
import { historyOf } from "./history.js";
import { createJobs } from "./jobs.js";
import { readPages } from "./pages.js";
import { plansOf } from "./plans.js";
import { servePage } from "./server.js";
import { readSystem } from "./system.js";

const LAST_RUNS = 100;
const VERSION = ownVersion();
const LOGIN_MS = 60_000;

/** The folders that the page may use: the watched repos, or the home folder without any. */
function foldersOf(context: CliContext): string[] {
  const watched = (readDevice(context.home)?.watched ?? [])
    .map(({ folder }) => path.resolve(folder))
    .filter((folder) => existsSync(folder));
  return watched.length > 0 ? [...new Set(watched)] : [context.home];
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

/** Serves the page at the address of this person, until `end`. */
export async function openPanel(
  context: CliContext,
  commands: CommandInfo[],
  pagesFolder?: string,
): Promise<Panel> {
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
  const secret = newSecret();
  const server = await servePage(
    {
      jobs,
      state: () => stateOf(context, atLogin(), jobs),
      pause: () => void pause(context, options),
      resume: () => void resume(context, options),
    },
    pages,
    { ports: portsOf(context.home), secret },
  );
  writeDoor(context.home, { port: server.port, secret });
  return {
    port: server.port,
    end: async (isUpdate) => {
      try {
        await jobs.finish(isUpdate, () => {
          context.progress(
            "A command of the page still runs, and stopping it halfway could break something. Barbarik ends when it is done.",
          );
        });
      } finally {
        removeDoor(context.home);
        await jobs.stopAll();
        await server.close();
      }
    },
  };
}
