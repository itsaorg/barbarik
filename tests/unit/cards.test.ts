// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { branchOf, fits } from "../../src/cards/match.js";
import { runCli } from "../../src/cli/program.js";
import type { Card, CliContext, Exec } from "../../src/types/index.js";
import { exec } from "../../src/util/exec.js";
import { fakeContext, tempTree } from "../helpers.js";

const card: Card = {
  repo: "acme/app",
  number: 7,
  title: "✨ FR: Add login",
  url: null,
  status: "ready",
  priority: null,
  role: null,
  agent: null,
  labels: [],
};
const TASKS = [
  { id: 1, title: "Not yet", status: "backlog" },
  { id: 2, title: "🐞 BUG: Fix login", labels: ["type:bug"], priority: "low" },
  { id: 3, title: "For agy", agent: "agy", priority: "high" },
  { id: 4, title: "Plan it", role: "sutradhar", priority: "medium" },
];

/** Uses the real vk of this repo as the global one, wherever the test repo is. */
const withVk = (cwd: string, overrides: Partial<CliContext> = {}) =>
  fakeContext({ cwd, exec, platform: "win32", env: { Path: process.cwd() }, ...overrides });

async function brk(cwd: string, args: string[], overrides: Partial<CliContext> = {}) {
  const context = withVk(cwd, overrides);
  const code = await runCli([...args, "--json"], context);
  return { code, data: JSON.parse(context.out()) as Record<string, unknown>, err: context.err() };
}

/** A repo without GitHub, with a develop branch and a few tasks. Its worktrees go next to it. */
function localRepo(): string {
  const skill = "---\nname: hello\ndescription: Says hello.\n---\n";
  const root = path.join(
    tempTree({
      "app/.agents/tasks.json": { tasks: TASKS },
      "app/.agents/skills/hello/SKILL.md": skill,
      "app/.claude/skills/.gitignore": "# Made by Barbarik\n/hello\n",
    }),
    "app",
  );
  const git = (...args: string[]) => {
    const user = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
    const result = exec("git", [...user, "-c", "commit.gpgsign=false", ...args], root);
    expect(result.code, result.stderr).toBe(0);
  };
  git("init", "-q", "-b", "develop");
  git("add", "--all");
  git("commit", "-qm", "first");
  return root;
}

const task = (root: string, id: number) =>
  (
    JSON.parse(readFileSync(path.join(root, ".agents/tasks.json"), "utf8")) as {
      tasks: { id: number; status?: string; agent?: string }[];
    }
  ).tasks.find((item) => item.id === id);

describe("cards", () => {
  it("fit an agent and a role", () => {
    expect(fits(card, {})).toBe(true);
    expect(fits(card, { agent: "claude", role: "shilpi" })).toBe(true);
    expect(fits({ ...card, agent: "agy" }, { agent: "claude" })).toBe(false);
    expect(fits({ ...card, role: "chari" }, { role: "shilpi" })).toBe(false);
    expect(fits({ ...card, status: "blocked" }, {})).toBe(false);
  });

  it("get a branch name that vk accepts", () => {
    const name = (title: string) => branchOf({ ...card, title }).name;
    expect(name("✨ FR: Add login")).toBe("7-add-login");
    expect(name("Über die Brücke: Teil 2!")).toBe("7-uber-die-brucke-teil-2");
    expect(name("प्रश्न")).toBe("7-card");
    expect(name(`a ${"long ".repeat(20)}`)).toMatch(/^.{1,50}(?<!-)$/);
    expect(branchOf({ ...card, labels: ["✨ type:bug"] }).type).toBe("bugfix");
  });
});

describe("brk next", () => {
  it("returns only ready cards that fit, in a repo without GitHub", async () => {
    const root = localRepo();
    const numbers = async (...args: string[]) =>
      ((await brk(root, ["next", ...args])).data.cards as Card[]).map(({ number }) => number);
    expect(await numbers()).toEqual([3, 4, 2]);
    expect(await numbers("--agent", "claude")).toEqual([4, 2]);
    expect(await numbers("--agent", "claude", "--role", "shilpi")).toEqual([2]);
  });

  /** A vk whose board answers with these lists, one after the other. */
  function board(answers: (Card[] | null | "fails")[]): { exec: Exec; asked: string[][] } {
    const asked: string[][] = [];
    const reply = (data: object, code = 0) => ({ code, stdout: JSON.stringify(data), stderr: "" });
    return {
      asked,
      exec: (_file, args) => {
        if (args[1] === "info") {
          return reply({ ok: true, owner: "acme", repo: "app" });
        }
        asked.push(args.slice(2));
        const cards = answers[Math.min(asked.length, answers.length) - 1];
        if (cards === "fails") {
          return reply({ ok: false, error: { message: "offline" } }, 1);
        }
        const etag = `e${String(asked.length)}`;
        return reply({ ok: true, changed: !!cards, etag, ...(cards ? { cards } : {}) });
      },
    };
  }

  it("shows this repo, or every repo with --all", async () => {
    const other = { ...card, number: 8, repo: "acme/other" };
    const count = async (...args: string[]) => {
      const { data } = await brk(tempTree(), ["next", ...args], board([[card, other]]));
      return (data.cards as Card[]).length;
    };
    expect(await count()).toBe(1);
    expect(await count("--all")).toBe(2);
  });

  it("asks every 60 seconds, slows to 5 minutes, and speeds up after a change", async () => {
    const waits: number[] = [];
    const sleep = (seconds: number) => {
      waits.push(seconds);
      return Promise.resolve();
    };
    const vk = board([[], null, "fails", null, null, null, null, null, [], null, [card]]);
    const { code, data } = await brk(tempTree(), ["next", "--watch"], { exec: vk.exec, sleep });
    expect(code).toBe(0);
    expect(data.cards).toHaveLength(1);
    expect(waits).toEqual([60, 90, 90, 135, 202.5, 300, 300, 300, 60, 90]);
    expect(vk.asked[1]).toContain("e1");
  });

  it("stops after the timeout, and when the board keeps failing", async () => {
    const late = await brk(tempTree(), ["next", "--watch", "--timeout", "3"], board([[], null]));
    expect(late).toMatchObject({ code: 0, data: { cards: [] } });
    const offline = await brk(tempTree(), ["next", "--watch"], board([[], "fails"]));
    expect(offline.code).toBe(1);
    expect((await brk(tempTree(), ["next", "--timeout", "soon"], board([[]]))).code).toBe(1);
  });
});

