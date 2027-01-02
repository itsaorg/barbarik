// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createProgram } from "../../src/cli/program.js";
import { deviceSkills, packagedSkills } from "../../src/skills/packaged.js";
import { fakeContext } from "../helpers.js";

const skills = packagedSkills();
const text = (name: string) => skills.find((skill) => skill.name === name)?.content ?? "";

describe.each([...skills, ...deviceSkills()])("the skill $name", ({ name, content }) => {
  const [, header = "", body = ""] = /^---\n([^]*?)\n---\n([^]*)$/.exec(content) ?? [];

  it("has a header that strict readers accept", () => {
    expect(header).toContain(`\nname: ${name}\n`);
    // A description in quotes can hold a colon.
    expect(header).toMatch(/\ndescription: "[^"\n]{40,300}"(\n|$)/);
    expect(body.trim()).not.toBe("");
  });

  it("starts with one plain line that says what it does", () => {
    const [first = ""] = body.trim().split("\n");
    expect(first).toMatch(/^[A-Z][^#`]+\./);
  });

  it("uses only commands that brk has", () => {
    const known = createProgram(fakeContext()).program.commands.map((command) => command.name());
    // `brk --` is the npm script, and every other word after brk has to be a command.
    const used = [...body.matchAll(/`brk ([a-z]\S*?)[` ]/g)].map(([, command]) => command ?? "");
    expect(used.filter((command) => !known.includes(command))).toEqual([]);
  });
});

it("lets only a person start the skills that others see", () => {
  const manual = skills.filter(({ content }) => content.includes("disable-model-invocation: true"));
  expect(manual.map(({ name }) => name)).toEqual(["prepare-release", "samarpana", "sankalpa"]);
});

it("keeps prashna from editing, and samarpana from merging", () => {
  expect(text("prashna")).toContain("disallowed-tools: Edit, Write, NotebookEdit");
  expect(text("samarpana")).toContain("Never merge");
  expect(text("samarpana")).not.toMatch(/review:merge|:finish/);
});

it.each(["triage-issue", "follow-up-pr", "repair-deps", "prepare-release", "check-deploy"])(
  "%s says what it must not do, and when it stops",
  (name) => {
    expect(text(name)).toMatch(/\bNever\b/);
    expect(text(name)).toMatch(/^Stop (?:here|and ask|at once)\b/m);
  },
);

it("says nothing about files and scripts of agentic-kit", () => {
  const old =
    /HANDOFF|verify:quiet|agentic-kit|Mode B|tf:plan|stack:validate|log-sifter|dep-mapper/;
  expect(skills.filter(({ content }) => old.test(content)).map(({ name }) => name)).toEqual([]);
});

it("gives the skills of a device names that no repo skill has", () => {
  const names = deviceSkills().map(({ name }) => name);
  expect(names).toEqual(["brk-add", "brk-new", "brk-status"]);
  // In Claude Code a global skill would hide the one of the repo.
  expect(skills.filter(({ name }) => name.startsWith("brk-"))).toEqual([]);
});

it("has a prompt for every skill that a tool may start on its own", () => {
  const prompts = JSON.parse(readFileSync("scripts/skills/prompts.json", "utf8")) as object;
  const automatic = skills.filter(
    ({ content }) => !content.includes("disable-model-invocation: true"),
  );
  expect(Object.keys(prompts).sort()).toEqual(automatic.map(({ name }) => name).sort());
});

it("is described in the README", () => {
  const readme = readFileSync("README.md", "utf8");
  const missing = [...readdirSync("skills"), ...readdirSync("device-skills")].filter(
    (name) => !readme.includes(`\`/${name}\``),
  );
  expect(missing).toEqual([]);
});

it("does not tell brk-add to pin @itsaorg/barbarik in package.json", () => {
  const add = deviceSkills().find(({ name }) => name === "brk-add")?.content ?? "";
  expect(add).not.toContain("--save-dev @itsaorg/vishwakarma @itsaorg/barbarik");
  expect(add).toContain("minVersion");
});
