// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll } from "vitest";
import type { CliContext } from "../src/types/index.js";

const folders: string[] = [];

// Also runs when a test fails. The check in global-setup.ts finds what slips through.
afterAll(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

/**
 * Creates a temp folder with the given files, and removes it after the tests of the file.
 * Objects are written as JSON. `native` also expands Windows short names such as `RUNNER~1`.
 */
export function tempTree(files: Record<string, unknown> = {}): string {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "brk-")));
  folders.push(root);
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
  }
  return root;
}

/** The files of a vk that answers with the given script, below a `node_modules` folder. */
export function fakeVk(script: string, version = "0.6.0", modules = "node_modules") {
  const folder = `${modules}/@itsaorg/vishwakarma`;
  return {
    [`${folder}/package.json`]: { version, type: "module", bin: { vk: "main.js" } },
    [`${folder}/main.js`]: script,
  };
}

/** A context that records what a command prints. */
export function fakeContext(
  overrides: Partial<CliContext> = {},
): CliContext & { out: () => string; err: () => string } {
  let out = "";
  let err = "";
  return {
    cwd: tempTree(),
    env: { PATH: "" },
    platform: process.platform,
    interactive: false,
    home: tempTree(),
    ownModules: "nowhere",
    exec: () => ({ code: null, stdout: "", stderr: "no programs in tests" }),
    run: () => null,
    launch: () =>
      Promise.resolve({ code: null, stdout: "", stderr: "no programs in tests", stopped: null }),
    sleep: () => Promise.resolve(),
    whenStopped: () => new AbortController().signal,
    stdout: (text) => {
      out += text;
    },
    stderr: (text) => {
      err += text;
    },
    progress: (text) => {
      err += `${text}\n`;
    },
    ...overrides,
    out: () => out,
    err: () => err,
  };
}
