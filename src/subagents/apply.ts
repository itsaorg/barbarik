// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { lstatSync, mkdirSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { InitChange } from "../types/index.js";

/**
 * Links a folder. Windows gets a junction, which needs no admin rights and no Developer Mode but
 * only takes a full path. Other systems get a relative link, which survives a move of the repo.
 */
export function linkFolder(link: string, target: string): void {
  if (process.platform === "win32") {
    symlinkSync(target, link, "junction");
  } else {
    symlinkSync(path.relative(path.dirname(link), target), link, "dir");
  }
}

/** Makes one planned change in a repo. */
export function applyChange(root: string, change: InitChange): void {
  const file = path.join(root, change.path);
  if (change.kind === "write") {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, change.content);
    return;
  }
  // Only ever removes the link itself, never the folder behind it.
  if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) {
    unlinkSync(file);
  }
  if (change.kind === "link") {
    mkdirSync(path.dirname(file), { recursive: true });
    linkFolder(file, path.join(root, change.target));
  }
}
