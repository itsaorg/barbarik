// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Public entry of Barbarik: the config, its schema, and the types for add-ons.
 *
 * @packageDocumentation
 */
export { loadConfig, parseConfig } from "./config/load.js";
export { brkConfigSchema, buildJsonSchema, SCHEMA_URL } from "./config/schema.js";
export type {
  AddOn,
  BrkConfig,
  LoadedConfig,
  ModelName,
  RunRecord,
  SubagentName,
} from "./types/index.js";
