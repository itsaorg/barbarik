// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { AGENT_NAMES, AGENT_ORDER } from "@/lib/agents";
import { showDay } from "@/lib/format";
import { openCommand } from "@/lib/store";
import type { PanelState } from "@/lib/types";
import { useWidth } from "./use-width";

const HEIGHT = 200;
const LEFT = 28;
const TOP = 8;
const BOTTOM = 24;
const PLOT = HEIGHT - TOP - BOTTOM;
const GAP = 2;
const MAX_BAR = 24;

/** The next round number above, so that the lines of the grid fall on whole runs. */
const topOf = (most: number): number => {
  const step = [4, 8, 12, 20, 40, 80, 120, 200, 400].find((value) => value >= most);
  return step ?? Math.ceil(most / 100) * 100;
};

/** A column with round corners on top, and a flat foot. */
const column = (x: number, y: number, width: number, height: number, isTop: boolean): string => {
  const r = isTop ? Math.min(4, height, width / 2) : 0;
  const right = x + width;
  return `M${String(x)},${String(y + height)}V${String(y + r)}q0,${String(-r)} ${String(r)},${String(-r)}H${String(right - r)}q${String(r)},0 ${String(r)},${String(r)}V${String(y + height)}Z`;
};

function Columns({ days }: { days: PanelState["history"]["days"] }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [shown, setShown] = useState<number | null>(null);
  const top = topOf(Math.max(0, ...days.map((day) => day.claude + day.antigravity)));
  const slot = (width - LEFT) / days.length;
  const bar = Math.min(MAX_BAR, slot * 0.62);
  const scale = PLOT / top;
  const day = shown === null ? undefined : days[shown];
  const names = days.map((_, index) => days.length - 1 - index);
  const every = slot < 44 ? 3 : slot < 64 ? 2 : 1;
  return (
    <figure className="chart">
      <ul className="legend">
        {AGENT_ORDER.map((agent) => (
          <li key={agent} data-series={agent}>
            {AGENT_NAMES[agent]}
          </li>
        ))}
      </ul>
      <div
        ref={box}
        className="chart-box"
        onPointerLeave={() => {
          setShown(null);
        }}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} role="group" aria-label="Agent runs of each day">
            {[0, 0.5, 1].map((part) => (
              <g key={part}>
                <line
                  className={part === 0 ? "axis" : "grid"}
                  x1={LEFT}
                  x2={width}
                  y1={TOP + PLOT * (1 - part)}
                  y2={TOP + PLOT * (1 - part)}
                />
                <text
                  className="tick"
                  x={LEFT - 8}
                  y={TOP + PLOT * (1 - part) + 4}
                  textAnchor="end"
                >
                  {top * part}
                </text>
              </g>
            ))}
            {days.map((entry, index) => {
              const x = LEFT + slot * index + (slot - bar) / 2;
              let y = TOP + PLOT;
              const used = AGENT_ORDER.filter((agent) => entry[agent] > 0);
              return (
                <g
                  key={entry.day}
                  className="column"
                  tabIndex={0}
                  role="img"
                  aria-label={`${showDay(entry.day)}: ${AGENT_ORDER.map((agent) => `${AGENT_NAMES[agent]} ${String(entry[agent])}`).join(", ")}`}
                  data-shown={shown === index}
                  onPointerEnter={() => {
                    setShown(index);
                  }}
                  onFocus={() => {
                    setShown(index);
                  }}
                  onBlur={() => {
                    setShown(null);
                  }}
                >
                  <rect
                    className="hit"
                    x={LEFT + slot * index}
                    y={TOP}
                    width={slot}
                    height={PLOT}
                  />
                  {used.map((agent, place) => {
                    const gap = place > 0 ? GAP : 0;
                    const height = Math.max(1, entry[agent] * scale - gap);
                    y -= height + gap;
                    return (
                      <path
                        key={agent}
                        data-series={agent}
                        d={column(x, y, bar, height, place === used.length - 1)}
                      />
                    );
                  })}
                  {(names[index] ?? 0) % every === 0 && (
                    <text className="tick" x={x + bar / 2} y={HEIGHT - 6} textAnchor="middle">
                      {showDay(entry.day)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
        {day && shown !== null && (
          <div
            className="tooltip"
            style={{ left: Math.min(Math.max(LEFT + slot * (shown + 0.5), 80), width - 80) }}
          >
            <p>{showDay(day.day)}</p>
            {AGENT_ORDER.map((agent) => (
              <p key={agent} data-series={agent}>
                <strong>{day[agent]}</strong> {AGENT_NAMES[agent]}
              </p>
            ))}
          </div>
        )}
      </div>
      <details className="twin">
        <summary>Show as a table</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              {AGENT_ORDER.map((agent) => (
                <th key={agent} scope="col">
                  {AGENT_NAMES[agent]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((entry) => (
              <tr key={entry.day}>
                <th scope="row">{showDay(entry.day)}</th>
                {AGENT_ORDER.map((agent) => (
                  <td key={agent}>{entry[agent]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** How often each agent started on each of the last days. */
export const RunsChart = ({ days }: { days: PanelState["history"]["days"] }) =>
  days.some((day) => day.claude + day.antigravity > 0) ? (
    <Columns days={days} />
  ) : (
    <div className="chart-empty">
      <p>No agent has worked in these days. Each run gets a column here.</p>
      <button
        type="button"
        onClick={() => {
          openCommand("brk", "dispatch");
        }}
      >
        Hand over a card
      </button>
    </div>
  );
