// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { AgentId } from "../types/index.js";

/** The coding agents Barbarik can start: their command, and what vk calls their installer. */
export const AGENTS: Record<AgentId, { title: string; command: string; vkTool: string }> = {
  claude: { title: "Claude Code", command: "claude", vkTool: "claude-cli" },
  antigravity: { title: "Antigravity", command: "agy", vkTool: "agy-cli" },
  grok: { title: "Grok Build CLI", command: "grok", vkTool: "grok-build" },
};

export const AGENT_IDS = Object.keys(AGENTS) as AgentId[];
