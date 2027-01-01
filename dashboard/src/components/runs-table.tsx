// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { AGENT_NAMES } from "@/lib/agents";
import { minutesOf, showTime } from "@/lib/format";
import type { Outcome, Run } from "@/lib/types";
import { Badge, Empty, GitHubLink, type Tone } from "./ui";

const TONES: Record<Outcome, Tone> = {
  ...{ running: "busy", done: "good", failed: "bad", blocked: "warn", stopped: "plain" },
};
const WORDS: Record<Outcome, string> = {
  ...{ running: "Running", done: "Done", failed: "Failed", blocked: "Blocked", stopped: "Stopped" },
};

export function RunsTable({ runs }: { runs: Run[] }) {
  if (runs.length === 0) {
    return <Empty>No agent has worked here yet. Hand over a card, or watch a repo.</Empty>;
  }
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {["Result", "Work", "Agent", "Started", "Minutes", "What it says"].map((title) => (
              <th key={title} scope="col">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {runs.map(({ id, card, agent, startedAt, endedAt, outcome, detail, url }) => (
            <tr key={id}>
              <td>
                <Badge tone={TONES[outcome]}>{WORDS[outcome]}</Badge>
              </td>
              <td>{card ?? "No card"}</td>
              <td>{AGENT_NAMES[agent]}</td>
              <td>{showTime(startedAt)}</td>
              <td className="number">{minutesOf(startedAt, endedAt)}</td>
              <td>
                <GitHubLink url={url}>{detail}</GitHubLink>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
