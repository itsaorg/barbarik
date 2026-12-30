// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { configFile } from "../config/files.js";
import { loadConfig, parseConfig } from "../config/load.js";
import { SCHEMA_URL } from "../config/schema.js";
import type { CliContext, CommandResult, GlobalOptions } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

/** `brk config validate`: checks the config, or says that the defaults are used. */
export function validateConfig(context: CliContext): CommandResult {
  const { config, file } = loadConfig(findRepoRoot(context.cwd));
  return {
    data: { valid: true, file, config },
    text: [
      file ? `${file} is valid.` : "There is no .barbarik/brk.json, so the defaults are used.",
    ],
  };
}

/** `brk config init`: writes a first `.barbarik/brk.json` and never replaces one. */
export async function initConfig(
  context: CliContext,
  options: GlobalOptions,
  confirm: (message: string) => Promise<boolean>,
): Promise<CommandResult> {
  const root = findRepoRoot(context.cwd);
  const existing = loadConfig(root);
  if (existing.file) {
    return {
      data: { created: false, dryRun: options.dryRun, file: existing.file },
      text: [`${existing.file} already exists. Nothing was changed.`],
    };
  }
  const file = configFile(root);
  const config = { $schema: SCHEMA_URL, ...parseConfig({}, file) };
  const content = `${JSON.stringify(config, null, 2)}\n`;
  if (options.dryRun) {
    return {
      data: { created: false, dryRun: true, file, config },
      text: [`Would write ${file}:`, content.trimEnd()],
    };
  }
  if (!options.yes) {
    if (!context.interactive || options.json) {
      throw new CliError("Pass --yes to write the config, or --dry-run to see it.");
    }
    if (!(await confirm(`Write ${file}?`))) {
      return { data: { created: false, dryRun: false, file }, text: ["Nothing was changed."] };
    }
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content, { flag: "wx" });
  return { data: { created: true, dryRun: false, file, config }, text: [`Wrote ${file}.`] };
}
