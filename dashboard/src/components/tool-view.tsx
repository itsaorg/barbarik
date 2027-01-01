// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import Link from "next/link";
import { showBytes } from "@/lib/format";
import { useAnswer } from "@/lib/questions";
import { askAgain, openCommand, usePanel } from "@/lib/store";
import { commandsOf, TOOL_PAGES } from "@/lib/tools";
import type { Check, Model, ToolState } from "@/lib/types";
import { AgentMeters } from "./agent-meters";
import { Checks } from "./checks";
import { CommandList } from "./command-list";
import { RunsTable } from "./runs-table";
import { ToolBadge, ToolIcon } from "./tool-card";
import { Badge, Empty, PageHead, Panel, Waiting } from "./ui";

const signInText = ({ signedIn, isInstalled }: ToolState): string =>
  signedIn === true
    ? "Signed in"
    : signedIn === false
      ? "Not signed in"
      : isInstalled
        ? "None needed, or it cannot tell"
        : "Not installed";

function Facts({ tool }: { tool: ToolState }) {
  const facts = [
    ["Version", tool.version ?? "None"],
    ["Installed", tool.isInstalled ? "Yes" : "No"],
    ["Sign-in", signInText(tool)],
    ["In use", tool.isUsed ? "Yes" : "Optional"],
  ];
  return (
    <>
      <dl className="facts">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {tool.state !== "good" && tool.fix && (
        <p className="quiet">
          This helps: <code>{tool.fix}</code>
        </p>
      )}
    </>
  );
}

function Models() {
  const { data, problem } = useAnswer<{ models: Model[] }>("brk", "models:list");
  if (!data) {
    return <Waiting problem={problem} />;
  }
  const fitting = data.models.filter(({ fits, installed }) => fits || installed);
  const rest = data.models.length - fitting.length;
  return (
    <>
      <div className="model-grid">
        {fitting.map(({ name, job, bytes, installed, used, bench }) => (
          <div key={name} className="model">
            <strong>{name}</strong>
            <Badge tone={used ? "good" : "plain"}>
              {used ? "In use" : installed ? "Installed" : "Fits this computer"}
            </Badge>
            <p className="quiet">
              For {job}, {showBytes(bytes)}
              {bench
                ? `. ${String(bench.tokensPerSecond)} tokens a second, ${String(bench.passed)} of ${String(bench.tasks)} tasks right`
                : ""}
            </p>
            {!installed && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  openCommand("brk", "models:pull", { model: name });
                }}
              >
                Download
              </button>
            )}
          </div>
        ))}
      </div>
      {rest > 0 && <p className="quiet">{rest} more need a bigger graphics card.</p>}
    </>
  );
}

/** Everything about one tool: how it is, what it can do, and what it did. */
export function ToolView({ id }: { id: string }) {
  const page = TOOL_PAGES.find((one) => one.id === id);
  const state = usePanel((panel) => panel.state);
  const commands = usePanel((panel) => panel.commands);
  const { data, problem } = useAnswer<{ tools: ToolState[] }>("brk", "tools");
  const doctor = useAnswer<{ checks: Check[] }>("vk", "doctor");
  if (!page) {
    return <Empty>brk does not know this tool.</Empty>;
  }
  const tool = data?.tools.find((one) => one.id === id);
  const agent = state?.status.agents.filter((one) => one.agent === id) ?? [];
  const isAgent = id === "claude" || id === "antigravity";
  const checks = doctor.data?.checks.filter((check) => page.checks.test(check.id)) ?? [];
  return (
    <>
      <p className="crumb">
        <Link href="/tools/">Tools</Link>
      </p>
      <PageHead title={page.title} about={page.story}>
        <div className="tool-state">
          <ToolIcon id={id} />
          {tool && <ToolBadge tool={tool} />}
        </div>
      </PageHead>
      <div className="action-grid">
        {page.actions.map(({ title, about, tool: owner, name, values }) => (
          <button
            key={`${title} ${name}`}
            type="button"
            className="action"
            onClick={() => {
              openCommand(owner, name, values);
            }}
          >
            <strong>{title}</strong>
            <span>{about}</span>
          </button>
        ))}
      </div>
      <div className="grid halves">
        <Panel
          title="State"
          aside={
            <button type="button" className="link" onClick={askAgain}>
              Look again
            </button>
          }
        >
          {tool ? <Facts tool={tool} /> : <Waiting problem={problem} />}
        </Panel>
        {isAgent && (
          <Panel title="Today">
            <AgentMeters agents={agent} label="Runs" />
          </Panel>
        )}
        {checks.length > 0 && (
          <Panel title="Checks">
            <Checks checks={checks} />
          </Panel>
        )}
      </div>
      {id === "ollama" && (
        <Panel title="Models">
          <Models />
        </Panel>
      )}
      {isAgent && (
        <Panel title="What it did">
          <RunsTable runs={state?.runs.filter((run) => run.agent === id) ?? []} />
        </Panel>
      )}
      <Panel title="Every command">
        <CommandList
          items={commandsOf(page, commands)}
          empty={commands.problem ?? "No command of vk or brk is only for this tool."}
        />
      </Panel>
    </>
  );
}
