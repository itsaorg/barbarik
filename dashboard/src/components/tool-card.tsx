// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import {
  Anvil,
  Bot,
  Box,
  Container,
  GitBranch,
  Hexagon,
  Rocket,
  Sparkles,
  Swords,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import type { ToolState } from "@/lib/types";
import { Badge, type Tone } from "./ui";

const ICONS: Record<string, LucideIcon> = {
  ...{ vk: Anvil, brk: Swords, git: GitBranch, gh: Workflow, claude: Sparkles },
  ...{ antigravity: Rocket, grok: Bot, ollama: Box, node: Hexagon, docker: Container },
};

export const ToolIcon = ({ id }: { id: string }) => {
  const Icon = ICONS[id] ?? Box;
  return (
    <span className="tool-icon" data-tool={id}>
      <Icon aria-hidden />
    </span>
  );
};

const TONES: Record<ToolState["state"], Tone> = { good: "good", problem: "bad", missing: "plain" };

export const ToolBadge = ({ tool }: { tool: ToolState }) => (
  <Badge tone={TONES[tool.state]}>{tool.detail}</Badge>
);

/** One tool at a glance. The whole card leads to its page. */
export const ToolCard = ({ tool, isSmall = false }: { tool: ToolState; isSmall?: boolean }) => (
  <Link className={isSmall ? "tool-card small" : "tool-card"} href={`/tools/${tool.id}/`}>
    <ToolIcon id={tool.id} />
    <span className="tool-text">
      <strong>{tool.title}</strong>
      <span className="quiet">{tool.version ?? "No version"}</span>
    </span>
    {!isSmall && <span className="tool-about">{tool.about}</span>}
    <ToolBadge tool={tool} />
  </Link>
);
