// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import process from "node:process";
import { describe, expect, it } from "vitest";
import { launch } from "../../src/util/launch.js";

const node = (script: string, options?: Parameters<typeof launch>[3]) =>
  launch(process.execPath, ["-e", script], process.cwd(), options);

/** Starts a second program, prints its number, and never ends. */
const FAMILY = `
  const child = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"]);
  console.log(child.pid);
  setInterval(() => {}, 1000);
`;

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe("launch", () => {
  it("gives input and environment, and returns the output and the code", async () => {
    const script =
      "process.stdin.on('data', (text) => { console.log(text + process.env.BRK_A + process.env.BRK_B); process.exitCode = 3; })";
    const env = { BRK_A: "a", BRK_B: undefined };
    expect(await node(script, { input: "hi ", env })).toEqual({
      code: 3,
      stdout: "hi aundefined\n",
      stderr: "",
      stopped: null,
    });
  });

  it("says when a program is missing", async () => {
    const result = await launch("no-such-program-of-brk", [], process.cwd());
    expect(result).toMatchObject({ code: null, stopped: null });
    expect(result.stderr).toContain("ENOENT");
  });

  it("ends a program that takes too long, with everything it started", async () => {
    const result = await node(FAMILY, { timeoutMs: 1500 });
    expect(result.stopped).toBe("time");
    const pid = Number(result.stdout);
    expect(pid).toBeGreaterThan(0);
    await expect.poll(() => isAlive(pid), { timeout: 5000 }).toBe(false);
  });

  it("ends a program when the signal comes, and starts none after it", async () => {
    const controller = new AbortController();
    const running = node(FAMILY, { signal: controller.signal });
    setTimeout(() => {
      controller.abort();
    }, 300);
    expect((await running).stopped).toBe("signal");
    expect(await node("console.log(1)", { signal: controller.signal })).toMatchObject({
      stdout: "",
      stopped: "signal",
    });
  });
});
