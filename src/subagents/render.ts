// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import type { AgentTool, ModelName, SubagentName } from "../types/index.js";
import { SUBAGENTS } from "./catalog.js";

/** The words that show a file is Barbarik's. A file without them belongs to the repo. */
export const MARKER = "Made by Barbarik";

/** The comment at the top of every file that Barbarik writes into a repo. */
export const HEADER = `# ${MARKER} with \`brk init\`, which replaces edits. To keep your own version, delete this line.`;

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

/** The file of one subagent, in the format that a tool reads. */
export function renderSubagent(tool: AgentTool, name: SubagentName, models: ModelName[]): string {
  const { description, claudeTools, antigravityTools } = SUBAGENTS[name];
  const tools =
    tool === "claude"
      ? [`tools: ${claudeTools.join(", ")}`]
      : [
          "tools:",
          ...antigravityTools.map((item) => `  - ${item}`),
          "mainAgent: false",
          "subagent: true",
        ];
  const text = readFileSync(new URL(`../../subagents/${name}.md`, import.meta.url), "utf8");
  return [
    "---",
    HEADER,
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
