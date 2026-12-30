// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config/load.js";
import { tempTree } from "../helpers.js";

const load = (config: unknown) => loadConfig(tempTree({ ".barbarik/brk.json": config }));

describe("brk.json", () => {
  it("fills in what a repo leaves out", () => {
    const { config } = load({ subagents: { chari: { models: ["haiku"] } } });
    expect(config.subagents.chari.models).toEqual(["haiku"]);
    expect(config.subagents.shilpi.models).toEqual(["sonnet", "grok-build", "local"]);
  });

  it("names the file, the field and the reason", () => {
    const wrong = { subagents: { chari: { models: ["gpt"] }, shilpi: { models: [] } } };
    expect(() => load(wrong)).toThrow(/brk\.json is not valid/);
    expect(() => load(wrong)).toThrow(/subagents\.chari\.models\.0: Use local, haiku/);
    expect(() => load(wrong)).toThrow(/subagents\.shilpi\.models: Name at least one model/);
    expect(() => load({ agents: [] })).toThrow(/\(top level\): .*agents/);
    expect(() => load("{")).toThrow(/brk\.json is not valid JSON/);
  });
});
