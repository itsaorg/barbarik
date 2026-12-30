// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as api from "../../src/index.js";

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
  bin: Record<string, string>;
  exports: object;
};

describe("the package", () => {
  it("has two commands and one entry", () => {
    expect(pkg.bin).toEqual({ barbarik: "dist/cli/main.js", brk: "dist/cli/main.js" });
    expect(Object.keys(pkg.exports)).toEqual(["."]);
    expect(Object.keys(api).sort()).toEqual([
      "SCHEMA_URL",
      "brkConfigSchema",
      "buildJsonSchema",
      "loadConfig",
      "parseConfig",
    ]);
  });

  it("gives an add-on its types", () => {
    const seen: string[] = [];
    const addOn: api.AddOn = {
      name: "sample",
      version: "1.0.0",
      onRun: ({ id }) => {
        seen.push(id);
      },
    };
    void addOn.onRun?.({
      id: "1",
      subagent: "chari",
      model: "haiku",
      card: null,
      startedAt: "2026-12-30T00:00:00Z",
      endedAt: null,
      outcome: "running",
    });
    expect(seen).toEqual(["1"]);
  });
});
