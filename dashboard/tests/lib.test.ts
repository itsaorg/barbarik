// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from "node:child_process";
import process from "node:process";
import { describe, expect, it } from "vitest";
import { TOOLS } from "../../src/device/tools";
import { columnOf, statusParts } from "../src/lib/cards";
import {
  baseName,
  isGitHub,
  minutesOf,
  showAgo,
  showBytes,
  showLine,
  slug,
} from "../src/lib/format";
import { actionsOf, whyItStays } from "../src/lib/inventory";
import { STEPS } from "../src/lib/steps";
import { manualOf } from "../src/lib/tasks";
import { commandsOf, TOOL_PAGES } from "../src/lib/tools";
import type { Card, CommandInfo, Item } from "../src/lib/types";

describe("the texts of the pages", () => {
  it("show times and sizes in one short unit", () => {
    const now = Date.parse("2027-01-02T10:00:00Z");
    expect(showAgo("2027-01-02T09:59:50Z", now)).toBe("just now");
    expect(showAgo("2027-01-02T09:15:00Z", now)).toBe("45 min ago");
    expect(showAgo("2027-01-02T04:00:00Z", now)).toBe("6 h ago");
    expect(showAgo("2026-12-30T10:00:00Z", now)).toBe("3 d ago");
    expect(minutesOf("2027-01-02T09:00:00Z", null, now)).toBe(60);
    expect([showBytes(4.2e9), showBytes(482e9), showBytes(2e12)]).toEqual([
      ...["4.2 GB", "482 GB", "2.0 TB"],
    ]);
  });

  it("name a branch after its card, without half a word", () => {
    expect(slug("✨ FR: Show every tool, its version and its sign-in")).toBe(
      "show-every-tool-its-version-and-its",
    );
    expect(slug("🐛 Bug: Crash")).toBe("crash");
    expect(slug("a".repeat(50)).length).toBeLessThanOrEqual(37);
  });

  it("link only to GitHub, and quote what a terminal would split", () => {
    expect(isGitHub("https://github.com/itsaorg")).toBe(true);
    expect(isGitHub("https://github.com.evil.example/")).toBe(false);
    expect(isGitHub("javascript:alert(1)")).toBe(false);
    expect(showLine(["vk", "git:commit", "two words"])).toBe('vk git:commit "two words"');
    expect([baseName("C:\\work\\app"), baseName("/work/app/")]).toEqual(["app", "app"]);
  });
});

describe("the buttons of an item", () => {
  const item = (more: Partial<Item>): Item => ({
    ...{ id: "vlc", title: "VLC", about: "", category: "media", kind: "app", isInstalled: true },
    ...{ version: "1", latest: null, hasUpdate: false, source: "winget", canInstall: true },
    ...{ page: "", canUninstall: true },
    ...more,
  });

  it("offer what fits how it is on this computer", () => {
    expect(actionsOf(item({ isInstalled: false }))).toEqual(["install"]);
    expect(actionsOf(item({ isInstalled: false, canInstall: false }))).toEqual([]);
    expect(actionsOf(item({}))).toEqual(["uninstall"]);
    expect(actionsOf(item({ hasUpdate: true }))).toEqual(["update", "uninstall"]);
    // An older vk says nothing about removing.
    const old = item({});
    delete old.canUninstall;
    expect(actionsOf(old)).toEqual([]);
    expect(whyItStays(old)).toBeNull();
  });

  it("say why vk refuses to remove something", () => {
    for (const id of ["node", "git", "vishwakarma", "barbarik"]) {
      expect(whyItStays(item({ id, canUninstall: false })), id).toMatch(/need it/);
    }
    const store = item({ source: "store", canUninstall: false });
    expect(whyItStays(store)).toMatch(/no package manager/);
    expect(actionsOf(store)).toEqual([]);
    expect(whyItStays(item({}))).toBeNull();
    expect(whyItStays(item({ isInstalled: false, canUninstall: false }))).toBeNull();
  });

  it("keep the text of a removal that is not finished", () => {
    const output = "👉 vlc: manual, Its own uninstaller is still open.\r\n";
    expect(manualOf(output)).toBe("Its own uninstaller is still open.");
    expect(manualOf("👉 vlc (winget): manual, Close it.")).toBe("Close it.");
    expect(manualOf("✅ vlc: removed, done")).toBeNull();
  });
});

describe("the board", () => {
  it("shows every card, also with a status that it does not know", () => {
    const cards = ["ready", null, "new one"].map((status) => ({ status }) as Card);
    expect(cards.map(columnOf)).toEqual(["ready", "backlog", "backlog"]);
    expect(statusParts(cards).reduce((sum, { value }) => sum + value, 0)).toBe(3);
  });
});

describe("the tools", () => {
  it("have a page for everything that brk tools shows", () => {
    const shown = ["vk", "brk", "node", ...TOOLS.map(({ id }) => id)];
    expect(TOOL_PAGES.map(({ id }) => id).sort()).toEqual(shown.sort());
  });

  it("offer only commands that exist, with the fields that they have", () => {
    const read = (main: string): CommandInfo[] => {
      const { stdout } = spawnSync(process.execPath, [main, "commands", "--json"], {
        encoding: "utf8",
      });
      return (JSON.parse(stdout) as { commands: CommandInfo[] }).commands;
    };
    const lists = {
      vk: read("node_modules/@itsaorg/vishwakarma/dist/cli/main.js"),
      brk: read("dist/cli/main.js"),
    };
    const wanted = [
      ...TOOL_PAGES.flatMap(({ actions }) => actions),
      ...STEPS.map((step) => ({ tool: "vk" as const, ...step })),
    ];
    for (const { tool, name, values = {} } of wanted) {
      const command = lists[tool].find((one) => one.name === name);
      expect(command, `${tool} ${name}`).toBeDefined();
      const fields = [
        ...(command?.arguments.map((one) => one.name) ?? []),
        ...(command?.options.map(({ flag }) => flag) ?? []),
      ];
      expect(fields, `${tool} ${name}`).toEqual(expect.arrayContaining(Object.keys(values)));
    }
    const git = TOOL_PAGES.find(({ id }) => id === "git");
    const names = git ? commandsOf(git, lists).map(({ command }) => command.name) : [];
    expect(names).toContain("gf:feature:start");
    expect(names).not.toContain("gh:pr:list");
  });
});
