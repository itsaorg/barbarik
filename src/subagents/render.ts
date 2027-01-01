// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import type { AgentFile, AgentTool, ModelName, SubagentName } from "../types/index.js";
import { SUBAGENTS } from "./catalog.js";

/** The words that show a file is Barbarik's. A file without them belongs to the repo. */
export const MARKER = "Made by Barbarik";

/** The comment at the top of a file that Barbarik writes, with the command that writes it. */
export const headerFor = (command: string): string =>
  `# ${MARKER} with \`${command}\`, which replaces edits. To keep your own version, delete this line.`;

/** The comment at the top of every file that Barbarik writes into a repo. */
export const HEADER = headerFor("brk init");

const CLOUD: Partial<Record<ModelName, "flash" | "pro">> = {
  haiku: "flash",
  sonnet: "pro",
  opus: "pro",
};

/** The first model on the list that the tool can run by itself, in the words of that tool. */
function pickModel(tool: AgentTool, models: ModelName[]): string {
  const name = models.find((model) => model in CLOUD);
  if (!name) {
    return "inherit";
  }
  return tool === "claude" ? name : (CLOUD[name] ?? "inherit");
}

/** Puts a subagent into the format that a tool reads. */
export function renderAgentFile(
  tool: AgentTool,
  header: string,
  { name, models, text, description, claudeTools, antigravityTools }: AgentFile,
): string {
  const tools =
    tool === "claude"
      ? [`tools: ${claudeTools.join(", ")}`]
      : [
          "tools:",
          ...antigravityTools.map((item) => `  - ${item}`),
          "mainAgent: false",
          "subagent: true",
        ];
  return [
    "---",
    header,
    `name: ${name}`,
    // A JSON string is also a valid YAML string, so a colon in the text does no harm.
    `description: ${JSON.stringify(description)}`,
    ...tools,
    `model: ${pickModel(tool, models)}`,
    "---",
    "",
    text.replaceAll("\r\n", "\n"),
  ].join("\n");
}

/** The file of one of the four subagents. */
export function renderSubagent(tool: AgentTool, name: SubagentName, models: ModelName[]): string {
  const text = readFileSync(new URL(`../../subagents/${name}.md`, import.meta.url), "utf8");
  return renderAgentFile(tool, HEADER, { ...SUBAGENTS[name], name, models, text });
}
