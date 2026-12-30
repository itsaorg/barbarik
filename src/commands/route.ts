// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { loadConfig } from "../config/load.js";
import { routeTask } from "../models/route.js";
import { scoutRepo } from "../models/scout.js";
import type { CliContext, CommandResult, Route, SubagentName } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

/** One line for each model that was passed over. */
const describeSkipped = ({ skipped }: Route): string[] =>
  skipped.map(({ model, reason }) => `Skipped ${model}: ${reason}.`);

/** `brk route`: which model a subagent uses for a task, and why. */
export async function route(
  name: string,
  { file = [], base }: { file?: string[]; base?: string },
  context: CliContext,
): Promise<CommandResult> {
  const root = findRepoRoot(context.cwd);
  const { config } = loadConfig(root);
  if (!Object.hasOwn(config.subagents, name)) {
    const names = Object.keys(config.subagents).join(", ");
    throw new CliError(`There is no subagent ${name}. Use one of ${names}.`);
  }
  const files = file.map((item) => item.replaceAll("\\", "/").replace(/^\.\//, ""));
  const found = await routeTask(
    root,
    config,
    { subagent: name as SubagentName, files, base },
    context,
  );
  const choice = found.local ? `${found.local}, a local model` : found.model;
  return {
    data: { ...found },
    text: [
      choice ? `${name} uses ${choice}.` : `No model on the list of ${name} works here.`,
      ...describeSkipped(found),
    ],
    ...(choice ? {} : { exitCode: ExitCode.error }),
  };
}

/** `brk scout`: a local model answers a question about this repo, and nothing leaves the machine. */
export async function scout(question: string, context: CliContext): Promise<CommandResult> {
  const root = findRepoRoot(context.cwd);
  const { config } = loadConfig(root);
  // Only asks for the local model, whatever comes first on the list of chari.
  const only = {
    ...config,
    subagents: { ...config.subagents, chari: { models: ["local" as const] } },
  };
  const found = await routeTask(root, only, { subagent: "chari", files: [] }, context);
  if (!found.local) {
    throw new CliError(["No local model can do this.", ...describeSkipped(found)].join("\n"));
  }
  const { answer, opened } = await scoutRepo(root, found.local, question, context);
  return {
    data: { model: found.local, answer, opened },
    text: [answer || "The model gave no answer."],
  };
}
