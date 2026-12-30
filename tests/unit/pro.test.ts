// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { fakeContext, tempTree } from "../helpers.js";
import { fakeGithub, gitRepo } from "../repo.js";

const SKILL = '---\nname: keyword-research\ndescription: "Finds words."\n---\n\nFind words.\n';
const MANIFEST = {
  name: "sample",
  subagents: {
    "seo-writer": { description: "Writes: titles.", access: "write", models: ["haiku"] },
    "seo-reader": { description: "Reads." },
  },
};
const PACK = {
  "pack.json": MANIFEST,
  "skills/keyword-research/SKILL.md": SKILL,
  "skills/keyword-research/lists/words.txt": "one\n",
  "subagents/seo-writer.md": "You write titles.\n",
  "subagents/seo-reader.md": "You read titles.\n",
};
const READER = ".claude/agents/seo-reader.md";
const WORDS = ".agents/skills/keyword-research/lists/words.txt";

/** Every path in a repo, without Git's own files. */
const everything = (root: string) =>
  readdirSync(root, { recursive: true, encoding: "utf8" })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => !/^\.git(\/|$)/.test(file))
    .sort();

function setup(files: Record<string, unknown> = {}, pack: Record<string, unknown> = PACK) {
  const source = gitRepo(pack);
  const github = fakeGithub({ pack: source });
  const { root, git } = gitRepo({ "a.txt": "a", ...files });
  const brk = async (args: string[], cwd = root) => {
    const context = fakeContext({ cwd, exec: github.exec });
    const code = await runCli([...args, "--json"], context);
    const data = JSON.parse(context.out()) as Record<string, unknown>;
    return { code, data, err: context.err() };
  };
  const exclude = () => readFileSync(path.join(root, ".git/info/exclude"), "utf8");
  return { root, git, brk, source, github, exclude };
}

