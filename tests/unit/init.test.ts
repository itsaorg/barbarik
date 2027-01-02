// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import {
  existsSync,
  lstatSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { init } from "../../src/commands/init.js";
import { SUBAGENTS } from "../../src/subagents/catalog.js";
import { exec } from "../../src/util/exec.js";
import { fakeContext, tempTree } from "../helpers.js";

const SKILL = "---\nname: hello\ndescription: Says hello.\n---\n\nSay hello.\n";
const SKILLS = readdirSync("skills");
const LINK = ".claude/skills/hello";

/** Runs brk in a folder and returns its exit code and output. */
async function brk(cwd: string, ...args: string[]) {
  const context = fakeContext({ cwd, exec });
  const code = await runCli(args, context);
  return { code, out: context.out(), err: context.err() };
}

const read = (root: string, file: string) => readFileSync(path.join(root, file), "utf8");
const repo = (files: Record<string, unknown> = {}) => tempTree({ ".git/HEAD": "", ...files });

describe("brk init", () => {
  it("writes each subagent for both tools, and a second run changes nothing", async () => {
    const root = repo();
    expect((await brk(root, "init", "--check")).code).toBe(1);
    expect((await brk(root, "init", "--yes")).code).toBe(0);
    for (const name of Object.keys(SUBAGENTS)) {
      for (const folder of [".claude/agents", ".agents/agents"]) {
        const [first, second] = read(root, `${folder}/${name}.md`).split("\n");
        expect(first).toBe("---");
        expect(second).toMatch(/^# Made by Barbarik/);
      }
    }
    expect((await brk(root, "init", "--check")).code).toBe(0);
    expect((await brk(root, "init", "--yes")).out).toMatch(/Nothing was changed/);
  });

  it("writes the six workflows, and says in each that Barbarik made it", async () => {
    const root = repo();
    await brk(root, "init", "--yes");
    for (const name of SKILLS) {
      const text = read(root, `.claude/skills/${name}/SKILL.md`);
      expect(text).toBe(read(root, `.agents/skills/${name}/SKILL.md`));
      expect(text).toMatch(new RegExp(`^---\\n# Made by Barbarik.*\\nname: ${name}\\n`));
    }
  });

  it("gives chari and parikshak no tool that writes or runs something", async () => {
    const root = repo();
    await brk(root, "init", "--yes");
    for (const name of ["chari", "parikshak"]) {
      expect(read(root, `.claude/agents/${name}.md`)).toContain("\ntools: Read, Grep, Glob\n");
      expect(read(root, `.agents/agents/${name}.md`)).toContain(
        "\ntools:\n  - read_file\n  - send_message\nmainAgent: false\n",
      );
    }
  });

  it("takes the models from brk.json", async () => {
    const root = repo({
      ".barbarik/brk.json": {
        subagents: { chari: { models: ["local"] }, shilpi: { models: ["local", "opus"] } },
      },
    });
    await brk(root, "init", "--yes");
    expect(read(root, ".claude/agents/chari.md")).toContain("\nmodel: inherit\n");
    expect(read(root, ".claude/agents/shilpi.md")).toContain("\nmodel: opus\n");
    expect(read(root, ".agents/agents/shilpi.md")).toContain("\nmodel: pro\n");
  });

  it("keeps what a repo already has", async () => {
    const own = { ".claude/agents/chari.md": "mine", [`${LINK}/SKILL.md`]: "mine" };
    const root = repo({ ...own, ".agents/skills/hello/SKILL.md": SKILL });
    const { code, err } = await brk(root, "init", "--yes");
    expect(code).toBe(0);
    expect(err).toContain(".claude/agents/chari.md is the repo's own");
    for (const file of Object.keys(own)) {
      expect(read(root, file)).toBe("mine");
    }
    expect((await brk(root, "init", "--check")).code).toBe(0);
  });

  it("replaces its own old files", async () => {
    const root = repo();
    await brk(root, "init", "--yes");
    const file = path.join(root, ".claude/agents/chari.md");
    const text = readFileSync(file, "utf8");
    writeFileSync(file, `${text}old`);
    expect((await brk(root, "init", "--check")).out).toContain("Write .claude/agents/chari.md");
    await brk(root, "init", "--yes");
    expect(readFileSync(file, "utf8")).toBe(text);
    writeFileSync(file, text.replaceAll("\n", "\r\n"));
    expect((await brk(root, "init", "--check")).code).toBe(0);
  });

  it("does not add @itsaorg/barbarik to package.json", async () => {
    const manifest = { name: "my-app", devDependencies: {} };
    const root = repo({ "package.json": manifest });
    expect((await brk(root, "init", "--yes")).code).toBe(0);
    expect(JSON.parse(read(root, "package.json"))).toEqual(manifest);
  });

  it("asks a person, and changes nothing without a yes", async () => {
    const cwd = repo();
    const flags = { yes: false, json: false, dryRun: false, verbose: false };
    const context = fakeContext({ cwd, interactive: true });
    const answer = await init(context, flags, () => Promise.resolve(false));
    expect(answer.data.applied).toBe(false);
    expect(context.err()).toContain("Write .claude/agents/chari.md");
    expect((await brk(cwd, "init")).code).toBe(1);
    expect((await brk(cwd, "init", "--dry-run")).out).toMatch(/^Would do this/);
    expect(existsSync(path.join(cwd, ".claude"))).toBe(false);
  });
});

describe("the skill links", () => {
  const withSkill = () => repo({ ".agents/skills/hello/SKILL.md": SKILL });

  it("shows a skill to Claude Code and hides the link from Git", async () => {
    const root = withSkill();
    await brk(root, "init", "--yes");
    expect(lstatSync(path.join(root, LINK)).isSymbolicLink()).toBe(true);
    expect(read(root, `${LINK}/SKILL.md`)).toBe(SKILL);
    expect(read(root, ".claude/skills/.gitignore")).toMatch(/^# Made by Barbarik.*[^]*\n\/hello\n/);
  });

  it("finds a broken link and repairs it", async () => {
    const root = withSkill();
    await brk(root, "init", "--yes");
    // Points the link at a folder that is gone, as after a move of the repo on Windows.
    rmSync(path.join(root, LINK));
    symlinkSync(path.join(root, "gone"), path.join(root, LINK), "junction");
    const check = await brk(root, "init", "--check");
    expect(check.code).toBe(1);
    expect(check.out).toContain(`Link ${LINK} to .agents/skills/hello`);
    await brk(root, "init", "--yes");
    expect(read(root, `${LINK}/SKILL.md`)).toBe(SKILL);
  });

  it("removes the link of a skill that is gone, and never the skill", async () => {
    const root = withSkill();
    await brk(root, "init", "--yes");
    renameSync(path.join(root, ".agents/skills/hello"), path.join(root, "kept"));
    expect((await brk(root, "init", "--check")).code).toBe(1);
    await brk(root, "init", "--yes");
    expect(lstatSync(path.join(root, LINK), { throwIfNoEntry: false })).toBeUndefined();
    expect(read(root, "kept/SKILL.md")).toBe(SKILL);
    expect((await brk(root, "init", "--check")).code).toBe(0);
  });

  it("reports a broken link that somebody else made, and leaves it", async () => {
    const root = repo({ ".claude/skills/own/SKILL.md": "mine" });
    await brk(root, "init", "--yes");
    const other = path.join(root, ".claude/skills/other");
    symlinkSync(path.join(root, "gone"), other, "junction");
    const check = await brk(root, "init", "--check");
    expect(check.code).toBe(1);
    expect(check.err).toContain("broken link that Barbarik did not make");
    await brk(root, "init", "--yes");
    expect(lstatSync(other).isSymbolicLink()).toBe(true);
  });

  it("accepts a repo that links the whole folder", async () => {
    const root = withSkill();
    await brk(root, "init", "--yes");
    rmSync(path.join(root, ".claude/skills"), { recursive: true });
    symlinkSync(path.join(root, ".agents/skills"), path.join(root, ".claude/skills"), "junction");
    expect((await brk(root, "init", "--check")).code).toBe(0);
    expect(read(root, ".agents/skills/hello/SKILL.md")).toBe(SKILL);
  });

  it("works in a fresh clone after brk init", async () => {
    const root = tempTree({ "app/.agents/skills/hello/SKILL.md": SKILL });
    const app = path.join(root, "app");
    const git = (cwd: string, ...args: string[]) => {
      const user = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
      const result = exec("git", [...user, "-c", "commit.gpgsign=false", ...args], cwd);
      expect(result.code, result.stderr).toBe(0);
      return result.stdout;
    };
    git(app, "init", "-q");
    await brk(app, "init", "--yes");
    git(app, "add", "--all");
    expect(git(app, "ls-files", ".claude/skills")).toBe(".claude/skills/.gitignore\n");
    git(app, "commit", "-qm", "test");
    git(root, "clone", "-q", "app", "copy");
    const copy = path.join(root, "copy");
    const { out } = await brk(copy, "init", "--check");
    const links = [...SKILLS, "hello"].sort();
    expect(out).toBe(
      `${links.map((name) => `Link .claude/skills/${name} to .agents/skills/${name}\n`).join("")}Run \`brk init\` to do this.\n`,
    );
    await brk(copy, "init", "--yes");
    expect((await brk(copy, "init", "--check")).code).toBe(0);
    expect(read(copy, `${LINK}/SKILL.md`)).toContain("Say hello.");
    expect(git(copy, "status", "--porcelain")).toBe("");
  });
});
