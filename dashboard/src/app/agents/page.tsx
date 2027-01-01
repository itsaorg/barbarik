// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import Link from "next/link";
import { AGENT_NAMES } from "@/lib/agents";
import { daysLeft, showAgo, showTime } from "@/lib/format";
import { useAnswer } from "@/lib/questions";
import { openCommand, usePanel } from "@/lib/store";
import type { AgentState, PanelState, Run, Schedule } from "@/lib/types";
import { AgentMeters } from "@/components/agent-meters";
import { RunsChart } from "@/components/runs-chart";
import { RunsTable } from "@/components/runs-table";
import { ToolIcon } from "@/components/tool-card";
import { Badge, Empty, PageHead, Panel, Waiting } from "@/components/ui";

function AgentCard({ agent, runs }: { agent: AgentState; runs: Run[] }) {
  const { agent: id, pause, signInEnds } = agent;
  const own = runs.filter((run) => run.agent === id);
  const working = own.find(({ outcome }) => outcome === "running");
  const last = own.at(0);
  const facts: [string, string][] = [
    ["Now", working ? (working.card ?? "Works") : "Waits for a card"],
    ["Last run", last ? `${last.card ?? "No card"}, ${showAgo(last.startedAt)}` : "None yet"],
    [
      "Sign-in",
      signInEnds
        ? `Ends ${showTime(signInEnds)} (${String(daysLeft(signInEnds))} days)`
        : "Has no known end",
    ],
  ];
  return (
    <section className="panel agent">
      <header className="panel-head">
        <ToolIcon id={id} />
        <h2>
          <Link href={`/tools/${id}/`}>{AGENT_NAMES[id]}</Link>
        </h2>
        <Badge tone={pause ? "warn" : working ? "busy" : "good"}>
          {pause ? "Held back" : working ? "Working" : "Ready"}
        </Badge>
      </header>
      <AgentMeters agents={[agent]} label="Today" />
      {pause && (
        <p className="quiet">
          {pause.text}
          {pause.until ? ` Until ${showTime(pause.until)}.` : ""}
        </p>
      )}
      <dl className="facts">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="actions">
        <button
          type="button"
          className="link"
          onClick={() => {
            openCommand("brk", "device set", { setting: `${id}.runs` });
          }}
        >
          Change the runs a day
        </button>
      </p>
    </section>
  );
}

const SWITCHES = [
  { title: "Minutes for each run", key: "minutesPerRun", setting: "minutes" },
  { title: "Turns for each run", key: "turnsPerRun", setting: "turns" },
  { title: "Agents at once", key: "atOnce", setting: "at-once" },
] as const;

function Limits({ limits, hours }: Pick<PanelState, "limits" | "hours">) {
  const rows = [
    ...SWITCHES.map(({ title, key, setting }) => ({
      ...{ title, setting, value: limits ? String(limits[key]) : "Not set" },
    })),
    { title: "Hours of the day", setting: "hours", value: hours ?? "Any time" },
  ];
  return (
    <dl className="facts">
      {rows.map(({ title, setting, value }) => (
        <div key={setting}>
          <dt>{title}</dt>
          <dd>
            {value}{" "}
            <button
              type="button"
              className="link"
              aria-label={`Change ${title}`}
              onClick={() => {
                openCommand("brk", "device set", { setting });
              }}
            >
              Change
            </button>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Repos({ watched }: Pick<PanelState, "watched">) {
  return watched.length === 0 ? (
    <Empty>No repo yet. Choose its folder above, then press Watch this repo.</Empty>
  ) : (
    <ul className="rows">
      {watched.map(({ repo, folder, account, isThere }) => (
        <li key={repo}>
          <Badge tone={isThere ? "good" : "bad"}>{isThere ? "Watched" : "Folder is gone"}</Badge>
          <div>
            <a href={`https://github.com/${repo}`} target="_blank" rel="noreferrer">
              {repo}
            </a>
            <p className="quiet">
              {folder}
              {account ? `, as @${account}` : ""}
            </p>
          </div>
          <p className="actions">
            <button
              type="button"
              className="link"
              onClick={() => {
                openCommand("brk", "watch remove", { repo });
              }}
            >
              Stop watching
            </button>
          </p>
        </li>
      ))}
    </ul>
  );
}

function Schedules() {
  const { data, problem } = useAnswer<{ device: Schedule[]; repo: Schedule[] }>(
    ...(["brk", "schedule list"] as const),
  );
  if (!data) {
    return <Waiting problem={problem} />;
  }
  return (
    <ul className="rows">
      {[...data.device, ...data.repo].map(({ name, title, every, lastRun }) => (
        <li key={name}>
          <Badge tone="plain">Every {every}</Badge>
          <div>
            {title || name}
            <p className="quiet">{lastRun ? `Last time ${showAgo(lastRun)}` : "Did not run yet"}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function Agents() {
  const state = usePanel((panel) => panel.state);
  if (!state) {
    return <Waiting problem="" />;
  }
  const { status, runs, history, limits, hours, watched } = state;
  const command = status.atLogin ? "service off" : "service on";
  return (
    <>
      <PageHead title="Agents" about="Who works, how much they may do, and what they did.">
        <button
          type="button"
          className="plain"
          onClick={() => {
            openCommand("brk", command);
          }}
        >
          {status.atLogin ? "Stop, and do not start at the login" : "Start now and at every login"}
        </button>
      </PageHead>
      <div className="grid halves">
        {status.agents.map((agent) => (
          <AgentCard key={agent.agent} agent={agent} runs={runs} />
        ))}
        {status.agents.length === 0 && (
          <Panel title="No agent is allowed yet">
            <AgentMeters agents={[]} />
          </Panel>
        )}
      </div>
      <div className="grid">
        <Panel title="Runs, last 14 days" wide>
          <RunsChart days={history.days} />
        </Panel>
        <Panel title="Limits">
          <Limits limits={limits} hours={hours} />
        </Panel>
        <Panel
          title="Watched repos"
          wide
          aside={
            <button
              type="button"
              className="link"
              onClick={() => {
                openCommand("brk", "watch add");
              }}
            >
              Watch this repo
            </button>
          }
        >
          <Repos watched={watched} />
        </Panel>
        <Panel
          title="Regular work"
          aside={
            <button
              type="button"
              className="link"
              onClick={() => {
                openCommand("brk", "schedule add");
              }}
            >
              Add some
            </button>
          }
        >
          <Schedules />
        </Panel>
      </div>
      <Panel title="Log">
        <RunsTable runs={runs} />
      </Panel>
    </>
  );
}
