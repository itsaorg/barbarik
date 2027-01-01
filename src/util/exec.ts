// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from "node:child_process";
import process from "node:process";
import type { Exec } from "../types/index.js";

/** Runs a program without a shell and captures its output. */
export const exec: Exec = (file, args, cwd, { input, env, timeoutMs = 60_000 } = {}) => {
  const result = spawnSync(file, args, {
    cwd,
    ...(input === undefined ? {} : { input }),
    ...(env ? { env: { ...process.env, ...env } } : {}),
    encoding: "utf8",
    windowsHide: true,
    timeout: timeoutMs,
    // A long list of cards is larger than the 1 MB that Node.js allows on its own.
    maxBuffer: 64 * 1024 * 1024,
  });
  // A program that is missing leaves this out, whatever the types of Node.js say.
  const { stdout } = result as { stdout?: string | null };
  return {
    code: result.error ? null : result.status,
    stdout: stdout ?? "",
    // Without output from the program, the reason why it did not start is all there is.
    stderr: result.stderr || (result.error?.message ?? ""),
  };
};
