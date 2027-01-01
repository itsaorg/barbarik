// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Command } from "commander";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createProgram } from "../../src/cli/program.js";
import { scheduleSchema } from "../../src/schedules/schema.js";
import { parseConfig } from "../../src/config/load.js";
import { fakeContext } from "../helpers.js";

const usage = readFileSync("docs/USAGE.md", "utf8");
const readme = readFileSync("README.md", "utf8");
const program = () => createProgram(fakeContext()).program;

/** Every line that starts with `brk` in a shell block. */
const examples = [...usage.matchAll(/```bash\n([\s\S]*?)```/g)]
  .flatMap((match) => (match[1] ?? "").split("\n"))
  .filter((line) => line.startsWith("brk "));

/** Follows the words of an example to its command, and returns the full name and the rest. */
function resolve(line: string): { command: Command; name: string; rest: string[] } {
  const words = line.split(" ").slice(1);
  let command = program();
  const names: string[] = [];
  for (;;) {
    const next = command.commands.find((item) => item.name() === words[0]);
    if (!next) return { command, name: names.join(" "), rest: words };
    names.push(words.shift() ?? "");
    command = next;
  }
}

/** The full names of all commands that do something. */
function leaves(command: Command, prefix = ""): string[] {
  return command.commands.flatMap((item) => {
    const name = `${prefix}${item.name()}`;
    return item.commands.length > 0 ? leaves(item, `${name} `) : [name];
  });
}

describe("the docs", () => {
  it.each(examples)("shows a command that exists: %s", (line) => {
    const { command, rest } = resolve(line);
    expect(command.commands).toEqual([]);
    const known = [...command.options, ...program().options].map(({ long }) => long);
    const flags = rest.filter((word) => word.startsWith("-"));
    expect(flags.filter((flag) => !known.includes(flag))).toEqual([]);
  });

  it("covers every command", () => {
    const shown = examples.map((line) => resolve(line).name);
    const all = leaves(program());
    expect(all.filter((name) => !shown.includes(name))).toEqual([]);
    expect(all.filter((name) => !readme.includes(`\`brk ${name}\``))).toEqual([]);
  });

  it("shows a schedule that is valid", () => {
    const text = /```json\n(\{\n {2}"\$schema": "\S+schedule\.schema\.json"[\s\S]*?)```/.exec(
      usage,
    );
    expect(scheduleSchema.safeParse(JSON.parse(text?.[1] ?? "")).error).toBeUndefined();
  });

  it("shows the default config", () => {
    const text =
      /```json\n(\{\n {2}"\$schema": "\S+brk\.schema\.json"[\s\S]*?)```/.exec(usage)?.[1] ?? "";
    const { $schema, ...config } = parseConfig(JSON.parse(text), "USAGE.md");
    expect($schema).toBeDefined();
    expect(config).toEqual(parseConfig({}, "defaults"));
  });

  it("links to a diagram that exists, because npm does not draw Mermaid", () => {
    const image = /main\/(docs\/images\/[\w-]+\.svg)/.exec(readme)?.[1] ?? "";
    expect(existsSync(image)).toBe(true);
    expect(readme).not.toContain("```mermaid");
  });
});
