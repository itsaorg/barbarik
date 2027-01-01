// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { approve } from "../cli/approve.js";
import { ExitCode } from "../cli/exit-code.js";
import type { CliContext, CommandResult, Confirm, GlobalOptions } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";
import { callVk } from "../vk/call.js";

const HOUR = 3_600_000;
const shape = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      status: z.string(),
      parts: z.array(z.object({ name: z.string(), status: z.string(), detail: z.string() })),
      notes: z.array(z.string()).default([]),
    }),
  ),
});

/** `brk host setup`: lets vk install the tools of this machine. Barbarik installs nothing itself. */
export async function hostSetup(
  tools: string[],
  context: CliContext,
  options: GlobalOptions & { profile?: string },
  confirm: Confirm,
): Promise<CommandResult> {
  const root = findRepoRoot(context.cwd);
  const profile = options.profile ? ["--profile", options.profile] : [];
  const args = ["machine", "install", ...tools, ...profile];
  const describe = ({ results }: z.infer<typeof shape>) =>
    results.map(({ id, status, parts }) => {
      const failed = parts.find((part) => part.status === "failed");
      return `${id.padEnd(20)} ${status}${failed ? `: ${failed.detail}` : ""}`;
    });
  const plan = callVk(root, [...args, "--dry-run"], shape, context, { timeoutMs: HOUR / 6 });
  const planned = plan.data.results.filter(({ status }) => status === "planned");
  const result = (
    { data, warnings }: Pick<typeof plan, "data" | "warnings">,
    text: string[],
    exitCode: 0 | 1 = ExitCode.success,
  ): CommandResult => ({
    data: { results: data.results, dryRun: options.dryRun },
    text,
    warnings,
    exitCode,
  });
  if (options.dryRun || planned.length === 0) {
    const last = planned.length === 0 ? ["Nothing to install."] : [];
    return result(plan, [...describe(plan.data), ...last]);
  }
  const names = planned.map(({ id }) => id).join(", ");
  if (!(await approve(context, options, confirm, `Let vk install ${names}?`))) {
    return result(plan, ["Nothing was changed."]);
  }
  context.progress(`vk installs ${names}. This can take a while.`);
  const done = callVk(root, [...args, "--yes"], shape, context, {
    timeoutMs: 2 * HOUR,
    allowPartial: true,
  });
  const notes = done.data.results.flatMap((item) => item.notes);
  return result(
    done,
    [...describe(done.data), ...notes],
    done.ok ? ExitCode.success : ExitCode.error,
  );
}
