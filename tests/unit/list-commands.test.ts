// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { NAMED_KINDS } from "../../src/cli/command-kinds.js";
import { runCli } from "../../src/cli/program.js";
import type { CommandInfo } from "../../src/types/index.js";
import { fakeContext } from "../helpers.js";

/** A new command goes here, or into `command-kinds.ts` when it changes nothing. */
const CHANGES = [
  ...["init", "diff", "claim", "dispatch", "models:pull", "models:bench", "models:prune"],
  ...["ws:bootstrap", "pro add", "pro update", "pro remove", "host setup", "host skills"],
  ...["device set", "pause", "resume", "service on", "service off", "watch add", "watch remove"],
  ...["schedule add", "schedule on", "schedule off", "config init"],
  ...["updates check", "updates install", "updates skip", "updates later"],
];

describe("brk commands", () => {
  it("says for every command whether it changes something", async () => {
    const context = fakeContext();
    expect(await runCli(["commands", "--json"], context)).toBe(0);
    const { commands } = JSON.parse(context.out()) as { commands: CommandInfo[] };
    const names = commands.map(({ name }) => name);
    expect(NAMED_KINDS.filter((name) => !names.includes(name))).toEqual([]);
    const changes = commands.filter(({ kind }) => kind === "change").map(({ name }) => name);
    expect(changes.sort()).toEqual(CHANGES.sort());
    const run = commands.find(({ name }) => name === "run");
    expect(run?.options.map(({ flag }) => flag)).toEqual(["--once"]);
  });
});
