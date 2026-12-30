// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";

/** The folder for everything Barbarik keeps in a repo, except skills and subagents. */
export const BRK_FOLDER = ".barbarik";

/** The config of a repo. */
export function configFile(root: string): string {
  return path.join(root, BRK_FOLDER, "brk.json");
}
