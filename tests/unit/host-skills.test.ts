// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { hostSkills } from "../../src/commands/host-skills.js";
import { fakeContext, tempTree } from "../helpers.js";

const OWN = "---\nname: brk-new\ndescription: Mine.\n---\n";

/** Runs `brk host skills` for a home folder. */
async function install(home: string, ...args: string[]) {
  const context = fakeContext({ home });
  const code = await runCli(["host", "skills", "--json", ...args], context);
  return { code, ...(JSON.parse(context.out()) as { applied: boolean; files: string[] }) };
}

describe("brk host skills", () => {
  it("installs three skills for each tool, and a second run changes nothing", async () => {
    const home = tempTree();
    const dry = await install(home, "--dry-run");
    expect([dry.applied, dry.files.length, existsSync(path.join(home, ".claude"))]).toEqual([
      false,
      6,
      false,
    ]);
    expect((await install(home)).code).toBe(1);
    expect(await install(home, "--yes")).toMatchObject({ code: 0, applied: true });
    for (const folder of [".claude/skills", ".gemini/config/skills"]) {
      const text = readFileSync(path.join(home, folder, "brk-status", "SKILL.md"), "utf8");
      expect(text).toMatch(/^---\n# Made by Barbarik with `brk host skills`.*\nname: brk-status\n/);
    }
    expect(await install(home, "--yes")).toMatchObject({ applied: false, files: [] });
  });

  it("never replaces a skill that a person wrote, and brings its own up to date", async () => {
    const file = ".claude/skills/brk-new/SKILL.md";
    const old = ".claude/skills/brk-add/SKILL.md";
    const home = tempTree({ [file]: OWN, [old]: "---\n# Made by Barbarik\n---\nOld." });
    expect((await install(home, "--yes")).files).toHaveLength(5);
    expect(readFileSync(path.join(home, file), "utf8")).toBe(OWN);
    expect(readFileSync(path.join(home, old), "utf8")).toContain("name: brk-add");
  });

  it("asks a person first", async () => {
    const context = fakeContext({ interactive: true });
    const flags = { yes: false, json: false, dryRun: false, verbose: false };
    const result = await hostSkills(context, flags, () => Promise.resolve(false));
    expect(result.data.applied).toBe(false);
    expect(context.err()).toContain("brk-new");
  });
});
