// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { COLUMNS, columnOf } from "@/lib/cards";
import { slug } from "@/lib/format";
import { useAnswer } from "@/lib/questions";
import { STEPS } from "@/lib/steps";
import { askAgain, openCommand } from "@/lib/store";
import type { Card, Pull } from "@/lib/types";
import { Badge, Empty, GitHubLink, PageHead, Panel, Waiting, type Tone } from "@/components/ui";

const CHECKS: Record<string, [tone: Tone, text: string]> = {
  green: ["good", "Checks passed"],
  failed: ["bad", "A check failed"],
  pending: ["busy", "Checks run"],
};

function CardBox({ card, isHere }: { card: Card; isHere: boolean }) {
  const { number, title, url, repo, assignees, priority, agent } = card;
  const id = String(number);
  return (
    <li className="card">
      <p className="quiet">
        {repo.split("/").at(-1)} #{number}
      </p>
      <GitHubLink url={url}>{title}</GitHubLink>
      <p className="chips">
        {priority && <span>{priority}</span>}
        {agent && <span>{agent}</span>}
        {assignees.map((who) => (
          <span key={who}>@{who}</span>
        ))}
      </p>
      {isHere && (
        <p className="actions">
          <button
            type="button"
            className="link"
            onClick={() => {
              openCommand("brk", "dispatch", { number: id });
            }}
          >
            Hand over
          </button>
          <button
            type="button"
            className="link"
            onClick={() => {
              openCommand("vk", "gf:feature:start", {
                ...{ name: `${id}-${slug(title)}`, "--issue": id },
              });
            }}
          >
            Branch
          </button>
          <button
            type="button"
            className="link"
            onClick={() => {
              openCommand("vk", "gh:issue:move", { number: id });
            }}
          >
            Move
          </button>
        </p>
      )}
    </li>
  );
}

function Board({ repo }: { repo: string | null }) {
  const { data, problem } = useAnswer<{ cards: Card[] }>("vk", "gh:issue:list");
  const [isAll, setAll] = useState(false);
  const isHere = (card: Card): boolean => card.repo.toLowerCase() === repo?.toLowerCase();
  const cards = data?.cards.filter((card) => isAll || isHere(card)) ?? [];
  return (
    <Panel
      title={isAll ? "Board of every repo" : `Board of ${repo ?? "this folder"}`}
      aside={
        <label className="check">
          <input
            type="checkbox"
            checked={isAll}
            onChange={({ currentTarget }) => {
              setAll(currentTarget.checked);
            }}
          />
          Every repo
        </label>
      }
    >
      {data ? (
        <div className="board">
          {COLUMNS.map(({ id, title }) => {
            const inside = cards.filter((card) => columnOf(card) === id);
            return (
              <section key={id} className="lane" data-part={id} aria-label={title}>
                <h3>
                  {title} <span className="quiet">{inside.length}</span>
                </h3>
                <ul>
                  {inside.map((card) => (
                    <CardBox
                      key={`${card.repo}#${String(card.number)}`}
                      card={card}
                      isHere={isHere(card)}
                    />
                  ))}
                </ul>
                {inside.length === 0 && <p className="lane-empty">No card</p>}
              </section>
            );
          })}
        </div>
      ) : (
        <Waiting problem={problem} />
      )}
    </Panel>
  );
}

function Pulls() {
  const { data, problem } = useAnswer<{ pulls: Pull[] }>("vk", "gh:pr:list");
  if (!data) {
    return <Waiting problem={problem} />;
  }
  if (data.pulls.length === 0) {
    return <Empty>No pull request is open in this repo.</Empty>;
  }
  return (
    <ul className="rows">
      {data.pulls.map(({ number, title, url, checkState, review, conflict, draft }) => {
        const [tone, text] = CHECKS[checkState] ?? ["plain", "No checks"];
        const values = { number: String(number) };
        return (
          <li key={number}>
            <Badge tone={tone}>{text}</Badge>
            <div>
              <GitHubLink url={url}>
                #{number} {title}
              </GitHubLink>
              <p className="chips">
                {draft && <span>Draft</span>}
                {conflict && <span>Has a conflict</span>}
                {review === "approved" && <span>Approved</span>}
                {review === "changes-requested" && <span>Changes requested</span>}
              </p>
            </div>
            <p className="actions">
              <button
                type="button"
                className="link"
                onClick={() => {
                  openCommand("vk", "gh:pr:checks", values);
                }}
              >
                Show the checks
              </button>
              <button
                type="button"
                className="link"
                onClick={() => {
                  openCommand("vk", "gh:pr:review:merge", values);
                }}
              >
                Review and merge
              </button>
            </p>
          </li>
        );
      })}
    </ul>
  );
}

export default function Work() {
  const info = useAnswer<{ owner: string | null; repo: string | null }>("vk", "info");
  const repo = info.data?.owner && info.data.repo ? `${info.data.owner}/${info.data.repo}` : null;
  return (
    <>
      <PageHead title="Work" about="From an idea to a release, in the folder above.">
        <button type="button" className="plain" onClick={askAgain}>
          Ask GitHub again
        </button>
      </PageHead>
      <ol className="steps">
        {STEPS.map(({ title, name, about, values }) => (
          <li key={name}>
            <button
              type="button"
              onClick={() => {
                openCommand("vk", name, values);
              }}
            >
              <strong>{title}</strong>
              <span>{about}</span>
            </button>
          </li>
        ))}
      </ol>
      {info.data && repo === null ? (
        <Panel title="Board">
          <Empty>This folder has no repo on GitHub, so there are no cards.</Empty>
        </Panel>
      ) : (
        <>
          <Panel title="Open pull requests">
            <Pulls />
          </Panel>
          <Board repo={repo} />
        </>
      )}
    </>
  );
}
