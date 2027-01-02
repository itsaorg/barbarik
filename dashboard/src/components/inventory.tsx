// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { FILTERS, groupsOf, type Filter } from "@/lib/inventory";
import type { Item } from "@/lib/types";
import { ItemCard } from "./item-card";
import { Empty } from "./ui";

/** Cards by group, with a search and the four views. */
export function Inventory({ items, what }: { items: Item[]; what: string }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const groups = groupsOf(items, search, filter);
  return (
    <>
      <div className="filters">
        <label className="search">
          <Search aria-hidden />
          <input
            type="search"
            aria-label={`Search ${what}`}
            placeholder={`Search ${what}`}
            value={search}
            onChange={({ currentTarget }) => {
              setSearch(currentTarget.value);
            }}
          />
        </label>
        <div className="tabs" role="group" aria-label="Show">
          {(Object.keys(FILTERS) as Filter[]).map((id) => (
            <button
              key={id}
              type="button"
              className="plain"
              aria-pressed={filter === id}
              onClick={() => {
                setFilter(id);
              }}
            >
              {FILTERS[id].title} <span>{items.filter(FILTERS[id].test).length}</span>
            </button>
          ))}
        </div>
      </div>
      {groups.length === 0 && <Empty>Nothing matches.</Empty>}
      {groups.map(({ id, title, items: shown }) => (
        <section key={id} className="group">
          <h2>{title}</h2>
          <div className="item-grid">
            {shown.map((item) => (
              <ItemCard key={item.id} item={item} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
