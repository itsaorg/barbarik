#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { homedir } from "node:os";
import path from "node:path";
import process from "node:process";
import { setTimeout } from "node:timers/promises";
import { findLocalInstall } from "../handoff/find-local.js";
import { HANDOFF_ENV, runLocal } from "../handoff/run-local.js";
import { exec } from "../util/exec.js";
import { launch } from "../util/launch.js";
import { ownRoot } from "../util/own-package.js";
import { run } from "../util/run.js";
import { whenStopped } from "../util/when-stopped.js";
import { runCli } from "./program.js";

/** Node.js leaves `isTTY` out when there is no terminal, whatever its types say. */
const isTerminal = ({ isTTY }: { isTTY?: boolean }): boolean => isTTY ?? false;

const args = process.argv.slice(2);
const handedOff = process.env[HANDOFF_ENV] !== undefined;
// Commands started from here may run in another repo, which has its own pinned copy.
Reflect.deleteProperty(process.env, HANDOFF_ENV);

const local = handedOff ? null : findLocalInstall(process.cwd(), ownRoot);
process.exitCode = local
  ? runLocal(local, args, process.env)
  : await runCli(args, {
      cwd: process.cwd(),
      env: process.env,
      platform: process.platform,
      interactive: isTerminal(process.stdin) && isTerminal(process.stderr) && !process.env.CI,
      terminal: isTerminal(process.stderr) && !process.env.CI,
      progress: (text) => process.stderr.write(`${text}\n`),
      home: homedir(),
      ownModules: path.join(ownRoot, "node_modules"),
      exec,
      run,
      launch,
      sleep: (seconds, signal) =>
        // An early end is no error here.
        setTimeout(seconds * 1000, undefined, signal ? { signal } : {}).catch(() => undefined),
      whenStopped,
      stdout: (text) => process.stdout.write(text),
      stderr: (text) => process.stderr.write(text),
    });
