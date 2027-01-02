// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { parseConfig } from "../../src/config/load.js";
import { parseDevice } from "../../src/device/profile.js";
import { allowance } from "../../src/rules/allowance.js";
import { needPerson } from "../../src/rules/person-paths.js";
import { exec } from "../../src/util/exec.js";
import { fakeContext, tempTree } from "../helpers.js";

const rulesOf = (rules?: unknown) => parseConfig(rules ? { rules } : {}, "test").rules;
const ALL = { claude: {}, antigravity: {}, grok: {} };
const deviceOf = (raw: unknown) => parseDevice(raw, "test");

describe("the rules in brk.json", () => {
  it("are optional, and allow every agent without limits", () => {
    expect(rulesOf()).toEqual({ agents: ["claude", "antigravity", "grok"], personPaths: [] });
  });

  it.each([
    [{ agents: ["gpt"] }, /rules\.agents\.0: Use claude/],
    [{ minutesPerRun: 0 }, /rules\.minutesPerRun/],
    [{ merge: true }, /merge/],
    [{ personPaths: ["/etc"] }, /personPaths\.0: Use a path/],
    [{ personPaths: ["!db/"] }, /personPaths\.0/],
    [{ personPaths: ["a/../b"] }, /personPaths\.0/],
    [{ personPaths: ["db\\x"] }, /personPaths\.0/],
  ])("refuse %j", (rules, why) => {
    expect(() => rulesOf(rules)).toThrow(why);
  });
});

describe("the stricter one", () => {
  it.each(["minutesPerRun", "turnsPerRun", "atOnce"] as const)("wins for %s", (name) => {
    const limits = (repo: number | undefined, own: number) =>
      allowance(rulesOf({ [name]: repo }), deviceOf({ limits: { [name]: own } })).limits?.[name];
    expect(limits(5, 7)).toBe(5);
    expect(limits(8, 6)).toBe(6);
    expect(limits(undefined, 6)).toBe(6);
  });

  it("wins for the runs a day", () => {
    const runs = (repo: number | undefined, own: number) =>
      allowance(
        rulesOf({ runsPerDay: repo }),
        deviceOf({ agents: { claude: { runsPerDay: own } } }),
      ).agents.claude?.runsPerDay;
    expect([runs(3, 9), runs(9, 3), runs(undefined, 3)]).toEqual([3, 3, 3]);
  });

  it("needs a yes for an agent from both", () => {
    const names = (repo: unknown, own: unknown) =>
      Object.keys(allowance(rulesOf(repo), own ? deviceOf(own) : null).agents);
    expect(
      names({ agents: ["claude", "grok"] }, { agents: { grok: {}, antigravity: {} } }),
    ).toEqual(["grok"]);
    expect(names({ agents: [] }, { agents: ALL })).toEqual([]);
    expect(names(undefined, { agents: ALL })).toHaveLength(3);
    expect(names(undefined, null)).toEqual([]);
  });

  it("keeps the hours of the person", () => {
    expect(allowance(rulesOf(), deviceOf({ hours: "09:00-18:00" })).hours).toBe("09:00-18:00");
  });
});

describe("files that need a person", () => {
  it.each([
    [".github/workflows/ci.yml", [], true],
    [".github/workflows/deep/.hidden", [], true],
    [".GitHub\\Workflows\\ci.yml", [], true],
    ["./.barbarik/brk.json", [], true],
    [".vishwakarma/vk.json", [], true],
    [".github/actions/x/action.yml", [], true],
    ["AGENTS.md", [], true],
    ["CLAUDE.md", [], true],
    [".agents/skills/sankalpa/SKILL.md", [], true],
    [".claude/skills/sankalpa/SKILL.md", [], true],
    [".agents/agents/shilpi.md", [], true],
    [".claude/agents/shilpi.md", [], true],
    [".github/workflows-notes.md", [], false],
    ["src/a.ts", [], false],
    ["db/a/.env", ["db/"], true],
    ["db", ["db/"], true],
    ["dbx/a", ["db/"], false],
    ["db/a.sql", ["db/*"], true],
    ["a/b/c.sql", ["**/*.sql"], true],
    ["c.sql", ["**/*.sql"], true],
    ["c.sqlx", ["**/*.sql"], false],
    ["src/a.ts", ["src/?.ts"], true],
    ["src/ab.ts", ["src/?.ts"], false],
    ["a+b(1).ts", ["a+b(1).ts"], true],
  ])("%s with %j: %s", (file, own, isFlagged) => {
    expect(needPerson([file], own)).toEqual(isFlagged ? [file] : []);
  });
});

