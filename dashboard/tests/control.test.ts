// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { describe, expect, it } from "vitest";
import { CATEGORIES, groupsOf } from "../src/lib/inventory";
import type { CommandInfo, Item } from "../src/lib/types";

const item = (id: string, more: Partial<Item> = {}): Item => ({
  ...{ id, title: id, about: "Plays music", category: "media", kind: "app", isInstalled: false },
  ...{ version: null, latest: null, hasUpdate: false, source: null, canInstall: true, page: "" },
  ...more,
});

describe("the apps", () => {
  it("are found by words and by state, also in a group that the page does not know", () => {
    const items = [
      item("vlc", { isInstalled: true, hasUpdate: true }),
      item("spotify"),
      item("odd", { category: "new-group", isInstalled: true }),
    ];
    const ids = (...args: [string, Parameters<typeof groupsOf>[2]]) =>
      groupsOf(items, ...args).flatMap((group) => group.items.map(({ id }) => id));
    expect(ids("", "all")).toEqual(["vlc", "spotify", "odd"]);
    expect(ids("MUSIC spot", "all")).toEqual(["spotify"]);
    expect(ids("", "installed")).toEqual(["vlc", "odd"]);
    expect(ids("", "updates")).toEqual(["vlc"]);
    expect(ids("", "missing")).toEqual(["spotify"]);
  });
});

describe("the real vk", () => {
  it("gives every field that a card shows, in groups that the page knows", () => {
    const main = "node_modules/@itsaorg/vishwakarma/dist/cli/main.js";
    // Without a PATH there is no package manager to ask, and npm may not use the network.
    const { stdout } = spawnSync(process.execPath, [main, "machine", "list", "--json"], {
      encoding: "utf8",
      env: { ...process.env, PATH: "", Path: "", npm_config_offline: "true" },
    });
    const { items } = JSON.parse(stdout) as { items: Item[] };
    const ids = items.map(({ id }) => id);
    expect(ids).toEqual(expect.arrayContaining(["vishwakarma", "barbarik", "vlc", "claude-cli"]));
    const known = CATEGORIES.map(([id]) => id);
    for (const one of items) {
      expect(known, one.id).toContain(one.category);
      expect(Object.keys(one), one.id).toEqual(expect.arrayContaining(Object.keys(item("x"))));
    }
  }, 30_000);
});

describe("the buttons", () => {
  it("start only commands of brk that exist", () => {
    const { stdout } = spawnSync(process.execPath, ["dist/cli/main.js", "commands", "--json"], {
      encoding: "utf8",
    });
    const { commands } = JSON.parse(stdout) as { commands: CommandInfo[] };
    const names = commands.map(({ name }) => name);
    const folder = "dashboard/src";
    const text = readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .map((file) => readFileSync(path.join(folder, file), "utf8"))
      .join("\n");
    const used = [...text.matchAll(/"((?:updates|service|watch|device) [a-z]+)"/g)].map(
      ([, name]) => name,
    );
    expect(used.length).toBeGreaterThan(5);
    expect(used.filter((name) => !names.includes(name ?? ""))).toEqual([]);
  });
});
