// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isRecord, readJson } from "./read-json.js";

/** The name on npm. */
export const PACKAGE_NAME = "@itsaorg/barbarik";

/** The folder of this copy of Barbarik. */
export const ownRoot = realpathSync(fileURLToPath(new URL("../..", import.meta.url)));

/** The version of this copy of Barbarik. */
export function ownVersion(): string {
  const pkg = readJson(fileURLToPath(new URL("../../package.json", import.meta.url)));
  return isRecord(pkg) && typeof pkg.version === "string" ? pkg.version : "0.0.0";
}
