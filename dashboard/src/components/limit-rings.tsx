// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { AGENT_NAMES } from "@/lib/agents";
import { showAgo, showTime } from "@/lib/format";
import { leftOf, limitsOf, showLeft, showReset, type NamedLimit } from "@/lib/limits";
import { openCommand } from "@/lib/store";
import type { PlanState } from "@/lib/types";
import { Twin, type Tone } from "./ui";

const SIZE = 104;
const MIDDLE = SIZE / 2;
const RADIUS = 44;
const AROUND = 2 * Math.PI * RADIUS;

const toneOf = (left: number | null): Tone => {
  if (left === null || left > 0.3) {
    return "plain";
  }
  return left > 0.1 ? "warn" : "bad";
};

function Ring({ limit }: { limit: NamedLimit }) {
  const left = leftOf(limit);
  const detail = `${showLeft(limit)} left. ${showReset(limit)}. Read ${showAgo(limit.at)}.`;
  return (
    <li className="ring">
      <svg
        width={SIZE}
        height={SIZE}
        data-tone={toneOf(left)}
        data-series={limit.agent}
        tabIndex={0}
        role="meter"
        aria-label={`${limit.name}: ${detail}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round((left ?? 0) * 100)}
        aria-valuetext={detail}
      >
        <circle className="ring-track" cx={MIDDLE} cy={MIDDLE} r={RADIUS} />
        {left !== null && left > 0 && (
          <circle
            className="ring-fill"
            cx={MIDDLE}
            cy={MIDDLE}
            r={RADIUS}
            strokeDasharray={`${String(left * AROUND)} ${String(AROUND)}`}
            transform={`rotate(-90 ${String(MIDDLE)} ${String(MIDDLE)})`}
          />
        )}
        <text x={MIDDLE} y={MIDDLE + 2} textAnchor="middle" className="ring-value">
          {showLeft(limit)}
        </text>
        <text x={MIDDLE} y={MIDDLE + 20} textAnchor="middle" className="tick">
          left
        </text>
      </svg>
      <p>{limit.name}</p>
      <p className="quiet">{showReset(limit)}</p>
      <p className="quiet">Read {showAgo(limit.at)}</p>
    </li>
  );
}

const ReadButton = () => (
  <button
    type="button"
    className="ghost"
    onClick={() => {
      openCommand("brk", "device limits");
    }}
  >
    Read the limits
  </button>
);

/** What is left of each limit of the plans. */
export function LimitRings({ plans }: { plans: PlanState[] }) {
  const limits = limitsOf(plans);
  const unread = plans.filter((plan) => plan.limits.length === 0);
  const missing = unread.map(({ agent, at }) => (
    <p key={agent} className="quiet">
      The limits of {AGENT_NAMES[agent]} could not be read {showAgo(at)}.
    </p>
  ));
  if (limits.length === 0) {
    return (
      <div className="chart-empty">
        {missing.length > 0 ? (
          missing
        ) : (
          <p>No limit was read yet. Each limit of a plan gets a ring here.</p>
        )}
        <ReadButton />
      </div>
    );
  }
  return (
    <figure className="chart">
      <ul className="rings">
        {limits.map((limit) => (
          <Ring key={limit.name} limit={limit} />
        ))}
      </ul>
      {missing}
      <Twin
        head={["Limit", "Left", "Reset", "Read"]}
        rows={limits.map((limit) => [
          limit.name,
          showLeft(limit),
          showReset(limit),
          showTime(limit.at),
        ])}
      />
      <ReadButton />
    </figure>
  );
}
