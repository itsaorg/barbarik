// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { fileURLToPath } from "node:url";
import { isRecord, readJson } from "./read-json.js";

/** The version of this copy of Barbarik. */
export function ownVersion(): string {
  const pkg = readJson(fileURLToPath(new URL("../../package.json", import.meta.url)));
  return isRecord(pkg) && typeof pkg.version === "string" ? pkg.version : "0.0.0";
}
