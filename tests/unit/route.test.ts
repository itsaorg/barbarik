// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { CATALOG } from "../../src/models/catalog.js";
import type { Exec, InstalledModel } from "../../src/types/index.js";
import { exec } from "../../src/util/exec.js";
import { fakeOllama } from "../fake-ollama.js";
import { fakeContext, fakeVk, tempTree } from "../helpers.js";
import { gitRepo } from "../repo.js";

const everyModel = (): InstalledModel[] =>
  CATALOG.map(({ name, bytes }) => ({ name, bytes, digest: name }));

/** A machine where only the programs in `tools` are installed. */
function machine(root: string, host: string, tier: number, tools: string[] = ["claude"]) {
  const programs = tempTree(Object.fromEntries(tools.map((tool) => [`${tool}.exe`, ""])));
  const hardware = {
    ramBytes: 16 * 1024 ** 3,
    modelTier: tier,
    modelStores: [{ id: "ollama", freeBytes: 100e9 }],
  };
  const grok = tools.includes("grok") ? "present" : "planned";
  const vk = {
    ok: true,
    hardware,
    results: [{ status: grok }],
    config: { value: { gitFlow: { branches: { develop: "develop" } } } },
  };
  const answers: Exec = (file, args, cwd, options) =>
    file === "git"
      ? exec(file, args, cwd, options)
      : { code: 0, stdout: JSON.stringify(vk), stderr: "" };
  return async (...args: string[]) => {
    const context = fakeContext({
      cwd: root,
      platform: "win32",
      env: { Path: programs, OLLAMA_HOST: host },
      exec: answers,
    });
    const code = await runCli([...args, "--json"], context);
    return { code, data: JSON.parse(context.out()) as Record<string, unknown>, err: context.err() };
  };
}

const newRepo = (files: Record<string, unknown> = {}) =>
  gitRepo({ "src/a.ts": "one\n", ...fakeVk(""), ...files });

describe("brk route", () => {
  it.each([
    [0, "qwen3:4b", null, null],
    [4, "qwen3:4b", null, null],
    [8, "qwen3:4b", null, "deepseek-r1:8b"],
    [12, "qwen3:4b", null, "deepseek-r1:14b"],
    [16, "qwen3:4b", "devstral-small-2:24b", "deepseek-r1:14b"],
    [24, "qwen3:4b", "qwen3.8:27b", "deepseek-r1:32b"],
  ])("picks local models for a tier of %i GB", async (tier, chari, shilpi, parikshak) => {
    // Only local models on the lists, and no other tool on the machine.
    const only = { models: ["local"] };
    const { root } = newRepo({
      ".barbarik/brk.json": { subagents: { chari: only, shilpi: only, parikshak: only } },
    });
    const { host } = await fakeOllama(everyModel());
    const brk = machine(root, host, tier, []);
    for (const [name, local] of Object.entries({ chari, shilpi, parikshak })) {
      const { code, data } = await brk("route", name);
      expect(data.local, name).toBe(local);
      expect(code).toBe(local ? 0 : 1);
    }
  });

  it("names every tool that it skips, with the reason", async () => {
    const { root } = newRepo({
      ".barbarik/brk.json": {
        subagents: { chari: { models: ["grok-bot", "grok-build", "haiku", "local"] } },
      },
    });
    const { data } = await machine(root, "127.0.0.1:1", 4, [])("route", "chari");
    expect(data).toMatchObject({
      model: null,
      skipped: [
        { model: "grok-bot", reason: expect.stringContaining("only a person") as string },
        { model: "grok-build", reason: "Grok Build CLI is not installed" },
        { model: "haiku", reason: "Claude Code is not installed" },
        { model: "local", reason: expect.stringContaining("does not answer") as string },
      ],
    });
    const withGrok = await machine(root, "127.0.0.1:1", 4, ["grok"])("route", "chari");
    expect(withGrok.data.model).toBe("grok-build");
  });

  it("does not give a closed file to a local model", async () => {
    const { root, write } = newRepo({ "data/users.csv": "x" });
    write("new.ts", "x");
    const { host } = await fakeOllama(everyModel());
    const brk = machine(root, host, 4);
    expect((await brk("route", "chari", "--file", "./src/a.ts")).data.model).toBe("local");
    for (const file of ["data/users.csv", "new.ts"]) {
      const { data } = await brk("route", "chari", "--file", "src/a.ts", file);
      expect(data).toMatchObject({
        model: "haiku",
        skipped: [{ model: "local", reason: `${file} is not open to local models` }],
      });
    }
  });

  it("always sends a sensitive change to a cloud reviewer", async () => {
    const { root, git, write } = newRepo({
      "data/x.csv": "1\n",
      ".barbarik/brk.json": { subagents: { parikshak: { models: ["local", "sonnet"] } } },
    });
    const { host } = await fakeOllama(everyModel());
    const brk = machine(root, host, 24);
    write("src/a.ts", "two\n");
    expect((await brk("route", "parikshak")).data.model).toBe("local");
    write("src/a.ts", "const password = 1;\n");
    const { data } = await brk("route", "parikshak");
    expect(data.model).toBe("sonnet");
    expect(JSON.stringify(data.skipped)).toContain("sign-in");
    write("src/a.ts", "two\n");
    write("data/x.csv", "2\n");
    git("commit", "-qam", "second");
    const closed = await brk("route", "parikshak", "--base", "HEAD~1");
    expect(JSON.stringify(closed.data.skipped)).toContain("lines of data/x.csv");
  });

  it("refuses a name that is not a subagent", async () => {
    const { root } = newRepo();
    const { code, err } = await machine(root, "127.0.0.1:1", 4)("route", "toString");
    expect(code).toBe(1);
    expect(err).toContain("There is no subagent toString");
  });
});

