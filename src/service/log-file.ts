// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import path from "node:path";
import { BRK_FOLDER } from "../config/files.js";
import type { CliContext } from "../types/index.js";

const MOST_BYTES = 1_000_000;

/** Where the background writes what a terminal would show. */
export const logFile = (home: string): string => path.join(home, BRK_FOLDER, "service.log");

/** Nobody sees the output of a program in the background, so this writes it into a file. */
export function withLog(context: CliContext): CliContext {
  const file = logFile(context.home);
  mkdirSync(path.dirname(file), { recursive: true });
  const write = (text: string): void => {
    if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MOST_BYTES) {
      renameSync(file, `${file}.old`);
    }
    const time = new Date().toLocaleString("sv-SE");
    appendFileSync(file, `${time}  ${text.trimEnd()}\n`, { mode: 0o600 });
  };
  return {
    ...context,
    progress: (text) => {
      write(text);
      context.progress(text);
    },
  };
}
