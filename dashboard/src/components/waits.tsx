// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { openCommand } from "@/lib/store";
import type { PanelState, ToolState } from "@/lib/types";
import { Badge, Empty, GitHubLink, type Tone } from "./ui";

interface Wait {
  tone: Tone;
  word: string;
  text: string;
  detail?: string;
  url?: string;
}

/** Everything that waits for a person, or that explains why nothing happens. */
function waitsOf({ status }: PanelState, tools: ToolState[]): Wait[] {
  return [
    ...tools
      .filter(({ state }) => state === "problem")
      .map(({ title, detail, fix }) => ({
        ...{ tone: "bad" as const, word: "Tool", text: `${title}: ${detail}` },
        ...(fix ? { detail: fix } : {}),
      })),
    ...status.pulls
      .filter(({ needsPerson }) => needsPerson)
      .map(({ pull, url }) => ({
        ...{ tone: "warn" as const, word: "Pull request", text: pull, url },
        detail: "An agent could not repair it, so it needs you",
      })),
    ...status.reviews
      .filter(({ file }) => file !== null)
      .map(({ repo, number, url, file }) => ({
        ...{ tone: "warn" as const, word: "Review", text: `${repo}#${String(number)}`, url },
        detail: `A draft of your review is in ${file ?? ""}`,
      })),
    ...status.notes.map((text) => ({ tone: "warn" as const, word: "Note", text })),
    ...status.reasons.map((text) => ({ tone: "plain" as const, word: "Waits", text })),
    ...status.unfinished.map(({ card, path }) => ({
      ...{ tone: "plain" as const, word: "Not finished", text: card, detail: `In ${path}` },
    })),
  ];
}

/** What is left to do until agents take cards by themselves. */
const stepsOf = ({
  status,
  watched,
}: PanelState): { text: string; detail: string; name: string }[] => [
  ...(status.agents.length === 0
    ? [
        {
          ...{ text: "Allow an agent", name: "device set" },
          detail: "Such as claude, and how you pay for it",
        },
      ]
    : []),
  ...(watched.length === 0
    ? [
        {
          ...{ text: "Watch a repo", name: "watch add" },
          detail: "Agents then take the cards that are yours there",
        },
      ]
    : []),
  ...(status.running
    ? []
    : [
        {
          ...{ text: "Start the agents", name: "service on" },
          detail: "Now, and at every login",
        },
      ]),
];

export function Waits({ state, tools }: { state: PanelState; tools: ToolState[] }) {
  const waits = waitsOf(state, tools);
  const steps = stepsOf(state);
  return waits.length + steps.length === 0 ? (
    <Empty>Nothing needs you right now.</Empty>
  ) : (
    <ul className="rows narrow">
      {steps.map(({ text, detail, name }) => (
        <li key={name}>
          <Badge tone="busy">Next step</Badge>
          <div>
            <button
              type="button"
              className="link"
              onClick={() => {
                openCommand("brk", name);
              }}
            >
              {text}
            </button>
            <p className="quiet">{detail}</p>
          </div>
        </li>
      ))}
      {waits.map(({ tone, word, text, detail, url }) => (
        <li key={`${word} ${text}`}>
          <Badge tone={tone}>{word}</Badge>
          <div>
            <GitHubLink url={url ?? null}>{text}</GitHubLink>
            {detail && <p className="quiet">{detail}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}
