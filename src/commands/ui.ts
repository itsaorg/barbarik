// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { readJournal } from "../runner/journal.js";
import { findService, isServiceOn } from "../service/find.js";
import type {
  CliContext,
  CommandResult,
  Confirm,
  GlobalOptions,
  PageDoor,
} from "../types/index.js";
import { isSame, makeTicket, newSecret, prove, readDoor } from "../ui/door.js";
import { isAlive } from "../util/is-alive.js";
import { isRecord } from "../util/read-json.js";
import { serviceOn } from "./service-login.js";

const HELLO_MS = 3_000;
/** A busy laptop needs a while to start the service. */
const LOOKS = 90;

const addressOf = ({ port }: PageDoor): string => `http://127.0.0.1:${String(port)}`;

/** The page of this person when it answers, and proves that it is no other program. */
async function findDoor({ home }: CliContext): Promise<PageDoor | null> {
  const door = readDoor(home);
  if (!door) {
    return null;
  }
  const question = newSecret();
  try {
    const response = await fetch(`${addressOf(door)}/api/hello/${question}`, {
      signal: AbortSignal.timeout(HELLO_MS),
      redirect: "error",
    });
    const answer = await response.json();
    const proof = isRecord(answer) ? String(answer.proof) : "";
    return isSame(proof, prove(door.secret, "hello", question)) ? door : null;
  } catch {
    return null;
  }
}

/** Starts the service that serves the page. Returns its answer when the person said no. */
async function startService(
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult | null> {
  if (!isServiceOn(context)) {
    context.progress(
      "Barbarik serves the dashboard in the background, and it does not run. It also lets your agents work on your cards, within your limits.",
    );
    const result = await serviceOn(context, options, confirm);
    return result.data.on === true ? null : result;
  }
  const service = findService(context);
  for (const [program = "", ...args] of service.start ? [service.start] : service.on) {
    const { code, stderr } = context.exec(program, args, context.home, { timeoutMs: 60_000 });
    if (code !== 0) {
      throw new CliError(`Barbarik did not start. ${stderr.trim()} See: brk service status`);
    }
  }
  return null;
}

/** `brk ui`: opens the page that the service of this device serves. */
export async function ui(
  context: CliContext,
  options: GlobalOptions & { open: boolean },
  openAddress: (address: string) => Promise<boolean>,
  confirm: Confirm,
): Promise<CommandResult> {
  const { open, dryRun } = options;
  if (dryRun) {
    return {
      data: { dryRun },
      text: ["Would show the page in your browser, and start Barbarik when it does not run."],
    };
  }
  let door = await findDoor(context);
  if (!door) {
    const { now } = readJournal(context.home);
    if (!now || !isAlive(now.pid)) {
      const refused = await startService(context, options, confirm);
      if (refused) {
        return refused;
      }
      context.progress("Barbarik starts. This takes a few seconds.");
    }
    for (let looks = 0; !door && looks < LOOKS; looks++) {
      await context.sleep(0.5);
      door = await findDoor(context);
    }
  }
  if (!door) {
    throw new CliError(
      "Barbarik does not serve the page. After an update, it starts again by itself once no agent is at work, which can take ten minutes more. Look with: brk service status",
    );
  }
  const address = `${addressOf(door)}/#ticket=${makeTicket(door.secret)}`;
  const isOpen = open && (await openAddress(address));
  return {
    data: { dryRun, isOpen, page: addressOf(door), ...(isOpen ? {} : { address }) },
    text: isOpen
      ? [`The page is open in your browser: ${addressOf(door)}`]
      : ["Open this address within a minute. It works once, and only for you:", address],
  };
}
