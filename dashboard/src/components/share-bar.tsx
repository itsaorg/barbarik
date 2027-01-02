// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { Twin } from "./ui";
import { useWidth } from "./use-width";

export interface Share {
  id: string;
  title: string;
  value: number;
}

const GAP = 2;

/** One whole in parts, such as the cards of a board by their status. */
export function ShareBar({ label, parts }: { label: string; parts: Share[] }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const shown = parts.filter(({ value }) => value > 0);
  const all = shown.reduce((sum, { value }) => sum + value, 0);
  const room = width - GAP * (shown.length - 1);
  const starts = shown.map((_, index) =>
    shown.slice(0, index).reduce((sum, { value }) => sum + (value / all) * room + GAP, 0),
  );
  const spoken = parts.map(({ title, value }) => `${title} ${String(value)}`).join(", ");
  return (
    <div className="share">
      <div ref={box} className="share-box">
        {width > 0 && (
          <svg width={width} height="10" role="img" aria-label={`${label}: ${spoken}`}>
            {shown.length === 0 && (
              <rect className="meter-track" width={width} height="10" rx="5" />
            )}
            {shown.map(({ id, title, value }, index) => (
              <rect
                key={id}
                data-part={id}
                x={starts[index]}
                width={Math.max(2, (value / all) * room)}
                height="10"
                rx="3"
              >
                <title>{`${title}: ${String(value)}`}</title>
              </rect>
            ))}
          </svg>
        )}
      </div>
      <ul className="legend">
        {parts.map(({ id, title, value }) => (
          <li key={id} data-part={id}>
            {title} <strong>{value}</strong>
          </li>
        ))}
      </ul>
      <Twin head={[label, "Number"]} rows={parts.map(({ title, value }) => [title, value])} />
    </div>
  );
}
