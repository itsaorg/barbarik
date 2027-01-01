// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import type { CliContext } from "../types/index.js";

/** Git must fail when a repo is missing or private. Otherwise it waits for a password. */
export const NO_QUESTIONS = { GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };

/** The name of a repo on GitHub. It cannot start with a dash, which Git would read as an option. */
export const githubRepo = z
  .string()
  .regex(/^[A-Za-z0-9][\w-]*\/[\w.-]+$/, "Use the name on GitHub, such as acme/app.");

/** GitHub ignores the case of a name. */
export const sameRepo = (one: string, other: string): boolean =>
  one.toLowerCase() === other.toLowerCase();

/** The login that `gh` uses here, or null. Barbarik stops when it changes later. */
export function signedInAs(root: string, context: CliContext): string | null {
  const { code, stdout } = context.exec("gh", ["api", "user", "--jq", ".login"], root);
  const login = stdout.trim();
  return code === 0 && /^[A-Za-z0-9][\w-]*$/.test(login) ? login : null;
}
