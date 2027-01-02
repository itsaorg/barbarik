// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { showAgo, plural } from "@/lib/format";
import { usePanel } from "@/lib/store";
import { runTask, useTaskOf } from "@/lib/tasks";
import type { PanelState, Update } from "@/lib/types";
import { Letters } from "@/components/item-card";
import { ScheduleChoice } from "@/components/schedule-choice";
import { SureButton } from "@/components/sure-button";
import { Badge, Empty, PageHead, Panel, Waiting } from "@/components/ui";

const LATER = [
  { days: "1", title: "Remind me tomorrow" },
  { days: "7", title: "Remind me in a week" },
];

const install = (updates: Update[]): void => {
  const ids = updates.map(({ id }) => id);
  const title = updates.length === 1 ? (updates[0]?.title ?? "") : plural(ids.length, "update");
  void runTask({
    ...{ title: `Install ${title}`, ids, tool: "brk", name: "updates install", values: { ids } },
  });
};

function Row({
  update,
  isSkipped,
  isChosen,
  onChoose,
}: {
  update: Update;
  isSkipped: boolean;
  isChosen: boolean;
  onChoose: () => void;
}) {
  const { id, title, kind, version, latest } = update;
  const task = useTaskOf(id);
  return (
    <li className="update" data-skipped={isSkipped}>
      <input
        type="checkbox"
        aria-label={`Choose ${title}`}
        checked={isChosen}
        disabled={isSkipped}
        onChange={onChoose}
      />
      <Letters id={id} title={title} />
      <div>
        <strong>{title}</strong>
        <p className="quiet">
          {kind === "app" ? "App" : "Tool"}, {version ?? "old version"} → {latest}
        </p>
      </div>
      {task ? (
        <Badge tone="busy">{task.state === "waiting" ? "Waits" : "Working on it"}</Badge>
      ) : (
        <div className="buttons">
          {!isSkipped && (
            <SureButton
              question="Yes, update"
              label={`Update ${title}`}
              onSure={() => {
                install([update]);
              }}
            >
              Update
            </SureButton>
          )}
          <button
            type="button"
            className="plain"
            aria-label={isSkipped ? `Count ${title} again` : `Skip this version of ${title}`}
            onClick={() => {
              void runTask({
                title: isSkipped ? `Count ${title} again` : `Skip ${title} ${latest}`,
                ...{ tool: "brk", name: "updates skip" },
                values: { ids: [id], ...(isSkipped ? { "--undo": [] } : {}) },
              });
            }}
          >
            {isSkipped ? "Count it again" : "Skip this version"}
          </button>
        </div>
      )}
    </li>
  );
}

function List({ updates: { updates, skipped, checkedAt } }: Pick<PanelState, "updates">) {
  const [ticked, setTicked] = useState<string[]>([]);
  const isSkipped = ({ id, latest }: Update): boolean => skipped[id] === latest;
  const open = updates.filter((update) => !isSkipped(update));
  const chosen = open.filter(({ id }) => ticked.includes(id));
  // Without a tick, the button is about all of them.
  const wanted = chosen.length > 0 ? chosen : open;
  const count = plural(wanted.length, "update");
  if (updates.length === 0) {
    return (
      <Empty>
        {checkedAt === null
          ? "Nobody looked yet. Press Look now."
          : "Everything that vk knows is up to date."}
      </Empty>
    );
  }
  return (
    <>
      <div className="buttons">
        <SureButton
          disabled={open.length === 0}
          question={`Yes, install ${count}`}
          onSure={() => {
            install(wanted);
          }}
        >
          {chosen.length > 0 ? `Install ${count}` : `Install all ${count}`}
        </SureButton>
        {LATER.map(({ days, title }) => (
          <button
            key={days}
            type="button"
            className="plain"
            onClick={() => {
              void runTask({
                title,
                ...{ tool: "brk", name: "updates later", values: { "--days": [days] } },
              });
            }}
          >
            {title}
          </button>
        ))}
      </div>
      <ul className="updates">
        {[...open, ...updates.filter(isSkipped)].map((update) => (
          <Row
            key={update.id}
            update={update}
            isSkipped={isSkipped(update)}
            isChosen={chosen.includes(update)}
            onChoose={() => {
              setTicked((old) =>
                old.includes(update.id)
                  ? old.filter((id) => id !== update.id)
                  : [...old, update.id],
              );
            }}
          />
        ))}
      </ul>
    </>
  );
}

export default function Updates() {
  const state = usePanel((panel) => panel.state);
  const looking = useTaskOf("updates-check");
  if (!state) {
    return <Waiting problem="" />;
  }
  const { checkedAt, laterUntil } = state.updates;
  const facts = [
    checkedAt === null ? "Nobody looked yet." : `Last look ${showAgo(checkedAt)}.`,
    laterUntil !== null && new Date(laterUntil) > new Date()
      ? `No message before ${new Date(laterUntil).toLocaleDateString()}.`
      : "",
  ];
  return (
    <>
      <PageHead title="Updates" about={facts.filter(Boolean).join(" ")}>
        <button
          type="button"
          disabled={looking !== undefined}
          onClick={() => {
            void runTask({
              ...{ title: "Look for updates", ids: ["updates-check"] },
              ...{ tool: "brk", name: "updates check" },
            });
          }}
        >
          {looking ? "Looking..." : "Look now"}
        </button>
      </PageHead>
      <Panel title="Ready for you">
        <List updates={state.updates} />
      </Panel>
      <Panel title="When to look">
        <ScheduleChoice state={state} />
      </Panel>
    </>
  );
}
