// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { initConfig } from "../../src/commands/config.js";
import { exec } from "../../src/util/exec.js";
import { fakeContext, fakeVk, tempTree } from "../helpers.js";

const INFO = { ok: true, mode: "organization", owner: "acme", repo: "app", warnings: ["Old."] };
const vkInfo = fakeVk(
  `console.error("a log"); console.log(${JSON.stringify(JSON.stringify(INFO))})`,
);
const flags = { yes: false, json: false, dryRun: false, verbose: false };

describe("brk", () => {
  it("prints one JSON object on stdout and logs on stderr", async () => {
    const context = fakeContext({ cwd: tempTree({ ".git/HEAD": "", ...vkInfo }), exec });
    expect(await runCli(["info", "--json", "--verbose"], context)).toBe(0);
    const data = JSON.parse(context.out()) as object;
    expect(data).toMatchObject({
      ok: true,
      mode: "organization",
      brk: { source: "global" },
      vk: { version: "0.6.0", source: "repo" },
      config: { file: null, value: { subagents: { sutradhar: { models: ["opus"] } } } },
      warnings: ["Old."],
    });
    expect(context.err()).toMatch(/^ℹ️ {2}brk \S+ in .*\n🔎 vk info [\s\S]*\nWarning: Old\.\n$/u);
  });

  it("prints lines for people, from any folder of the repo", async () => {
    const root = tempTree({ ".git/HEAD": "", "src/a.ts": "", ...vkInfo });
    const context = fakeContext({ cwd: path.join(root, "src"), exec });
    await runCli(["info"], context);
    expect(context.out()).toContain(`Repo      ${root}\n`);
    expect(context.out()).toContain("acme/app (organization)");
    expect(context.out()).toContain("chari     local, then haiku");
  });

  it("reports an unknown command, and shows the help and the version", async () => {
    const wrong = fakeContext();
    expect(await runCli(["fly", "--json"], wrong)).toBe(1);
    expect(JSON.parse(wrong.out())).toMatchObject({ ok: false, error: { exitCode: 1 } });
    for (const args of [[], ["--help"], ["--version"], ["-v"], ["-V"]]) {
      const context = fakeContext();
      expect(await runCli(args, context)).toBe(0);
      expect(context.out()).not.toBe("");
    }
  });
});

describe("brk config", () => {
  it("writes a valid config once", async () => {
    const cwd = tempTree();
    const file = path.join(cwd, ".barbarik", "brk.json");
    const dry = fakeContext({ cwd });
    await runCli(["config", "init", "--dry-run"], dry);
    expect(dry.out()).toMatch(/^Would write/);
    expect(await runCli(["config", "init"], fakeContext({ cwd }))).toBe(1);
    expect(existsSync(file)).toBe(false);
    expect(await runCli(["config", "init", "--yes"], fakeContext({ cwd }))).toBe(0);
    const text = readFileSync(file, "utf8");
    const again = fakeContext({ cwd });
    await runCli(["config", "init", "--yes", "--json"], again);
    expect(JSON.parse(again.out())).toMatchObject({ created: false });
    expect(readFileSync(file, "utf8")).toBe(text);
    const check = fakeContext({ cwd });
    expect(await runCli(["config", "validate"], check)).toBe(0);
    expect(check.out()).toContain("brk.json is valid.");
  });

  it("asks a person first", async () => {
    const context = fakeContext({ interactive: true });
    const answer = (yes: boolean) => () => Promise.resolve(yes);
    expect((await initConfig(context, flags, answer(false))).data.created).toBe(false);
    expect((await initConfig(context, flags, answer(true))).data.created).toBe(true);
  });

  it("uses the defaults without a config, and prints the schema", async () => {
    const context = fakeContext();
    await runCli(["config", "validate"], context);
    expect(context.out()).toMatch(/defaults are used/);
    const schema = fakeContext();
    await runCli(["config", "schema"], schema);
    expect(JSON.parse(schema.out())).toEqual(
      JSON.parse(readFileSync("schema/brk.schema.json", "utf8")),
    );
  });
});
