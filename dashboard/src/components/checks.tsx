// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Check } from "@/lib/types";
import { Badge, type Tone } from "./ui";

const STATES: Record<Check["state"], [tone: Tone, text: string]> = {
  fail: ["bad", "Needs a repair"],
  warn: ["warn", "Look at this"],
  ok: ["good", "Good"],
};
const ORDER = Object.keys(STATES);

/** What `vk doctor` found. The problems come first. */
export const Checks = ({ checks }: { checks: Check[] }) => (
  <ul className="rows">
    {[...checks]
      .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state))
      .map(({ id, state, detail, fix }) => (
        <li key={id}>
          <Badge tone={STATES[state][0]}>{STATES[state][1]}</Badge>
          <div>
            {detail}
            <p className="quiet">{fix ? <code>{fix}</code> : id}</p>
          </div>
        </li>
      ))}
  </ul>
);
