// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { showPercent, showTime } from "@/lib/format";
import { hasReset, limitsOf, showPace, type NamedLimit } from "@/lib/limits";
import type { PlanState } from "@/lib/types";
import { Twin } from "./ui";
import { useWidth } from "./use-width";

const HEIGHT = 140;
const LEFT = 40;
const RIGHT = 8;
const TOP = 10;
const PLOT = HEIGHT - TOP - 22;
const WEEK = 7 * 24 * 60 * 60_000;

const yOf = (used: number): number => TOP + PLOT * (1 - Math.min(1, used));

/** What was used of one week, and where that leads. */
function Week({ limit }: { limit: NamedLimit }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [shown, setShown] = useState<number | null>(null);
  const reset = new Date(limit.resetsAt ?? limit.at).getTime();
  const plot = Math.max(0, width - LEFT - RIGHT);
  const xOf = (at: string): number => LEFT + plot * (1 - (reset - new Date(at).getTime()) / WEEK);
  const { points, pace } = limit;
  const last = points.at(-1);
  const near = shown === null ? undefined : points[shown];
  const dot = near ?? last;
  const onKey = (event: KeyboardEvent): void => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (step !== undefined) {
      event.preventDefault();
      const next = (shown ?? points.length - 1) + step;
      setShown(Math.min(points.length - 1, Math.max(0, next)));
    }
  };
  const onMove = (event: PointerEvent<HTMLDivElement>): void => {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const far = points.map((point) => Math.abs(xOf(point.at) - x));
    setShown(far.indexOf(Math.min(...far)));
  };
  const hide = (): void => {
    setShown(null);
  };
  return (
    <div data-series={limit.agent}>
      <h3>{limit.name}</h3>
      <p>{showPace(limit)}</p>
      {/* Always there, so that its width is known. Without a reset time it has no week to draw. */}
      <div
        ref={box}
        className="chart-box"
        hidden={points.length === 0}
        tabIndex={0}
        role="group"
        aria-label={`${limit.name}. The left and right arrow keys move through the readings.`}
        onKeyDown={onKey}
        onBlur={hide}
        onPointerMove={onMove}
        onPointerLeave={hide}
      >
        {width > 0 && last && (
          <svg width={width} height={HEIGHT} role="img" aria-label={showPace(limit)}>
            {[0, 0.5, 1].map((part) => (
              <g key={part}>
                <line
                  className={part === 0 ? "axis" : "grid"}
                  x1={LEFT}
                  x2={LEFT + plot}
                  y1={yOf(part)}
                  y2={yOf(part)}
                />
                <text className="tick" x={LEFT - 8} y={yOf(part) + 4} textAnchor="end">
                  {showPercent(part)}
                </text>
              </g>
            ))}
            <text className="tick" x={LEFT} y={HEIGHT - 4}>
              Start of the week
            </text>
            <text className="tick" x={LEFT + plot} y={HEIGHT - 4} textAnchor="end">
              Reset
            </text>
            <polyline
              className="line"
              points={[
                `${String(LEFT)},${String(yOf(0))}`,
                ...points.map((point) => `${String(xOf(point.at))},${String(yOf(point.used))}`),
              ].join(" ")}
            />
            {pace && !hasReset(limit) && (
              // The same speed, until the reset or until nothing is left.
              <line
                className="line ahead"
                x1={xOf(last.at)}
                y1={yOf(last.used)}
                x2={pace.emptyAt === null ? LEFT + plot : xOf(pace.emptyAt)}
                y2={yOf(pace.atReset)}
              />
            )}
            {dot && <circle className="dot" cx={xOf(dot.at)} cy={yOf(dot.used)} r="5" />}
          </svg>
        )}
        {near && (
          <div
            role="status"
            className="tooltip"
            style={{ left: Math.min(Math.max(xOf(near.at), 80), width - 80) }}
          >
            <p>{showTime(near.at)}</p>
            <p>
              <strong>{showPercent(near.used)}</strong> used
            </p>
          </div>
        )}
      </div>
      {points.length > 0 && (
        <Twin
          head={["Read", "Used"]}
          rows={points.map((point) => [showTime(point.at), showPercent(point.used)])}
        />
      )}
    </div>
  );
}

/** How fast the week is used, for each weekly limit. */
export function PaceChart({ plans }: { plans: PlanState[] }) {
  const weeks = limitsOf(plans).filter((limit) => limit.window === "week");
  return weeks.length === 0 ? (
    <div className="chart-empty">
      <p>No weekly limit was read yet. Read the limits, and a line shows how fast the week goes.</p>
    </div>
  ) : (
    <figure className="chart weeks">
      {weeks.map((limit) => (
        <Week key={limit.name} limit={limit} />
      ))}
    </figure>
  );
}
