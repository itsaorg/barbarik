// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import process from "node:process";
import type { CliContext } from "../types/index.js";
import { findVk } from "./find.js";

/** Runs a vk command that a person watches and answers, and returns its exit code. */
export const runVk = (root: string, args: string[], context: CliContext): number | null =>
  context.run([process.execPath, findVk(root, context).main, ...args], root);
