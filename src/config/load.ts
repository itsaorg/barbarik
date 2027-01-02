// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { BrkConfig, LoadedConfig } from "../types/index.js";
import { isInRepo, ownVersion, PACKAGE_NAME } from "../util/own-package.js";
import { isRecord, readJson } from "../util/read-json.js";
import { isAtLeast } from "../vk/find.js";
import { configFile } from "./files.js";
import { brkConfigSchema } from "./schema.js";

const SEMVER = /^\d+\.\d+\.\d+$/;

/** Refuses when a config names a newer brk than this one. */
function checkMinVersion(raw: unknown, label: string, root?: string): void {
  const need = isRecord(raw) ? raw.minVersion : undefined;
  if (typeof need !== "string" || !SEMVER.test(need)) {
    return;
  }
  const have = ownVersion();
  if (isAtLeast(have, need)) {
    return;
  }
  const [where, flag] =
    root !== undefined && isInRepo(root)
      ? ["This repo pins", "--save-dev"]
      : ["This machine has", "--global"];
  throw new CliError(
    `${where} brk ${have}, but ${label} needs ${need} or newer. Update it with: npm install ${flag} ${PACKAGE_NAME}@latest`,
    ExitCode.blocked,
  );
}

/** Validates a raw config and names the file, the field and the reason when it is wrong. */
export function parseConfig(raw: unknown, label: string, root?: string): BrkConfig {
  // Check before strict schema parsing, so a newer config with unknown fields still explains why.
  checkMinVersion(raw, label, root);
  const result = brkConfigSchema.safeParse(raw);
  if (result.success) {
    return result.data;
  }
  const lines = result.error.issues.map((issue) => {
    const field = issue.path.map(String).join(".") || "(top level)";
    return `  ${field}: ${issue.message}`;
  });
  throw new CliError(`${label} is not valid:\n${lines.join("\n")}`);
}

/** Checks that this brk is at least the version named in `.barbarik/brk.json`, when it has one. */
export function checkRepoVersion(root: string): void {
  const file = configFile(root);
  checkMinVersion(readJson(file), file, root);
}

/** Loads `.barbarik/brk.json`, or the defaults when a repo has none. */
export function loadConfig(root: string): LoadedConfig {
  const file = configFile(root);
  const raw = readJson(file);
  return raw === undefined
    ? { config: parseConfig({}, "The default config", root), file: null }
    : { config: parseConfig(raw, file, root), file };
}
