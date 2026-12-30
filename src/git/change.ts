// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type { BranchChange, CliContext } from "../types/index.js";
import { callVk } from "../vk/call.js";
import { readGit, splitNames, tryGit } from "./run.js";

const branchSchema = z.object({
  config: z.object({
    value: z.object({ gitFlow: z.object({ branches: z.object({ develop: z.string() }) }) }),
  }),
});

/**
 * Reads everything that changed since this branch left its base, also what is not committed yet.
 * Without a base, it compares with the develop branch that vk knows.
 */
export function readChange(
  root: string,
  wanted: string | undefined,
  context: CliContext,
): BranchChange {
  let names = wanted === undefined ? [] : [wanted];
  if (names.length === 0) {
    const { develop } = callVk(root, ["info"], branchSchema, context).data.config.value.gitFlow
      .branches;
    names = [`origin/${develop}`, develop];
  }
  const verify = ["rev-parse", "--verify", "--quiet", "--end-of-options"];
  const base = names.find((name) => tryGit(root, [...verify, `${name}^{commit}`], context));
  if (base === undefined) {
    throw new CliError(`There is no ${names.join(" or ")} here. Name another one with --base.`);
  }
  const start = readGit(root, ["merge-base", base, "HEAD"], context).trim();
  const list = (...args: string[]) => splitNames(readGit(root, args, context));
  return {
    base,
    text: readGit(root, ["diff", "--no-ext-diff", "--no-color", start], context),
    // Without rename detection, a moved file shows up with its old name too.
    files: list("diff", "--name-only", "--no-renames", "-z", start),
    untracked: list("ls-files", "--others", "--exclude-standard", "-z"),
  };
}
