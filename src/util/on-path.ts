// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import type { CliContext } from "../types/index.js";

/** Lists the folders on PATH, whatever the case of the variable's name. */
export function pathFolders({ env, platform }: CliContext): string[] {
  const key = Object.keys(env).find((name) => name.toUpperCase() === "PATH");
  const text = key ? (env[key] ?? "") : "";
  return text.split(platform === "win32" ? ";" : ":").filter(Boolean);
}

/** Whether a program is on PATH. */
export function isOnPath(name: string, context: CliContext): boolean {
  const endings = context.platform === "win32" ? [".exe", ".cmd", ".bat"] : [""];
  return pathFolders(context).some((folder) =>
    endings.some((ending) => existsSync(path.join(folder, name + ending))),
  );
}
