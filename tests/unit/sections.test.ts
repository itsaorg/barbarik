// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config/load.js";
import { applyChange } from "../../src/subagents/apply.js";
import { planInit } from "../../src/subagents/plan.js";
import { withSection } from "../../src/subagents/sections.js";
import { tempTree } from "../helpers.js";

const read = (root: string, file: string) => readFileSync(path.join(root, file), "utf8");
const plan = (root: string) => planInit(root, loadConfig(root).config);

/** Applies what `brk init` plans for the two files. */
function init(files: Record<string, string>): string {
  const root = tempTree({ ".git/HEAD": "", ...files });
  for (const change of plan(root).changes) applyChange(root, change);
  return root;
}

describe("the part in AGENTS.md and CLAUDE.md", () => {
  it("writes both files, and a second run changes nothing", () => {
    const root = init({});
    expect(read(root, "AGENTS.md")).toContain("## 🤖 Rules for agents");
    expect(read(root, "CLAUDE.md")).toMatch(/\n@AGENTS\.md\n/);
    expect(plan(root)).toEqual({ changes: [], kept: [], problems: [] });
  });

  it("keeps the text around it, with its line endings", () => {
    const root = init({ "AGENTS.md": "# Ours\r\n\r\nBe kind.\r\n", "CLAUDE.md": "# Claude\n" });
    const text = read(root, "AGENTS.md");
    expect(text).toMatch(/^# Ours\r\n\r\nBe kind\.\r\n\r\n<!-- Made by Barbarik/);
    expect(text).not.toMatch(/[^\r]\n/);
    expect(read(root, "CLAUDE.md")).toMatch(/^# Claude\n\n<!-- Made by Barbarik[^]*@AGENTS\.md/);
    expect(plan(root).changes).toEqual([]);
  });

  it("brings an old part up to date in its place", () => {
    const old = withSection("before", "old words") ?? "";
    const fresh = withSection(`${old}\nafter\n`, "new words");
    expect(fresh).toBe(`${withSection("before", "new words") ?? ""}\nafter\n`);
  });

  it("leaves a CLAUDE.md that already points to AGENTS.md", () => {
    const root = init({ "CLAUDE.md": "@AGENTS.md\n\nMore.\n" });
    expect(read(root, "CLAUDE.md")).toBe("@AGENTS.md\n\nMore.\n");
  });

  it("does not guess when one of the two comments is gone", () => {
    const text = (withSection("", "words") ?? "").split("\n").slice(0, 3).join("\n");
    const root = init({ "AGENTS.md": text });
    expect(read(root, "AGENTS.md")).toBe(text);
    expect(plan(root).problems).toEqual([expect.stringContaining("AGENTS.md")]);
  });
});
