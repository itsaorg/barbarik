// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from "react";
import { isGitHub } from "@/lib/format";

export type Tone = "good" | "warn" | "bad" | "busy" | "plain";

/** One box of a page. */
export function Panel({
  title,
  aside,
  wide = false,
  children,
}: {
  title: string;
  aside?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={wide ? "panel wide" : "panel"}>
      <header className="panel-head">
        <h2>{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

/** The title of a page, and what it is for. */
export function PageHead({
  title,
  about,
  children,
}: {
  title: string;
  about: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        <p className="quiet">{about}</p>
      </div>
      {children}
    </div>
  );
}

/** A state in words, with a dot. The colour alone never says it. */
export const Badge = ({ tone, children }: { tone: Tone; children: ReactNode }) => (
  <span className="badge" data-tone={tone}>
    {children}
  </span>
);

export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;

/** What to show while an answer is on its way, or when none came. */
export function Waiting({ problem, text = "Looking..." }: { problem: string; text?: string }) {
  return problem === "" ? (
    <p className="empty" aria-busy="true">
      {text}
    </p>
  ) : (
    <p className="empty" role="alert">
      {problem}
    </p>
  );
}

/** A link to GitHub, or only the text for every other address. */
export const GitHubLink = ({ url, children }: { url: string | null; children: ReactNode }) =>
  isGitHub(url) ? (
    <a href={url} target="_blank" rel="noreferrer">
      {children}
    </a>
  ) : (
    <span>{children}</span>
  );

/** The numbers of a chart as a table. The first cell of a row names it. */
export const Twin = ({ head, rows }: { head: string[]; rows: (string | number)[][] }) => (
  <details className="twin">
    <summary>Show as a table</summary>
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {head.map((title) => (
              <th key={title} scope="col">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, ...cells], row) => (
            <tr key={row}>
              <th scope="row">{name}</th>
              {cells.map((cell, column) => (
                <td key={column}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </details>
);

/** How much of a limit is used. */
export function Meter({
  label,
  value,
  max,
  detail,
  tone = "plain",
}: {
  label: string;
  value: number;
  max: number;
  detail: string;
  tone?: Tone;
}) {
  const share = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="meter">
      <p className="meter-text">
        <span>{label}</span>
        <span className="quiet">{detail}</span>
      </p>
      <svg
        className="meter-bar"
        data-tone={tone}
        role="meter"
        aria-label={`${label}: ${detail}`}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
      >
        <rect className="meter-track" width="100%" height="8" rx="4" />
        {share > 0 && (
          <rect
            className="meter-fill"
            width={`${String(Math.max(share * 100, 2))}%`}
            height="8"
            rx="4"
          />
        )}
      </svg>
    </div>
  );
}

/** One number with its name. */
export const Stat = ({
  label,
  value,
  detail,
  tone = "plain",
}: {
  label: string;
  value: string;
  detail: string;
  tone?: Tone;
}) => (
  <div className="stat" data-tone={tone}>
    <p className="stat-label">{label}</p>
    <p className="stat-value">{value}</p>
    <p className="quiet">{detail}</p>
  </div>
);
