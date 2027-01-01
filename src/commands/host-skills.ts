// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { approve } from "../cli/approve.js";
import { deviceSkills } from "../skills/packaged.js";
import { isOurs, readText } from "../subagents/plan.js";
import type { CliContext, CommandResult, Confirm, GlobalOptions } from "../types/index.js";

/** Where each tool looks for the skills of a person. */
const FOLDERS = [".claude/skills", ".gemini/config/skills"];

/** `brk host skills`: installs the skills that work in every folder, for both tools. */
export async function hostSkills(
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const files = FOLDERS.flatMap((folder) =>
    deviceSkills().map(({ name, content }) => {
      const file = path.join(context.home, folder, name, "SKILL.md");
      const current = readText(file);
      return { file, content, current, own: current !== null && !isOurs(current) };
    }),
  );
  const changes = files.filter(({ own, current, content }) => !own && current !== content);
  const kept = files
    .filter(({ own }) => own)
    .map(({ file }) => `${file} is your own, so it stays as it is.`);
  const lines = changes.map(({ file }) => `Write ${file}`);
  const result = (applied: boolean, text: string[]): CommandResult => ({
    data: { applied, dryRun: options.dryRun, files: changes.map(({ file }) => file), kept },
    text,
    warnings: kept,
  });
  if (changes.length === 0) {
    return result(false, ["The skills of this device are up to date."]);
  }
  if (options.dryRun) {
    return result(false, ["Would do this:", ...lines]);
  }
  if (!options.yes && context.interactive && !options.json) {
    context.stderr(`${lines.join("\n")}\n`);
  }
  if (!(await approve(context, options, confirm, `Write these ${String(changes.length)} files?`))) {
    return result(false, ["Nothing was changed."]);
  }
  for (const { file, content } of changes) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return result(true, [...lines, "Done. Restart Claude Code or Antigravity if it is open."]);
}
