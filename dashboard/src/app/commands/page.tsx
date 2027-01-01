// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { showAgo } from "@/lib/format";
import { openJob, usePanel } from "@/lib/store";
import type { Job } from "@/lib/types";
import { CommandList } from "@/components/command-list";
import { Badge, Empty, PageHead, Panel, type Tone } from "@/components/ui";

const stateOf = ({ isRunning, code }: Job): [tone: Tone, text: string] =>
  isRunning
    ? ["busy", "Running"]
    : code === 0
      ? ["good", "Done"]
      : code === null
        ? ["plain", "Stopped"]
        : [code === 2 ? "warn" : "bad", `Ended with ${String(code)}`];

const Started = ({ jobs }: { jobs: Job[] }) =>
  jobs.length === 0 ? (
    <Empty>Nothing yet. What you run from these pages shows up here.</Empty>
  ) : (
    <ul className="rows">
      {jobs.map((job) => {
        const [tone, text] = stateOf(job);
        return (
          <li key={job.id}>
            <Badge tone={tone}>{text}</Badge>
            <div>
              <button
                type="button"
                className="link"
                onClick={() => {
                  openJob(job);
                }}
              >
                <code>{job.line}</code>
              </button>
              <p className="quiet">
                {job.mode === "preview" ? "Only a preview, " : ""}
                {showAgo(job.startedAt)}, in {job.folder}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );

export default function CommandsPage() {
  const commands = usePanel((panel) => panel.commands);
  const jobs = usePanel((panel) => panel.state?.jobs);
  const [text, setText] = useState("");
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const itemsOf = (tool: "vk" | "brk") =>
    commands[tool]
      .filter(({ name, description }) => {
        const all = `${tool} ${name} ${description}`.toLowerCase();
        return words.every((word) => all.includes(word));
      })
      .map((command) => ({ tool, command }));
  return (
    <>
      <PageHead title="Commands" about="Everything that vk and brk can do, each with its form." />
      <label className="search">
        <Search aria-hidden />
        <input
          type="search"
          value={text}
          placeholder="Find a command, such as pull request or release"
          aria-label="Find a command"
          onChange={({ currentTarget }) => {
            setText(currentTarget.value);
          }}
        />
      </label>
      <Panel title="Started from these pages">
        <Started jobs={jobs ?? []} />
      </Panel>
      {(["brk", "vk"] as const).map((tool) => {
        const items = itemsOf(tool);
        return (
          <Panel key={tool} title={`${tool}, ${String(items.length)} commands`}>
            <CommandList
              items={items}
              empty={
                (tool === "vk" && commands.problem) ||
                (words.length > 0 ? "No command fits." : "Looking...")
              }
            />
          </Panel>
        );
      })}
    </>
  );
}
