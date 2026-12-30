// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { approve } from "../cli/approve.js";
import { ExitCode } from "../cli/exit-code.js";
import { loadConfig } from "../config/load.js";
import { applyChange } from "../subagents/apply.js";
import { describeChange, planInit } from "../subagents/plan.js";
import type { CliContext, CommandResult, Confirm, GlobalOptions } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

/** `brk init`: writes the subagents for both tools and links the skills. */
export async function init(
  context: CliContext,
  options: GlobalOptions & { check?: boolean },
  confirm: Confirm,
): Promise<CommandResult> {
  const root = findRepoRoot(context.cwd);
  const { changes, kept, problems } = planInit(root, loadConfig(root).config);
  const lines = changes.map(describeChange);
  const data = {
    root,
    changes: changes.map(({ kind, path }) => ({ kind, path })),
    kept,
    problems,
  };
  const result = (applied: boolean, text: string[]): CommandResult => ({
    data: { applied, dryRun: options.dryRun, ...data },
    text,
    warnings: [...kept, ...problems],
  });

  if (options.check) {
    const ok = changes.length === 0 && problems.length === 0;
    return ok
      ? result(false, ["The subagents and skill links are up to date."])
      : {
          ...result(false, [...lines, ...(lines.length > 0 ? ["Run `brk init` to do this."] : [])]),
          exitCode: ExitCode.error,
        };
  }
  if (changes.length === 0) {
    return result(false, ["Everything is up to date. Nothing was changed."]);
  }
  if (options.dryRun) {
    return result(false, ["Would do this:", ...lines]);
  }
  if (!options.yes && context.interactive && !options.json) {
    context.stderr(`${lines.join("\n")}\n`);
  }
  if (
    !(await approve(context, options, confirm, `Make these ${String(changes.length)} changes?`))
  ) {
    return result(false, ["Nothing was changed."]);
  }
  for (const change of changes) {
    applyChange(root, change);
  }
  return result(true, [...lines, "Done. Restart Claude Code or Antigravity if it is open."]);
}