describe("brk claim", () => {
  it("lets exactly one of two agents win", async () => {
    const root = localRepo();
    let rival: { code: number } | undefined;
    const context = withVk(root);
    // The rival claims the card after this agent has seen that it is ready.
    const between: Exec = (file, args, cwd, options) => {
      if (args[1] === "gh:issue:claim" && !rival) {
        const { code } = exec(file, [...args.slice(0, 4), "agy", "--yes"], cwd);
        rival = { code: code ?? -1 };
      }
      return exec(file, args, cwd, options);
    };
    context.exec = between;
    expect(await runCli(["claim", "2", "--agent", "claude", "--json"], context)).toBe(2);
    expect(rival).toEqual({ code: 0 });
    expect(task(root, 2)).toMatchObject({ status: "in-progress", agent: "agy" });
  });

  it("takes the role of the card, and changes nothing in a dry run", async () => {
    const root = localRepo();
    const dry = await brk(root, ["claim", "#4", "--agent", "claude", "--dry-run"]);
    expect(dry).toMatchObject({ code: 0, data: { role: "sutradhar", dryRun: true } });
    expect(task(root, 4)?.status).toBeUndefined();
    expect((await brk(root, ["claim", "4", "--agent", "claude"])).code).toBe(0);
    expect(task(root, 4)).toMatchObject({ agent: "claude", role: "sutradhar" });
    expect((await brk(root, ["claim", "x", "--agent", "claude"])).code).toBe(1);
  });
});

describe("brk dispatch", () => {
  it("claims the first card that fits and opens its worktree", async () => {
    const root = localRepo();
    const args = ["dispatch", "--agent", "claude", "--role", "shilpi"];
    const dry = await brk(root, [...args, "--dry-run"]);
    expect(dry.data).toMatchObject({ branch: "bugfix/2-fix-login", dryRun: true });
    expect(task(root, 2)?.status).toBeUndefined();
    expect(readdirSync(path.dirname(root))).toEqual(["app"]);
    const { code, data } = await brk(root, args);
    expect(code).toBe(0);
    expect(existsSync(path.join(data.path as string, ".claude/skills/hello/SKILL.md"))).toBe(true);
    expect(task(root, 2)).toMatchObject({ status: "in-progress", agent: "claude" });
    expect((await brk(root, args)).code).toBe(2);
  });

  it("releases the claim when the worktree fails to open", async () => {
    const root = localRepo();
    const failing = (alsoRelease: boolean): Exec => {
      return (file, args, cwd, options) => {
        const start = args[1] === "gf:feature:start" && !args.includes("--dry-run");
        const release = args[1] === "gh:issue:move" && alsoRelease;
        return start || release
          ? { code: 1, stdout: "", stderr: "disk full" }
          : exec(file, args, cwd, options);
      };
    };
    const args = ["dispatch", "4", "--agent", "claude"];
    const released = await brk(root, args, { exec: failing(false) });
    expect(released.code).toBe(1);
    expect(released.err).toMatch(/disk full\nThe claim is released again/);
    expect(task(root, 4)).toMatchObject({ status: "ready", agent: null });
    const stuck = await brk(root, args, { exec: failing(true) });
    expect(stuck.err).toContain("Release it with: vk gh:issue:move 4 --status ready");
  });

  it("does not claim a card that already has a branch, and takes the next one", async () => {
    const root = localRepo();
    exec("git", ["branch", "feature/4-plan-it"], root);
    expect((await brk(root, ["dispatch", "4", "--agent", "claude"])).code).toBe(2);
    expect(task(root, 4)?.status).toBeUndefined();
    const { data } = await brk(root, ["dispatch", "--agent", "claude"]);
    expect(data).toMatchObject({ branch: "bugfix/2-fix-login" });
    expect(data.warnings).toEqual([expect.stringContaining("Skipped #4")]);
  });
});
