// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isRecord, readJson } from "./read-json.js";

/** The name on npm. */
export const PACKAGE_NAME = "@itsaorg/barbarik";

/** The folder of this copy of Barbarik. */
export const ownRoot = realpathSync(fileURLToPath(new URL("../..", import.meta.url)));

/** Whether this copy of Barbarik lives inside the `node_modules` of a repo. */
export function isInRepo(root: string): boolean {
  return (
    existsSync(root) && ownRoot.startsWith(path.join(realpathSync(root), "node_modules") + path.sep)
  );
}

/** The version of this copy of Barbarik. */
export function ownVersion(): string {
  const pkg = readJson(fileURLToPath(new URL("../../package.json", import.meta.url)));
  return isRecord(pkg) && typeof pkg.version === "string" ? pkg.version : "0.0.0";
}
