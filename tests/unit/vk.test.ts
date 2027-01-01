// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { runCli } from "../../src/cli/program.js";
import type { CliContext } from "../../src/types/index.js";
import { exec } from "../../src/util/exec.js";
import { callVk } from "../../src/vk/call.js";
import { findVk, isAtLeast } from "../../src/vk/find.js";
import { fakeContext, fakeVk, tempTree } from "../helpers.js";

const context = (overrides: Partial<CliContext> = {}) => fakeContext({ exec, ...overrides });
const any = z.looseObject({});

describe("finding vk", () => {
  it("prefers the copy the repo pins, then the global one", () => {
    const root = tempTree(fakeVk("", "0.5.0"));
    const windows = tempTree(fakeVk("", "0.5.0"));
    const linux = tempTree({ "bin/x": "", ...fakeVk("", "0.6.0", "lib/node_modules") });
    const onWindows = context({
      platform: "win32",
      env: { Path: ["none", windows].join(path.delimiter) },
    });
    expect(findVk(root, onWindows)).toMatchObject({ version: "0.5.0", source: "repo" });
    expect(findVk(tempTree(), onWindows)).toMatchObject({ version: "0.5.0", source: "global" });
    // A drive letter has a colon, so the PATH of Linux can only be tried there.
    if (process.platform !== "win32") {
      const onLinux = context({ platform: "linux", env: { PATH: `/none:${linux}/bin` } });
      expect(findVk(tempTree(), onLinux)).toMatchObject({ version: "0.6.0", source: "global" });
    }
  });

  it("takes the vk that npm put inside Barbarik, unless the one on PATH is new enough", () => {
    const ownModules = path.join(tempTree(fakeVk("", "0.7.0")), "node_modules");
    const find = (version: string) =>
      findVk(
        tempTree(),
        context({ platform: "win32", ownModules, env: { PATH: tempTree(fakeVk("", version)) } }),
      );
    expect(find("0.5.0")).toMatchObject({ version: "0.5.0" });
    expect(find("0.3.1")).toMatchObject({ version: "0.7.0", source: "global" });
  });

  it("gives the command that fixes a missing or old vk", async () => {
    const missing = context();
    expect(await runCli(["info", "--json"], missing)).toBe(1);
    expect(missing.out()).toContain("npm install --global @itsaorg/vishwakarma");
    expect(() => findVk(tempTree(fakeVk("", "0.2.2")), context())).toThrow(
      "npm install --save-dev @itsaorg/vishwakarma@latest",
    );
    const env = { PATH: tempTree(fakeVk("", "0.2.2")) };
    expect(() => findVk(tempTree(), context({ platform: "win32", env }))).toThrow(
      "npm install --global @itsaorg/vishwakarma@latest",
    );
  });

  it("does not take a package that is not vk", () => {
    const other = { "node_modules/@itsaorg/vishwakarma/package.json": { version: "1.0.0" } };
    expect(() => findVk(tempTree(other), context())).toThrow(/needs vk/);
  });

  it("compares versions", () => {
    expect(isAtLeast("0.3.0", "0.3.0")).toBe(true);
    expect(isAtLeast("0.10.0", "0.3.0")).toBe(true);
    expect(isAtLeast("1.0.0", "0.3.0")).toBe(true);
    expect(isAtLeast("0.2.9", "0.3.0")).toBe(false);
    expect(isAtLeast("0.3.0-beta.1", "0.3.0")).toBe(false);
    expect(isAtLeast("0.3.1-beta.1", "0.3.0")).toBe(true);
  });
});

describe("calling vk", () => {
  const call = (script: string, shape: z.ZodType<object> = any) =>
    callVk(tempTree(fakeVk(script)), ["gh:issue:list", "--status", "ready"], shape, context());

  it("passes the arguments and returns the JSON", () => {
    const script = `console.log("noise\\n" + JSON.stringify({ ok: true, args: process.argv.slice(2) }))`;
    expect(call(script)).toMatchObject({
      data: { args: ["gh:issue:list", "--status", "ready", "--json"] },
      warnings: [],
    });
  });

  it("keeps the message and the exit code of vk", async () => {
    const script = `
      console.log(JSON.stringify({ ok: false, error: { message: "Claimed by agy." } }));
      process.exitCode = 2;`;
    expect(() => call(script)).toThrow(
      expect.objectContaining({
        message: "vk gh:issue:list --status ready failed: Claimed by agy.",
        exitCode: 2,
      }) as Error,
    );
    const blocked = context({ cwd: tempTree(fakeVk(script)) });
    expect(await runCli(["info", "--json"], blocked)).toBe(2);
    expect(JSON.parse(blocked.out())).toMatchObject({ ok: false, error: { exitCode: 2 } });
  });

  it("explains a crash and an answer it does not know", () => {
    expect(() => call(`console.error("boom"); process.exit(3)`)).toThrow(/failed: boom/);
    expect(() => call("process.exit(1)")).toThrow(/gave no reason/);
    expect(() => call(`console.log("hello")`)).toThrow(/gave no reason/);
    const shape = z.object({ cards: z.array(z.string()) });
    expect(() => call(`console.log('{"ok":true}')`, shape)).toThrow(/understand, at "cards"/);
  });

  it("stops a vk that hangs", () => {
    const root = tempTree(fakeVk("setTimeout(() => {}, 30_000)"));
    expect(() => callVk(root, ["info"], any, context(), { timeoutMs: 300 })).toThrow(/ETIMEDOUT/);
  });

  it("understands the vk this repo pins", async () => {
    const real = context({ cwd: process.cwd() });
    expect(await runCli(["info", "--json"], real)).toBe(0);
    expect(JSON.parse(real.out())).toMatchObject({ vk: { source: "repo" } });
  });
});
