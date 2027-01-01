// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Node.js and Claude Code keep files of their own in the temp folder.
const ALLOWED = ["node-compile-cache", "claude"];

/** Gives a test run one temp folder, and fails the run when a test leaves something in it. */
export default function setup(): () => void {
  const folder = realpathSync.native(mkdtempSync(path.join(tmpdir(), "brk-tests-")));
  for (const name of ["TMPDIR", "TEMP", "TMP"]) {
    process.env[name] = folder;
  }
  // A Git hook sets these for its own repo. The repos of the tests must not see them.
  for (const name of Object.keys(process.env).filter((key) => key.startsWith("GIT_"))) {
    Reflect.deleteProperty(process.env, name);
  }
  return () => {
    const left = readdirSync(folder).filter((name) => !ALLOWED.includes(name));
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    if (left.length > 0) {
      console.error(`The tests did not clean up: ${left.join(", ")}`);
      process.exitCode = 1;
    }
  };
}
