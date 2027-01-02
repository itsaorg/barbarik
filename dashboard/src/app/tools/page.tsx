// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { useInventory } from "@/lib/inventory";
import { useAnswer } from "@/lib/questions";
import { askAgain } from "@/lib/store";
import { TOOL_ORDER } from "@/lib/tools";
import type { ToolState } from "@/lib/types";
import { Inventory } from "@/components/inventory";
import { ToolCard } from "@/components/tool-card";
import { PageHead, Waiting } from "@/components/ui";

const GROUPS = [
  { title: "The two that run everything", ids: ["vk", "brk"] },
  { title: "Code and GitHub", ids: ["git", "gh", "node", "docker"] },
  { title: "Agents and models", ids: ["claude", "antigravity", "grok", "ollama"] },
];

export default function Tools() {
  const { data, problem, isLoading } = useAnswer<{ tools: ToolState[] }>("brk", "tools");
  const inventory = useInventory();
  const tools = inventory.data?.items.filter(({ kind }) => kind === "tool");
  const find = (id: string): ToolState[] => data?.tools.filter((tool) => tool.id === id) ?? [];
  // A tool that a newer brk adds still has to be seen.
  const others = data?.tools.filter(({ id }) => !TOOL_ORDER.includes(id)) ?? [];
  return (
    <>
      <PageHead
        title="Tools"
        about="What works in the terminal, for you and your agents. Programs with a window are under Apps."
      >
        <div className="buttons">
          <button type="button" className="plain" onClick={askAgain} disabled={isLoading}>
            {isLoading ? "Looking..." : "Look again"}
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
                  <ToolCard
                    key={tool.id}
                    tool={tool}
                    item={tools?.find(({ id }) => id === (tool.vkTool ?? "vishwakarma"))}
                  />
                ))}
              </div>
            </section>
          ))}
      <section className="group">
        <h2>Everything that vk can install</h2>
        {tools ? (
          <Inventory items={tools} what="tools" />
        ) : (
          <Waiting
            problem={inventory.problem}
            text="Asking your package managers what is installed. This takes up to half a minute."
          />
        )}
      </section>
    </>
  );
}
