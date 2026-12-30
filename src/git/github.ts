// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";

/** Git must fail when a repo is missing or private. Otherwise it waits for a password. */
export const NO_QUESTIONS = { GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };

/** The name of a repo on GitHub. It cannot start with a dash, which Git would read as an option. */
export const githubRepo = z
  .string()
  .regex(/^[A-Za-z0-9][\w-]*\/[\w.-]+$/, "Use the name on GitHub, such as acme/app.");