describe("brk scout", () => {
  it("answers with a local model that only sees open files", async () => {
    const { root } = newRepo({
      "src/a.ts": "one\nexport const wanted = 1;\n",
      "data/users.csv": "wanted,secret\n",
      "logo.bin": "wanted\0",
    });
    const steps = [
      { name: "search_text", arguments: { text: "WANTED" } },
      { name: "read_file", arguments: { path: "data/users.csv" } },
      { name: "read_file", arguments: { path: "src/a.ts:2" } },
      { name: "list_files", arguments: { text: "" } },
      { name: "delete_file", arguments: { path: "src/a.ts" } },
    ];
    const seen: string[] = [];
    const { host } = await fakeOllama(everyModel(), {
      converse: (messages) => {
        const results = messages.filter(({ role }) => role === "tool");
        seen.splice(0, seen.length, ...results.map(({ content }) => content));
        const step = steps[results.length];
        return step ? { calls: [step] } : { content: "It is in src/a.ts:2." };
      },
    });
    const { code, data } = await machine(root, host, 4)("scout", "Where is wanted?");
    expect(code).toBe(0);
    expect(data).toMatchObject({
      model: "qwen3:4b",
      answer: "It is in src/a.ts:2.",
      opened: ["src/a.ts:2"],
    });
    expect(seen).toEqual([
      "src/a.ts:2: export const wanted = 1;",
      "data/users.csv is not open to local models.",
      "export const wanted = 1;\n",
      "logo.bin\nsrc/a.ts",
      "There is no tool delete_file.",
    ]);
    expect(seen.join("")).not.toContain("secret");
  });

  it("stops a model that never answers, and says when there is none", async () => {
    const { root } = newRepo();
    const { host } = await fakeOllama(everyModel(), {
      converse: () => ({ calls: [{ name: "list_files", arguments: { text: "a" } }] }),
    });
    expect((await machine(root, host, 4)("scout", "?")).err).toContain("no answer in 12 steps");
    const none = await machine(root, "127.0.0.1:1", 4)("scout", "?");
    expect(none.code).toBe(1);
    expect(none.err).toContain("vk machine install local-llm");
  });
});
