// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { usePanel, type Sample } from "@/lib/store";
import { Twin } from "./ui";
import { useWidth } from "./use-width";

const HEIGHT = 168;
const LEFT = 40;
const RIGHT = 96;
const TOP = 10;
const PLOT = HEIGHT - TOP - 22;
const SPAN_MS = 4 * 60_000;
const SERIES = [
  { id: "cpu", title: "Processor" },
  { id: "memory", title: "Memory" },
] as const;

const percent = (value: number): string => `${String(Math.round(value))}%`;

/** Names at the ends of the lines need some room between them. */
function labelsOf(last: Sample, yOf: (value: number) => number): Record<string, number> {
  const cpu = yOf(last.cpu);
  const memory = yOf(last.memory);
  const middle = (cpu + memory) / 2;
  const isClose = Math.abs(cpu - memory) < 16;
  const side = cpu <= memory ? -8 : 8;
  return isClose ? { cpu: middle + side, memory: middle - side } : { cpu, memory };
}

/** How busy this computer is, as long as the page is open. */
export function LoadChart() {
  const samples = usePanel((panel) => panel.samples);
  const [box, width] = useWidth<HTMLDivElement>();
  const [pointer, setPointer] = useState<number | null>(null);
  const last = samples.at(-1);
  const plot = Math.max(0, width - LEFT - RIGHT);
  const xOf = (at: number): number => LEFT + plot * (1 - ((last?.at ?? 0) - at) / SPAN_MS);
  const yOf = (value: number): number => TOP + PLOT * (1 - value / 100);
  const near =
    pointer === null
      ? undefined
      : samples.reduce<Sample | undefined>(
          (best, one) =>
            !best || Math.abs(xOf(one.at) - pointer) < Math.abs(xOf(best.at) - pointer)
              ? one
              : best,
          undefined,
        );
  const labels = last ? labelsOf(last, yOf) : {};
  const onMove = (event: PointerEvent<HTMLDivElement>): void => {
    setPointer(event.clientX - event.currentTarget.getBoundingClientRect().left);
  };
  const onKey = (event: KeyboardEvent): void => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (step === undefined) {
      return;
    }
    event.preventDefault();
    const from = near ? samples.indexOf(near) : samples.length - 1;
    const next = samples[Math.min(samples.length - 1, Math.max(0, from + step))];
    setPointer(next ? xOf(next.at) : null);
  };
  return (
    <figure className="chart">
      <div
        ref={box}
        className="chart-box"
        tabIndex={0}
        role="group"
        aria-label="Load of this computer. The left and right arrow keys move through time."
        onKeyDown={onKey}
        onBlur={() => {
          setPointer(null);
        }}
        onPointerMove={onMove}
        onPointerLeave={() => {
          setPointer(null);
        }}
      >
        {!last && <p className="empty">The first numbers come in a few seconds.</p>}
        {last && width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`Processor ${percent(last.cpu)}, memory ${percent(last.memory)}`}
          >
            {[0, 50, 100].map((value) => (
              <g key={value}>
                <line
                  className={value === 0 ? "axis" : "grid"}
                  x1={LEFT}
                  x2={LEFT + plot}
                  y1={yOf(value)}
                  y2={yOf(value)}
                />
                <text className="tick" x={LEFT - 8} y={yOf(value) + 4} textAnchor="end">
                  {percent(value)}
                </text>
              </g>
            ))}
            <text className="tick" x={LEFT} y={HEIGHT - 4}>
              4 min ago
            </text>
            <text className="tick" x={LEFT + plot} y={HEIGHT - 4} textAnchor="end">
              Now
            </text>
            {near && (
              <line className="axis" x1={xOf(near.at)} x2={xOf(near.at)} y1={TOP} y2={TOP + PLOT} />
            )}
            {SERIES.map(({ id, title }) => (
              <g key={id} data-series={id}>
                <polyline
                  className="line"
                  points={samples
                    .map((one) => `${xOf(one.at).toFixed(1)},${yOf(one[id]).toFixed(1)}`)
                    .join(" ")}
                />
                <circle
                  className="dot"
                  cx={xOf((near ?? last).at)}
                  cy={yOf((near ?? last)[id])}
                  r="5"
                />
                <text className="end" x={LEFT + plot + 12} y={(labels[id] ?? 0) + 4}>
                  {title}
                </text>
              </g>
            ))}
          </svg>
        )}
        {near && (
          <div
            role="status"
            className="tooltip"
            style={{ left: Math.min(Math.max(xOf(near.at), 80), width - 80) }}
          >
            <p>{new Date(near.at).toLocaleTimeString()}</p>
            {SERIES.map(({ id, title }) => (
              <p key={id} data-series={id}>
                <strong>{percent(near[id])}</strong> {title}
              </p>
            ))}
          </div>
        )}
      </div>
      {last && (
        <p className="quiet">
          Now: processor {percent(last.cpu)}, memory {percent(last.memory)}
        </p>
      )}
      {last && (
        <Twin
          head={["Time", ...SERIES.map(({ title }) => title)]}
          rows={samples.map((one) => [
            new Date(one.at).toLocaleTimeString(),
            ...SERIES.map(({ id }) => percent(one[id])),
          ])}
        />
      )}
    </figure>
  );
}
