// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { AGENT_NAMES } from "@/lib/agents";
import type { AgentState } from "@/lib/types";
import { Empty, Meter } from "./ui";

/** How much of today's runs each agent has used. */
export const AgentMeters = ({
  agents,
  label,
}: {
  agents: AgentState[];
  /** Instead of the name of the agent, where that is there already. */
  label?: string;
}) =>
  agents.length === 0 ? (
    <Empty>
      Nobody has said yet what agents may use here. Choose it on the page of{" "}
      <Link href="/tools/claude/">Claude Code</Link> or{" "}
      <Link href="/tools/antigravity/">Antigravity</Link>.
    </Empty>
  ) : (
    <div className="meters">
      {agents.map(({ agent, runsToday, runsPerDay }) => (
        <Meter
          key={agent}
          label={label ?? AGENT_NAMES[agent]}
          value={runsToday}
          max={runsPerDay}
          detail={`${String(runsToday)} of ${String(runsPerDay)} ${label === undefined ? "runs today" : "runs"}`}
          tone={runsToday >= runsPerDay ? "bad" : runsToday / runsPerDay >= 0.75 ? "warn" : "plain"}
        />
      ))}
    </div>
  );
