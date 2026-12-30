// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { SubagentName, SubagentSpec } from "../types/index.js";

const SEARCH = ["Read", "Grep", "Glob"];
const WEB = ["WebSearch", "WebFetch"];
// Antigravity stops responding when a file names a tool it does not have, so these are only the
// names in its documentation. It has no documented tool that searches files.
const REPLY = ["read_file", "send_message"];

/** What each subagent is for and which tools it gets. Its text is in `subagents/<name>.md`. */
export const SUBAGENTS: Record<SubagentName, SubagentSpec> = {
  chari: {
    description:
      "The scout: fast, read-only search. Use it to find where something is defined, used or configured.",
    claudeTools: SEARCH,
    antigravityTools: REPLY,
  },
  shilpi: {
    description:
      "The artisan: builds one change with its tests. Use it when the task is clear and code has to be written.",
    claudeTools: [...SEARCH, "Edit", "Write", "Bash", "PowerShell", "Skill"],
    antigravityTools: ["read_file", "write_file", "edit_file", "run_command", "send_message"],
  },
  parikshak: {
    description:
      "The examiner: read-only review of a change. Run `brk diff` first, then use it before a pull request.",
    claudeTools: SEARCH,
    antigravityTools: REPLY,
  },
  sutradhar: {
    description:
      "The architect: plans and system design. Use it before work that spans several files or repos.",
    claudeTools: [...SEARCH, ...WEB],
    antigravityTools: ["read_file", "search_web", "send_message"],
  },
};
