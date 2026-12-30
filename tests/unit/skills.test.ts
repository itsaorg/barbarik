// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createProgram } from "../../src/cli/program.js";
import { packagedSkills } from "../../src/skills/packaged.js";
import { fakeContext } from "../helpers.js";

const skills = packagedSkills();
const text = (name: string) => skills.find((skill) => skill.name === name)?.content ?? "";

describe.each(skills)("the skill $name", ({ name, content }) => {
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
  expect(manual.map(({ name }) => name)).toEqual(["samarpana", "sankalpa"]);
});

it("keeps prashna from editing, and samarpana from merging", () => {
  expect(text("prashna")).toContain("disallowed-tools: Edit, Write, NotebookEdit");
  expect(text("samarpana")).toContain("Never merge");
  expect(text("samarpana")).not.toMatch(/review:merge|:finish/);
});

it("is described in the README", () => {
  const readme = readFileSync("README.md", "utf8");
  const missing = readdirSync("skills").filter((name) => !readme.includes(`\`/${name}\``));
  expect(missing).toEqual([]);
});
