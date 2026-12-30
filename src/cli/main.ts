#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { homedir } from "node:os";
import process from "node:process";
import { setTimeout } from "node:timers/promises";
import { exec } from "../util/exec.js";
import { runCli } from "./program.js";

process.exitCode = await runCli(process.argv.slice(2), {
  cwd: process.cwd(),
  env: process.env,
  platform: process.platform,
  interactive: process.stdin.isTTY && process.stderr.isTTY && !process.env.CI,
  home: homedir(),
  exec,
  sleep: (seconds) => setTimeout(seconds * 1000),
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
});
