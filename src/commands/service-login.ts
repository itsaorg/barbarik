// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { approve } from "../cli/approve.js";
import { CliError } from "../cli/cli-error.js";
import { readDevice } from "../device/profile.js";
import { readJournal } from "../runner/journal.js";
import { askToStop } from "../runner/only-one.js";
import { findService, isServiceOn } from "../service/find.js";
import type {
  CliContext,
  CommandResult,
  Confirm,
  GlobalOptions,
  LoginService,
} from "../types/index.js";
import { isAlive } from "../util/is-alive.js";

const show = (command: string[]): string =>
  command.map((word) => (word.includes(" ") ? `"${word}"` : word)).join(" ");

/** Runs one command of the system, or says why it did not work. */
function call([program = "", ...args]: string[], context: CliContext): string | null {
  const { code, stdout, stderr } = context.exec(program, args, context.home, { timeoutMs: 60_000 });
  return code === 0
    ? null
    : `${show([program, ...args])} failed: ${stderr.trim() || stdout.trim() || `exit code ${String(code)}`}`;
}

/** Writes the file, and lets the system read it. */
function register(service: LoginService, text: string, context: CliContext): string | null {
  mkdirSync(path.dirname(service.file), { recursive: true });
  writeFileSync(service.file, text, { encoding: service.encoding, mode: 0o600 });
  return service.on.map((command) => call(command, context)).find((why) => why !== null) ?? null;
}

/** `brk service on`: starts Barbarik at every login, and now. */
export async function serviceOn(
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const isWatching = (readDevice(context.home)?.watched.length ?? 0) > 0;
  const service = findService(context);
  const answer = (on: boolean, text: string[], warnings: string[] = []): CommandResult => ({
    data: { on, dryRun: options.dryRun, file: service.file, title: service.title },
    text,
    warnings,
  });
  if (options.dryRun) {
    return answer(false, [
      `Would write ${service.file}:`,
      "",
      service.text.replace("\uFEFF", "").replaceAll("\r", ""),
      "Would run:",
      ...[...service.on, ...(service.start ? [service.start] : [])].map(
        (command) => `  ${show(command)}`,
      ),
    ]);
  }
  const question = `Start Barbarik at every login, with ${service.title}?`;
  if (!(await approve(context, options, confirm, question))) {
    return answer(false, ["Nothing was changed."]);
  }
  const before = isServiceOn(context);
  let problem = register(service, service.text, context);
  if (problem !== null && service.otherText !== undefined) {
    problem = register(service, service.otherText, context);
  }
  if (problem !== null) {
    if (!before) {
      rmSync(service.file, { force: true });
    }
    throw new CliError(problem);
  }
  const late = service.start ? call(service.start, context) : null;
  return answer(
    true,
    [
      `Barbarik starts at every login, with ${service.title}. Look at it with: brk service status`,
      ...(isWatching
        ? []
        : ["No repo is watched yet, so it only looks for updates. Add one with: brk watch add"]),
    ],
    late === null ? [] : [`It starts at the next login, but not now. ${late}`],
  );
}

/** `brk service off`: takes everything away that `on` added, and stops what it started. */
export async function serviceOff(
  context: CliContext,
  { dryRun }: GlobalOptions,
): Promise<CommandResult> {
  const service = findService(context);
  const wasOn = isServiceOn(context);
  if (dryRun) {
    return {
      data: { on: wasOn, dryRun, file: service.file, title: service.title },
      text: wasOn
        ? [
            "Would run:",
            ...service.off.map((command) => `  ${show(command)}`),
            `Would delete ${service.file}`,
          ]
        : ["Barbarik does not start at the login."],
    };
  }
  if (wasOn) {
    const problem = service.off.map((command) => call(command, context)).find(Boolean);
    if (problem) {
      throw new CliError(problem);
    }
  }
  rmSync(service.file, { force: true });
  if (wasOn && service.after) {
    call(service.after, context);
  }
  // A brk run in a terminal belongs to the person, so that one goes on.
  const { now } = readJournal(context.home);
  const isOurs = now?.background === true && isAlive(now.pid);
  const isEnded = !isOurs || (await askToStop(context.home));
  return {
    data: { on: false, dryRun, file: service.file, title: service.title, stopped: isOurs },
    text: [
      wasOn
        ? "Barbarik no longer starts at the login. Your answers and the log stay."
        : "Barbarik did not start at the login.",
    ],
    warnings: isEnded ? [] : ["It still ends its work. See: brk service status"],
  };
}
