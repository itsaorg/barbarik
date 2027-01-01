#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Writes the files in `schema/` from the zod schemas in `dist/`.
 *
 * HOW TO RUN:
 *   npm run schema:build
 *
 * @module schema-build
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { boxBanner, boxDone, logOk, repoRoot } from "../lib/tool-lib.mjs";

boxBanner("📐 schema build");
const load = (file) => import(pathToFileURL(path.join(repoRoot, "dist", file)).href);
const { buildJsonSchema } = await load("config/schema.js");
const { buildScheduleSchema } = await load("schedules/schema.js");
const schemas = { brk: buildJsonSchema(), schedule: buildScheduleSchema() };
mkdirSync(path.join(repoRoot, "schema"), { recursive: true });
for (const [name, schema] of Object.entries(schemas)) {
  const file = path.join(repoRoot, "schema", `${name}.schema.json`);
  writeFileSync(file, `${JSON.stringify(schema, null, 2)}\n`);
  logOk(`Wrote ${file}`);
}
boxDone("schema build");
