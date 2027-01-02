// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { CliError } from "../../src/cli/cli-error.js";
import { runCli } from "../../src/cli/program.js";
import { loadConfig } from "../../src/config/load.js";
import { ownVersion } from "../../src/util/own-package.js";
import { fakeContext, tempTree } from "../helpers.js";

const load = (config: unknown) => loadConfig(tempTree({ ".barbarik/brk.json": config }));

describe("brk.json", () => {
  it("fills in what a repo leaves out", () => {
    const { config } = load({ subagents: { chari: { models: ["haiku"] } } });
    expect(config.subagents.chari.models).toEqual(["haiku"]);
    expect(config.subagents.shilpi.models).toEqual(["sonnet", "grok-build", "local"]);
  });

  it("accepts a minVersion satisfied by this brk and rejects a bad format", () => {
    expect(load({ minVersion: ownVersion() }).config.minVersion).toBe(ownVersion());
    expect(load({ minVersion: "0.0.1" }).config.minVersion).toBe("0.0.1");
    expect(() => load({ minVersion: "v1.0.0" })).toThrow(/minVersion: Use a version/);
  });

  it("refuses with exit code 2 and the update command when brk is older than minVersion", () => {
    let caught: unknown;
    try {
      load({ minVersion: "99.0.0", futureField: true });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(CliError);
    expect((caught as CliError).exitCode).toBe(2);
    expect((caught as CliError).message).toContain("needs 99.0.0 or newer");
    expect((caught as CliError).message).toContain("npm install --global @itsaorg/barbarik@latest");
  });

  it.each([["info"], ["next"], ["claim", "1", "--agent", "claude"], ["diff"]])(
    "refuses brk %s with exit code 2 when minVersion is newer",
    async (...args) => {
      const cwd = tempTree({ ".git/HEAD": "", ".barbarik/brk.json": { minVersion: "99.0.0" } });
      const context = fakeContext({ cwd });
      expect(await runCli([...args, "--json"], context)).toBe(2);
      const data = JSON.parse(context.out()) as { error: { exitCode: number; message: string } };
      expect(data.error.exitCode).toBe(2);
      expect(data.error.message).toContain("npm install --global @itsaorg/barbarik@latest");
    },
  );

  it("names the file, the field and the reason", () => {
    const wrong = { subagents: { chari: { models: ["gpt"] }, shilpi: { models: [] } } };
    expect(() => load(wrong)).toThrow(/brk\.json is not valid/);
    expect(() => load(wrong)).toThrow(/subagents\.chari\.models\.0: Use local, haiku/);
    expect(() => load(wrong)).toThrow(/subagents\.shilpi\.models: Name at least one model/);
    expect(() => load({ agents: [] })).toThrow(/\(top level\): .*agents/);
    expect(() => load("{")).toThrow(/brk\.json is not valid JSON/);
  });
});
