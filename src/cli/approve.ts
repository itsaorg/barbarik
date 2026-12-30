// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { CliContext, Confirm, GlobalOptions } from "../types/index.js";
import { CliError } from "./cli-error.js";

/** Whether to go ahead: yes with `--yes`, else it asks a person, else it stops with an error. */
export async function approve(
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
  question: string,
): Promise<boolean> {
  if (options.yes) {
    return true;
  }
  if (!context.interactive || options.json) {
    throw new CliError("Pass --yes to go ahead, or --dry-run to see what would change.");
  }
  return confirm(question);
}
