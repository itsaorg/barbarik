// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type { CliContext } from "../types/index.js";
import { callVk } from "../vk/call.js";

const shape = z.object({
  config: z.object({
    value: z.object({
      gitFlow: z.object({
        branches: z.object({ main: z.string().default("main"), develop: z.string() }),
      }),
    }),
  }),
});

/** The names of the two branches that pull requests go to. */
export const workBranches = (root: string, context: CliContext) =>
  callVk(root, ["info"], shape, context).data.config.value.gitFlow.branches;

/**
 * The branches that anybody with write access can push to without a pull request. An agent runs
 * with the rights of a person, so only GitHub can really refuse such a push.
 */
export function openBranches(root: string, repo: string, context: CliContext): string[] {
  const { main, develop } = workBranches(root, context);
  const ask = (address: string, jq: string) =>
    context.exec("gh", ["api", `repos/${repo}/${address}`, "--jq", jq], root);
  return [main, develop].filter((branch) => {
    const name = encodeURIComponent(branch);
    const rules = ask(`rules/branches/${name}`, '[.[].type] | join(" ")');
    if (rules.code === 0 && rules.stdout.trim().split(" ").includes("pull_request")) {
      return false;
    }
    const old = ask(`branches/${name}`, ".protected");
    // A branch that does not exist needs no lock.
    if (old.code !== 0 && !/404/.test(old.stderr)) {
      throw new CliError(`Could not read the rules of ${repo}. ${old.stderr.trim()}`);
    }
    return old.code === 0 && old.stdout.trim() !== "true";
  });
}
