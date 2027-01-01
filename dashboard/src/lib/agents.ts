// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { AgentId } from "./types";

export const AGENT_NAMES: Record<AgentId, string> = {
  claude: "Claude Code",
  antigravity: "Antigravity",
};

export const AGENT_ORDER: readonly AgentId[] = ["claude", "antigravity"];
