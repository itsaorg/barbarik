// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { showCount, showPercent } from "@/lib/format";
import type { PanelState } from "@/lib/types";
import { Columns } from "./runs-chart";
import { Meter, Twin } from "./ui";

type Tokens = PanelState["history"]["tokens"];

const missing = (uncounted: number): string =>
  uncounted === 0
    ? ""
    : ` ${String(uncounted)} of the runs gave no token count, so they are not in here.`;

/** What the runs of each day and agent used. */
export const TokenChart = ({ tokens: { days, uncounted } }: { tokens: Tokens }) =>
  days.some((day) => day.claude + day.antigravity > 0) ? (
    <>
      <Columns days={days} label="Tokens of each day" left={44} show={showCount} />
      <p className="quiet">
        Tokens that the runs of Barbarik read and wrote, with the cache.{missing(uncounted)}
      </p>
    </>
  ) : (
    <div className="chart-empty">
      <p>No run of these days has a token count yet.{missing(uncounted)}</p>
    </div>
  );

/** Which repo used how much of those tokens. */
export function RepoShares({ tokens: { repos } }: { tokens: Tokens }) {
  const all = repos.reduce((sum, { tokens }) => sum + tokens, 0);
  if (all === 0) {
    return (
      <div className="chart-empty">
        <p>No tokens are counted yet, so no repo has a share.</p>
      </div>
    );
  }
  return (
    <figure className="chart">
      <div className="meters">
        {repos.map(({ repo, tokens }) => (
          <Meter
            key={repo}
            label={repo}
            value={tokens}
            max={all}
            detail={`${showPercent(tokens / all)}, ${showCount(tokens)} tokens`}
          />
        ))}
      </div>
      <Twin
        head={["Repo", "Share", "Tokens"]}
        rows={repos.map(({ repo, tokens }) => [repo, showPercent(tokens / all), showCount(tokens)])}
      />
    </figure>
  );
}
