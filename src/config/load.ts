// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import type { BrkConfig, LoadedConfig } from "../types/index.js";
import { readJson } from "../util/read-json.js";
import { configFile } from "./files.js";
import { brkConfigSchema } from "./schema.js";

/** Validates a raw config and names the file, the field and the reason when it is wrong. */
export function parseConfig(raw: unknown, label: string): BrkConfig {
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

/** Loads `.barbarik/brk.json`, or the defaults when a repo has none. */
export function loadConfig(root: string): LoadedConfig {
  const file = configFile(root);
  const raw = readJson(file);
  return raw === undefined
    ? { config: parseConfig({}, "The default config"), file: null }
    : { config: parseConfig(raw, file), file };
}
