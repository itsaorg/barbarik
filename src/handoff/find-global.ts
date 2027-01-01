// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, LocalInstall } from "../types/index.js";
import { PACKAGE_NAME } from "../util/own-package.js";
import { isRecord, readJson } from "../util/read-json.js";
import { globalModules } from "../vk/find.js";

/** Finds the global copy of Barbarik. The copy of a repo goes away with the repo. */
export function findGlobal(context: CliContext): LocalInstall {
  for (const modules of globalModules(context)) {
    const root = path.join(modules, ...PACKAGE_NAME.split("/"));
    const pkg = readJson(path.join(root, "package.json"));
    const bin = isRecord(pkg) && isRecord(pkg.bin) ? pkg.bin.brk : undefined;
    if (isRecord(pkg) && typeof bin === "string" && typeof pkg.version === "string") {
      const main = path.resolve(root, bin);
      if (existsSync(main)) {
        return { root, main, version: pkg.version };
      }
    }
  }
  throw new CliError(
    `Barbarik is not installed for all folders. Run: npm install --global ${PACKAGE_NAME}`,
  );
}