describe("brk rules", () => {
  const FILE = ".barbarik/brk.json";
  const git = (cwd: string, ...args: string[]) => {
    const names = ["-c", "user.name=T", "-c", "user.email=t@example.com"];
    const result = exec("git", [...names, ...args], cwd);
    expect(result.code, result.stderr).toBe(0);
  };
  const save = (cwd: string, rules: unknown) => {
    writeFileSync(
      path.join(cwd, FILE),
      typeof rules === "string" ? rules : JSON.stringify({ rules }),
    );
    git(cwd, "add", "--all");
    git(cwd, "commit", "--quiet", "--no-verify", "-m", "rules");
  };
  /** An origin, and a clone of it. */
  function setup() {
    const origin = tempTree({ [FILE]: { rules: { agents: ["claude"], minutesPerRun: 30 } } });
    git(origin, "init", "--quiet", "--initial-branch=trunk");
    git(origin, "add", "--all");
    git(origin, "commit", "--quiet", "--no-verify", "-m", "one");
    const parent = tempTree();
    git(parent, "clone", "--quiet", origin, "clone");
    const clone = path.join(parent, "clone");
    const home = tempTree({ ".barbarik/device.json": { agents: ALL } });
    const rules = async (...files: string[]) => {
      const context = fakeContext({ cwd: clone, home, exec });
      const code = await runCli(["rules", ...files, "--json"], context);
      return { code, data: JSON.parse(context.out()) as Record<string, unknown> };
    };
    return { origin, clone, rules };
  }

  it("does not let a branch loosen the rules, and sees new ones at once", async () => {
    const { origin, clone, rules } = setup();
    git(clone, "switch", "--quiet", "-c", "feature/loose");
    save(clone, { minutesPerRun: 700 });
    // Even a changed copy of the remote branch does not count.
    git(clone, "update-ref", "refs/remotes/origin/trunk", "HEAD");
    const first = (await rules()).data;
    expect(first).toMatchObject({ limits: { minutesPerRun: 30 } });
    expect(Object.keys(first.agents as object)).toEqual(["claude"]);
    save(origin, { minutesPerRun: 10, personPaths: ["db/"] });
    const { data } = await rules("db/a.sql", "src/a.ts", FILE);
    expect(data).toMatchObject({ limits: { minutesPerRun: 10 }, needPerson: ["db/a.sql", FILE] });
    expect(data.from).toMatch(/^trunk on origin/);
  });

  it("uses the defaults when the default branch has no config", async () => {
    const { origin, rules } = setup();
    git(origin, "rm", "--quiet", FILE);
    git(origin, "commit", "--quiet", "--no-verify", "-m", "none");
    expect((await rules()).data).toMatchObject({ limits: { minutesPerRun: 60 } });
  });

  it("stops when origin is broken or gone, and does not guess", async () => {
    const { origin, clone, rules } = setup();
    save(origin, "{");
    expect((await rules()).data.error).toMatchObject({
      message: expect.stringContaining("not valid JSON") as string,
    });
    git(clone, "remote", "set-url", "origin", path.join(clone, "gone"));
    const { code, data } = await rules();
    expect(code).toBe(1);
    expect(data.error).toMatchObject({
      message: expect.stringContaining("Could not read the rules") as string,
    });
    git(clone, "remote", "remove", "origin");
    expect((await rules()).data.from).toMatch(/no origin/);
  });
});
