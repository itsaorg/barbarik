// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { exec } from "../../src/util/exec.js";

describe("exec", () => {
  it("says why a program did not start", () => {
    const { code, stdout, stderr } = exec("no-such-program-of-brk", [], ".");
    expect({ code, stdout }).toEqual({ code: null, stdout: "" });
    expect(stderr).toContain("ENOENT");
  });
});
