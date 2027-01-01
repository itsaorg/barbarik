// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import { readDevice } from "../device/profile.js";
import { readJournal } from "../runner/journal.js";
import { isServiceOn } from "../service/find.js";
import type { CliContext, CommandResult, GlobalOptions } from "../types/index.js";
import { servePage } from "../ui/server.js";
import { pause, resume, serviceStatus } from "./service.js";

const LAST_RUNS = 50;
const LOGIN_MS = 60_000;

/** Everything that the page shows. */
function stateOf(context: CliContext, atLogin: boolean): object {
  const device = readDevice(context.home);
  return {
    status: serviceStatus(context, atLogin).data,
    limits: device?.limits ?? null,
    hours: device?.hours ?? null,
    watched: (device?.watched ?? []).map(({ repo, folder, account }) => ({
      ...{ repo, folder, account, isThere: existsSync(folder) },
    })),
    runs: readJournal(context.home).runs.slice(-LAST_RUNS).reverse(),
  };
}

/** `brk ui`: shows `brk run` in a page of this device. Its end does not stop the agents. */
export async function ui(
  context: CliContext,
  { open, dryRun }: GlobalOptions & { open: boolean },
  openAddress: (address: string) => Promise<boolean>,
): Promise<CommandResult> {
  if (dryRun) {
    return { data: { dryRun }, text: ["Would show the page in your browser."] };
  }
  const options = { yes: true, json: false, dryRun: false, verbose: false };
  // The page asks every few seconds, and this answer needs a program of the system.
  let login = { isOn: false, until: 0 };
  const atLogin = (): boolean => {
    if (Date.now() > login.until) {
      login = { isOn: isServiceOn(context), until: Date.now() + LOGIN_MS };
    }
    return login.isOn;
  };
  const server = await servePage({
    state: () => stateOf(context, atLogin()),
    pause: () => void pause(context, options),
    resume: () => void resume(context, options),
  });
  try {
    const isOpen = open && (await openAddress(server.ticketAddress()));
    context.progress(
      `${isOpen ? "The page is open in your browser. Its address" : "Open this address"}, only for you: ${server.address}`,
    );
    context.progress("End it with Ctrl+C. The agents go on.");
    const signal = context.whenStopped();
    await new Promise<void>((resolve) => {
      if (signal.aborted) {
        resolve();
      }
      signal.addEventListener("abort", () => {
        resolve();
      });
    });
  } finally {
    await server.close();
  }
  return { data: { dryRun }, text: ["The page has ended. The agents go on."] };
}