describe("brk pro", () => {
  it("adds a pack that Git ignores, and removes it without a trace", async () => {
    const { root, git, brk, exclude } = setup();
    const before = { files: everything(root), exclude: exclude() };
    const dry = await brk(["pro", "add", "acme/pack", "--dry-run"]);
    expect(dry.data).toMatchObject({ added: false, skills: ["keyword-research"] });
    expect((await brk(["pro", "add", "acme/pack"])).code).toBe(1);
    expect(everything(root)).toEqual(before.files);

    expect((await brk(["pro", "add", "acme/pack", "--yes"])).code).toBe(0);
    const linked = path.join(root, ".claude/skills/keyword-research/SKILL.md");
    expect(readFileSync(linked, "utf8")).toBe(SKILL);
    const writer = readFileSync(path.join(root, ".claude/agents/seo-writer.md"), "utf8");
    expect(writer).toContain('description: "Writes: titles."');
    expect(writer).toMatch(/tools: .*Edit.*\nmodel: haiku/);
    expect(readFileSync(path.join(root, READER), "utf8")).not.toMatch(/Edit|Write|Bash/);
    expect(existsSync(path.join(root, ".agents/agents/seo-reader.md"))).toBe(true);
    git("add", "--all");
    expect(git("status", "--porcelain")).toBe("");
    expect((await brk(["pro", "add", "acme/pack", "--yes"])).err).toContain("already here");

    const plan = await brk(["pro", "remove", "acme/pack", "--dry-run"]);
    expect(plan.data.files).toContain(WORDS);
    expect((await brk(["pro", "remove", "ACME/pack", "--yes"])).code).toBe(0);
    expect(everything(root)).toEqual(before.files);
    expect(exclude()).toBe(before.exclude);
  });

  it("keeps the names of a pack out of the files that brk init writes", async () => {
    const { root, git, brk } = setup();
    await brk(["pro", "add", "acme/pack", "--yes"]);
    await brk(["init", "--yes"]);
    git("add", "--all");
    expect(git("diff", "--cached")).not.toMatch(/keyword-research|seo-/);
    expect((await brk(["init", "--check"])).code).toBe(0);
    await brk(["pro", "remove", "acme/pack", "--yes"]);
    expect((await brk(["init", "--check"])).code).toBe(0);
    expect(existsSync(path.join(root, ".claude/skills/astra/SKILL.md"))).toBe(true);
  });

  it("updates to the newest version, and repairs a missing file", async () => {
    const { root, git, brk, source, github } = setup();
    expect((await brk(["pro", "update"])).data).toMatchObject({ packs: [], updated: false });
    await brk(["pro", "add", "acme/pack", "--yes"]);
    expect((await brk(["pro", "update"])).data.updated).toBe(false);
    rmSync(path.join(root, READER));
    expect((await brk(["pro", "update", "--yes"])).data.updated).toBe(true);
    expect(existsSync(path.join(root, READER))).toBe(true);

    source.git("rm", "-q", "-r", "skills/keyword-research/lists");
    source.write("skills/second/SKILL.md", SKILL);
    source.git("add", "--all");
    source.git("commit", "-qm", "second");
    github.push("pack");
    expect((await brk(["pro", "update", "--dry-run"])).data.packs).toHaveLength(1);
    expect(existsSync(path.join(root, WORDS))).toBe(true);
    await brk(["pro", "update", "acme/pack", "--yes"]);
    expect(existsSync(path.dirname(path.join(root, WORDS)))).toBe(false);
    expect(existsSync(path.join(root, ".claude/skills/second/SKILL.md"))).toBe(true);
    expect(git("status", "--porcelain")).toBe("");
  });

  it("does not lose what a person changed", async () => {
    const { root, brk } = setup();
    await brk(["pro", "add", "acme/pack", "--yes"]);
    writeFileSync(path.join(root, READER), "mine");
    const { code, err } = await brk(["pro", "remove", "acme/pack", "--yes"]);
    expect(code).toBe(1);
    expect(err).toContain(READER);
    expect(readFileSync(path.join(root, READER), "utf8")).toBe("mine");
    expect(existsSync(path.join(root, WORDS))).toBe(true);
  });

  it("says when the sign-in cannot open a repo, and changes nothing", async () => {
    const { root, brk } = setup();
    const before = everything(root);
    const temporary = () => readdirSync(tmpdir()).filter((name) => name.startsWith("brk-pack-"));
    const { code, err } = await brk(["pro", "add", "acme/secret", "--yes"]);
    expect(code).toBe(1);
    expect(err).toContain("your GitHub sign-in may not open it");
    expect((await brk(["pro", "add", "--yes", "--", "--upload-pack=x/y"])).code).toBe(1);
    expect(everything(root)).toEqual(before);
    expect(temporary()).toEqual([]);
  });

  it("never replaces a file of the repo", async () => {
    const own = { ".agents/skills/keyword-research/SKILL.md": "mine" };
    const { root, brk, exclude } = setup(own);
    const before = exclude();
    const { code, err } = await brk(["pro", "add", "acme/pack", "--yes"]);
    expect(code).toBe(1);
    expect(err).toContain("already exists");
    expect(exclude()).toBe(before);
    expect(existsSync(path.join(root, READER))).toBe(false);
  });

  it("writes nothing when Git would not ignore it", async () => {
    const { root, brk, exclude } = setup({ ".gitignore": "!.claude/agents/*\n" });
    const before = { files: everything(root), exclude: exclude() };
    const { code, err } = await brk(["pro", "add", "acme/pack", "--yes"]);
    expect(code).toBe(1);
    expect(err).toContain("private text could land in a commit");
    expect(everything(root)).toEqual(before.files);
    expect(exclude()).toBe(before.exclude);
  });

  it("keeps hiding the packs of another worktree", async () => {
    const { root, git, brk } = setup();
    const other = path.join(tempTree(), "other");
    git("worktree", "add", "-q", "-b", "other", other);
    await brk(["pro", "add", "acme/pack", "--yes"]);
    await brk(["pro", "add", "acme/pack", "--yes"], other);
    await brk(["pro", "remove", "acme/pack", "--yes"]);
    expect(everything(root)).toEqual(["a.txt"]);
    expect(git("-C", other, "status", "--porcelain")).toBe("");
  });

  it.each([
    ["no pack.json", { "a.txt": "a" }],
    ["is wrong at", { "pack.json": { name: "x", hooks: {} } }],
    [
      "cannot use the name chari",
      { "pack.json": { name: "x", subagents: { chari: { description: "x" } } } },
    ],
    ["cannot use the name astra", { "pack.json": { name: "x" }, "skills/astra/SKILL.md": SKILL }],
    [
      "has no subagents/x.md",
      { "pack.json": { name: "x", subagents: { x: { description: "x" } } } },
    ],
    ["no skill and no subagent", { "pack.json": { name: "x" } }],
  ])("refuses a pack: %s", async (message, pack) => {
    const { root, brk } = setup({}, pack);
    const { code, err } = await brk(["pro", "add", "acme/pack", "--yes"]);
    expect(code).toBe(1);
    expect(err).toContain(message);
    expect(everything(root)).toEqual(["a.txt"]);
  });
});
