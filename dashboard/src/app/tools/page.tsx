// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { useAnswer } from "@/lib/questions";
import { askAgain, openCommand } from "@/lib/store";
import { TOOL_ORDER } from "@/lib/tools";
import type { ToolState } from "@/lib/types";
import { ToolCard } from "@/components/tool-card";
import { PageHead, Waiting } from "@/components/ui";

const GROUPS = [
  { title: "The two that run everything", ids: ["vk", "brk"] },
  { title: "Code and GitHub", ids: ["git", "gh", "node", "docker"] },
  { title: "Agents and models", ids: ["claude", "antigravity", "grok", "ollama"] },
];

export default function Tools() {
  const { data, problem, isLoading } = useAnswer<{ tools: ToolState[] }>("brk", "tools");
  const find = (id: string): ToolState[] => data?.tools.filter((tool) => tool.id === id) ?? [];
  // A tool that a newer brk adds still has to be seen.
  const others = data?.tools.filter(({ id }) => !TOOL_ORDER.includes(id)) ?? [];
  return (
    <>
      <PageHead title="Tools" about="Each card leads to everything about that tool.">
        <div className="buttons">
          <button type="button" className="plain" onClick={askAgain} disabled={isLoading}>
            {isLoading ? "Looking..." : "Look again"}
          </button>
          <button
            type="button"
            className="plain"
            onClick={() => {
              openCommand("vk", "machine update");
            }}
          >
            Update all
          </button>
        </div>
      </PageHead>
      {!data && <Waiting problem={problem} />}
      {data &&
        [...GROUPS, { title: "Others", ids: others.map(({ id }) => id) }]
          .filter(({ ids }) => ids.length > 0)
          .map(({ title, ids }) => (
            <section key={title} className="group">
              <h2>{title}</h2>
              <div className="tool-grid">
                {ids.flatMap(find).map((tool) => (
                  <ToolCard key={tool.id} tool={tool} />
                ))}
              </div>
            </section>
          ))}
    </>
  );
}
