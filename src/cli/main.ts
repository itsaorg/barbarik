#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import process from "node:process";
import { findLocalInstall } from "../handoff/find-local.js";
import { HANDOFF_ENV, runLocal } from "../handoff/run-local.js";
import { ownRoot } from "../util/own-package.js";
import { systemContext } from "./context.js";
import { runCli } from "./program.js";

const args = process.argv.slice(2);
const handedOff = process.env[HANDOFF_ENV] !== undefined;
// Commands started from here may run in another repo, which has its own pinned copy.
Reflect.deleteProperty(process.env, HANDOFF_ENV);

const local = handedOff ? null : findLocalInstall(process.cwd(), ownRoot);
process.exitCode = local ? runLocal(local, args, process.env) : await runCli(args, systemContext());
