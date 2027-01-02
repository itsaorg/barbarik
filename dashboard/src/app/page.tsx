// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import Link from "next/link";
import { useAnswer } from "@/lib/questions";
import { openCommand, usePanel } from "@/lib/store";
import { plural, showAgo } from "@/lib/format";
import { statusParts } from "@/lib/cards";
import { TOOL_ORDER } from "@/lib/tools";
import type { Card, PanelState, Pull, ToolState } from "@/lib/types";
import { AgentMeters } from "@/components/agent-meters";
import { LimitRings } from "@/components/limit-rings";
import { LoadChart } from "@/components/load-chart";
import { PaceChart } from "@/components/pace-chart";
import { RunsChart } from "@/components/runs-chart";
import { ShareBar } from "@/components/share-bar";
import { RepoShares, TokenChart } from "@/components/token-charts";
import { ToolCard } from "@/components/tool-card";
import { Waits } from "@/components/waits";
import { Panel, Stat, Waiting } from "@/components/ui";

const OUTCOMES = [
  { id: "done", title: "Done" },
  { id: "failed", title: "Failed" },
  { id: "blocked", title: "Blocked" },
  { id: "stopped", title: "Stopped" },
] as const;

/** The first thing to read: what the agents do right now. */
function Now({ state: { status, watched } }: { state: PanelState }) {
  const { running, now, pausedSince, atLogin } = status;
  const text =
    pausedSince !== null
      ? "The agents are paused. A card that is open gets finished."
      : running
        ? (now?.text ?? "The agents run.")
        : "The agents are off.";
  const detail = [
    running && now ? `Since ${showAgo(now.since)}.` : "",
    watched.length === 0
      ? "No repo is on the watch list, so no agent takes a card by itself."
      : `Watching ${plural(watched.length, "repo")}.`,
    atLogin ? "They start at every login." : "They do not start at the login.",
  ];
  return (
    <section className="now" aria-live="polite">
      <div className="now-text">
        <h1>{text}</h1>
        <p>{detail.filter(Boolean).join(" ")}</p>
        <div className="buttons">
          <button
            type="button"
            onClick={() => {
              openCommand("vk", "gh:issue:create");
            }}
          >
            Write an issue
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              openCommand("brk", "dispatch");
            }}
          >
            Hand over a card
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              openCommand("brk", "watch add");
            }}
          >
            Watch this repo
          </button>
        </div>
      </div>
      <div className="now-meters">
        <AgentMeters agents={status.agents} />
      </div>
    </section>
  );
}

function Numbers({ state, tools }: { state: PanelState; tools: ToolState[] | undefined }) {
  const cards = useAnswer<{ cards: Card[] }>("vk", "gh:issue:list").data?.cards;
  const pulls = useAnswer<{ pulls: Pull[] }>("vk", "gh:pr:list").data?.pulls;
  const { outcomes } = state.history;
  const ended = outcomes.done + outcomes.failed + outcomes.blocked + outcomes.stopped;
  const broken = tools?.filter((tool) => tool.state === "problem").length ?? 0;
  const ready = cards?.filter(({ status }) => status === "ready").length ?? 0;
  const red = pulls?.filter(({ checkState, conflict }) => checkState === "failed" || conflict);
  const show = (items: unknown[] | undefined): string => (items ? String(items.length) : "–");
  return (
    <div className="stats">
      <Stat
        label="Open cards on the board"
        value={show(cards)}
        detail={cards ? `${String(ready)} ready to start` : "Asking GitHub"}
      />
      <Stat
        label="Open pull requests here"
        value={show(pulls)}
        detail={
          red
            ? red.length
              ? `${plural(red.length, "needs", "need")} a repair`
              : "None is red"
            : "Asking GitHub"
        }
      />
      <Stat
        label="Agent runs in 14 days"
        value={String(ended)}
        detail={
          ended > 0
            ? `${String(Math.round((outcomes.done / ended) * 100))}% ended well`
            : "None yet"
        }
      />
      <Stat
        label="Tools that are ready"
        value={tools ? String(tools.filter((tool) => tool.state === "good").length) : "–"}
        detail={broken > 0 ? `${plural(broken, "needs", "need")} a repair` : "Nothing to repair"}
      />
    </div>
  );
}

function CardShares() {
  const { data, problem } = useAnswer<{ cards: Card[] }>("vk", "gh:issue:list");
  return data ? (
    <ShareBar label="Open cards" parts={statusParts(data.cards)} />
  ) : (
    <Waiting problem={problem} />
  );
}

export default function Overview() {
  const state = usePanel((panel) => panel.state);
  const { data, problem } = useAnswer<{ tools: ToolState[] }>("brk", "tools");
  if (!state) {
    return <Waiting problem="" />;
  }
  const tools = [...(data?.tools ?? [])].sort(
    (a, b) => TOOL_ORDER.indexOf(a.id) - TOOL_ORDER.indexOf(b.id),
  );
  const { days, outcomes } = state.history;
  return (
    <>
      <Now state={state} />
      <Numbers state={state} tools={data?.tools} />
      <div className="grid">
        <Panel title="Agent runs, last 14 days" wide>
          <RunsChart days={days} />
          {days.some((day) => day.claude + day.antigravity > 0) && (
            <ShareBar
              label="How the runs ended"
              parts={OUTCOMES.map((part) => ({ ...part, value: outcomes[part.id] }))}
            />
          )}
        </Panel>
        <Panel title="What needs you">
          <Waits state={state} tools={tools} />
        </Panel>
        <Panel title="Left of your plans" wide>
          <LimitRings plans={state.plans} />
        </Panel>
        <Panel title="How fast the week goes">
          <PaceChart plans={state.plans} />
        </Panel>
        <Panel title="Tokens of Barbarik's runs, last 14 days" wide>
          <TokenChart tokens={state.history.tokens} />
        </Panel>
        <Panel title="Tokens by repo">
          <RepoShares tokens={state.history.tokens} />
        </Panel>
        <Panel title="This computer" aside={<Link href="/computer/">Details</Link>} wide>
          <LoadChart />
        </Panel>
        <Panel title="Cards on the board" aside={<Link href="/work/">Board</Link>}>
          <CardShares />
        </Panel>
      </div>
      <Panel title="Tools" aside={<Link href="/tools/">All details</Link>}>
        {data ? (
          <div className="tool-grid small">
            {tools.map((tool) => (
              <ToolCard key={tool.id} tool={tool} isSmall />
            ))}
          </div>
        ) : (
          <Waiting problem={problem} />
        )}
      </Panel>
    </>
  );
}
