// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { ToolInfo } from "../types/index.js";
import { AGENTS } from "./agents.js";

const agent = (id: keyof typeof AGENTS, about: string): ToolInfo => ({
  ...{ id, title: AGENTS[id].title, about, command: AGENTS[id].command },
  vkTool: AGENTS[id].vkTool,
  ...{ isNeeded: false, hasSignIn: true },
});

/** The tools that vk and brk work with. vk, brk and Node.js know their own version. */
export const TOOLS: readonly ToolInfo[] = [
  {
    ...{ id: "git", title: "Git", about: "Keeps every version of your files", command: "git" },
    ...{ vkTool: "git", isNeeded: true, hasSignIn: false },
  },
  {
    ...{ id: "gh", title: "GitHub CLI", about: "Cards, pull requests and releases" },
    ...{ command: "gh", vkTool: "gh", isNeeded: true, hasSignIn: true },
  },
  agent("claude", "Plans, builds and reviews your cards"),
  agent("antigravity", "Builds and reviews your cards with Gemini"),
  agent("grok", "Another agent that can build your cards"),
  {
    ...{ id: "ollama", title: "Ollama", about: "Runs models on this device, for free" },
    ...{ command: "ollama", vkTool: "local-llm", isNeeded: false, hasSignIn: false },
  },
  {
    ...{ id: "docker", title: "Docker", about: "Runs services and builds images" },
    ...{ command: "docker", vkTool: "docker", isNeeded: false, hasSignIn: false },
  },
];
