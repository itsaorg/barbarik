// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import process from "node:process";
import { CliError } from "../cli/cli-error.js";
import { findGlobal } from "../handoff/find-global.js";
import type { CliContext, LoginService } from "../types/index.js";
import { linuxService } from "./linux.js";
import { macosService } from "./macos.js";
import { windowsService } from "./windows.js";

const SYSTEMS: Partial<
  Record<NodeJS.Platform, (command: string[], context: CliContext) => LoginService>
> = { win32: windowsService, linux: linuxService, darwin: macosService };

/** How this system starts a program at the login. */
export function findService(context: CliContext): LoginService {
  const make = SYSTEMS[context.platform];
  if (!make) {
    throw new CliError(`brk does not know how to start at the login on ${context.platform}.`);
  }
  return make([process.execPath, findGlobal(context).main, "run", "--background"], context);
}

/** Whether Barbarik starts at the login. */
export function isServiceOn(context: CliContext): boolean {
  try {
    const [program = "", ...args] = findService(context).ask;
    return context.exec(program, args, context.home, { timeoutMs: 20_000 }).code === 0;
  } catch {
    return false;
  }
}
