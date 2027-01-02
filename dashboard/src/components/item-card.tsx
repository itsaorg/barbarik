// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { ArrowUp, Download } from "lucide-react";
import { actionsOf, whyItStays } from "@/lib/inventory";
import { useTaskOf, runTask } from "@/lib/tasks";
import type { Item } from "@/lib/types";
import { SureButton } from "./sure-button";
import { Badge } from "./ui";
import { UninstallButton } from "./uninstall-button";

/** A colour that stays the same for one name. */
const hueOf = (text: string): number =>
  Array.from(text).reduce((sum, letter) => (sum * 31 + (letter.codePointAt(0) ?? 0)) % 360, 7);

export const Letters = ({ id, title }: { id: string; title: string }) => (
  <svg className="letters" viewBox="0 0 42 42" aria-hidden="true">
    <rect width="42" height="42" rx="10" fill={`hsl(${String(hueOf(id))} 45% 38%)`} />
    <text x="21" y="27" textAnchor="middle">
      {title.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2)}
    </text>
  </svg>
);

/** Installs, updates or uninstalls one thing. */
export function ItemButton({ item }: { item: Item }) {
  const { id, title, isInstalled, page, latest } = item;
  const task = useTaskOf(id);
  if (task) {
    return <Badge tone="busy">{task.state === "waiting" ? "Waits" : "Working on it"}</Badge>;
  }
  const actions = actionsOf(item);
  const why = whyItStays(item);
  if (actions.length === 0 && why === null) {
    return isInstalled ? null : (
      <a href={page} target="_blank" rel="noreferrer">
        Download page
      </a>
    );
  }
  return (
    <div className="item-actions">
      {actions.includes("update") && (
        <SureButton
          question="Yes, update"
          label={`Update ${title}`}
          onSure={() => {
            void runTask({
              ...{ title: `Update ${title} to ${latest ?? "the newest"}`, ids: [id] },
              ...{ tool: "vk", name: "machine update", values: { tools: [id] } },
            });
          }}
        >
          <ArrowUp aria-hidden /> Update
        </SureButton>
      )}
      {actions.includes("install") && (
        <SureButton
          className="plain"
          question="Yes, install"
          label={`Install ${title}`}
          onSure={() => {
            void runTask({
              ...{ title: `Install ${title}`, ids: [id] },
              ...{ tool: "vk", name: "machine install", values: { tools: [id] } },
            });
          }}
        >
          <Download aria-hidden /> Install
        </SureButton>
      )}
      {actions.includes("uninstall") && <UninstallButton item={item} />}
      {why !== null && <p className="quiet">{why}</p>}
    </div>
  );
}

const versionOf = ({ isInstalled, hasUpdate, version, latest, source }: Item): string =>
  !isInstalled
    ? "Not installed"
    : hasUpdate
      ? `${version ?? "Old version"} → ${latest ?? ""}`
      : source === "store"
        ? `${version ?? "Installed"}, updated by the Store`
        : (version ?? "Installed");

/** One app or tool, with what can be done to it. */
export const ItemCard = ({ item }: { item: Item }) => (
  <article className="item" data-installed={item.isInstalled}>
    <Letters id={item.id} title={item.title} />
    <div className="item-text">
      <h3>{item.title}</h3>
      <p className="quiet">{item.about}</p>
      <Badge tone={item.hasUpdate ? "warn" : item.isInstalled ? "good" : "plain"}>
        {versionOf(item)}
      </Badge>
    </div>
    <ItemButton item={item} />
  </article>
);
