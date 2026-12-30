// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { modelsPrune } from "../../src/commands/models.js";
import { CATALOG } from "../../src/models/catalog.js";
import { candidates, chooseLocal, runsOn } from "../../src/models/choose.js";
import type { Hardware, InstalledModel } from "../../src/types/index.js";
import { fakeOllama } from "../fake-ollama.js";
import { fakeContext, fakeVk, tempTree } from "../helpers.js";

const GIB = 1024 ** 3;
const machine = (tier: number, ramGib = 16): Hardware => ({
  tier,
  ramBytes: ramGib * GIB,
  freeBytes: null,
});
const model = (name: string): InstalledModel => ({
  name,
  bytes: CATALOG.find((item) => item.name === name)?.bytes ?? 1e9,
  digest: `sha-${name}`,
});

/** Runs brk on a made-up machine with a made-up Ollama. */
function setup(host: string, { tier = 4, freeBytes = 100e9 }: Partial<Hardware> = {}) {
  const hardware = {
    ramBytes: 16 * GIB,
    modelTier: tier,
    modelStores: [{ id: "ollama", freeBytes }],
  };
  const cwd = tempTree({ ".git/HEAD": "", ...fakeVk("") });
  const home = tempTree();
  const make = () =>
    fakeContext({
      cwd,
      home,
      env: { OLLAMA_HOST: host },
      exec: () => ({ code: 0, stdout: JSON.stringify({ ok: true, hardware }), stderr: "" }),
    });
  const brk = async (...args: string[]) => {
    const context = make();
    const code = await runCli([...args, "--json"], context);
    return { code, data: JSON.parse(context.out()) as Record<string, unknown>, err: context.err() };
  };
  const memory = (): unknown =>
    JSON.parse(readFileSync(path.join(home, ".barbarik/models.json"), "utf8"));
  return { brk, make, memory, home };
}

describe("the catalog", () => {
  it("gives every model a tier with room for its context", () => {
    for (const { name, bytes, tier } of CATALOG) {
      expect(bytes + 1e9, name).toBeLessThanOrEqual(tier * GIB);
    }
    expect(new Set(CATALOG.map(({ name }) => name)).size).toBe(CATALOG.length);
  });

  it.each([
    [0, 4, 0, 0],
    [4, 4, 0, 0],
    [8, 4, 0, 1],
    [12, 4, 0, 2],
    [16, 4, 2, 2],
    [24, 4, 4, 3],
  ])("offers what fits a tier of %i GB", (tier, chari, shilpi, parikshak) => {
    const count = (job: "chari" | "shilpi" | "parikshak") => candidates(job, machine(tier)).length;
    expect([count("chari"), count("shilpi"), count("parikshak")]).toEqual([
      chari,
      shilpi,
      parikshak,
    ]);
  });

  it("needs twice the size of a model as memory without a GPU", () => {
    const names = candidates("chari", machine(0, 4)).map(({ name }) => name);
    expect(names).toEqual(["granite4.1:3b", "lfm3:1.7b"]);
    expect(CATALOG.some((item) => runsOn(item, machine(0, 1)))).toBe(false);
  });

  it("ignores a measurement of an older download", () => {
    const installed = [model("qwen3:4b"), model("lfm3:1.7b")];
    const result = { tokensPerSecond: 50, passed: 4, tasks: 4 };
    const choose = (digest: string) =>
      chooseLocal("chari", machine(4), installed, {
        pulled: [],
        bench: { "lfm3:1.7b": { ...result, digest } },
      });
    expect(choose("sha-lfm3:1.7b")).toBe("lfm3:1.7b");
    expect(choose("old")).toBe("qwen3:4b");
  });
});

describe("brk models:list", () => {
  it("works without Ollama, and says how to get it", async () => {
    // Nothing listens on port 1.
    const { code, data } = await setup("127.0.0.1:1").brk("models:list");
    expect(code).toBe(0);
    expect(data.warnings).toEqual([expect.stringContaining("vk machine install local-llm")]);
    expect(data.defaults).toEqual({ chari: null, shilpi: null, parikshak: null });
  });

  it("refuses an Ollama on another machine", async () => {
    const { data } = await setup("http://10.0.0.5:11434").brk("models:list");
    expect(data.warnings).toEqual([expect.stringContaining("only uses an Ollama on this machine")]);
  });

  it("shows people what is in use", async () => {
    const { host } = await fakeOllama([model("lfm3:1.7b")]);
    const context = setup(host).make();
    await runCli(["models:list"], context);
    expect(context.out()).toContain("This machine has 4 GB of video memory.");
    expect(context.out()).toMatch(/lfm3:1\.7b +chari +1\.1 GB {2}in use/);
    expect(context.out()).toMatch(/gpt-oss:20b .*too large/);
  });
});

describe("brk models:pull", () => {
  it("downloads the best model for chari once, and remembers it", async () => {
    const lines = [
      '{"status":"pulling a","total":2000000000,"completed":500000000}',
      '{"status":"pulling a","total":2000000000,"completed":2000000000}',
      '{"status":"success"}',
    ];
    const ollama = await fakeOllama([], { pull: lines });
    const { brk, memory, home } = setup(ollama.host);
    expect((await brk("models:pull")).code).toBe(1);
    expect((await brk("models:pull", "--dry-run")).data).toMatchObject({ pulled: false });
    expect(ollama.asked).not.toContain("POST /api/pull qwen3:4b");
    expect(existsSync(path.join(home, ".barbarik"))).toBe(false);
    const { code, data, err } = await brk("models:pull", "--yes");
    expect(code).toBe(0);
    expect(data).toMatchObject({ model: "qwen3:4b", pulled: true });
    expect(err).toBe("qwen3:4b: 20%\nqwen3:4b: 100%\n");
    expect(memory()).toMatchObject({ pulled: ["qwen3:4b"] });
  });

  it("refuses what does not fit the machine or the disk", async () => {
    const { host, asked } = await fakeOllama([model("lfm3:1.7b")]);
    const large = await setup(host).brk("models:pull", "deepseek-r1:8b", "--yes");
    expect(large.code).toBe(2);
    expect(large.err).toContain("needs 8 GB of video memory, and this machine has 4 GB");
    const full = setup(host, { freeBytes: 7e9 });
    const refused = await full.brk("models:pull", "qwen3:4b", "--yes");
    expect(refused.code).toBe(2);
    expect(refused.err).toContain("would leave 4.5 GB free");
    expect((await full.brk("models:pull", "lfm3:1.7b", "--yes")).data.pulled).toBe(false);
    expect((await full.brk("models:pull", "llama9:1b", "--yes")).code).toBe(1);
    expect(asked.filter((line) => line.includes("/api/pull"))).toEqual([]);
  });

  it.each([
    [['{"error":"no such model"}'], "no such model"],
    [['{"status":"pulling"}'], "stopped early"],
  ])("reports a download that fails", async (pull, message) => {
    const { host } = await fakeOllama([], { pull });
    const { brk, home } = setup(host);
    const { code, err } = await brk("models:pull", "--yes");
    expect(code).toBe(1);
    expect(err).toContain(message);
    expect(existsSync(path.join(home, ".barbarik"))).toBe(false);
  });
});

describe("brk models:bench", () => {
  const three = () => [model("qwen3:4b"), model("granite4.1:3b"), model("lfm3:1.7b")];

  it("prefers good tool calls over speed, then speed", async () => {
    const { host } = await fakeOllama(three(), {
      speed: (name) => ({ "qwen3:4b": 20, "granite4.1:3b": 30 })[name] ?? 90,
      answer: (question, name) =>
        name === "lfm3:1.7b" || question.includes("hello")
          ? []
          : [
              question.includes("src/index.ts")
                ? { name: "read_file", arguments: { path: "src/index.ts" } }
                : {
                    name: "search_text",
                    arguments: { text: question.includes("parse") ? "parseConfig" : "OLLAMA_HOST" },
                  },
            ],
    });
    const { brk } = setup(host);
    expect((await brk("models:bench", "--dry-run")).data.models).toHaveLength(3);
    const { data } = await brk("models:bench");
    expect(data).toMatchObject({
      chari: "granite4.1:3b",
      results: [
        { name: "qwen3:4b", tokensPerSecond: 20, passed: 4, tasks: 4 },
        { name: "granite4.1:3b", tokensPerSecond: 30, passed: 4 },
        { name: "lfm3:1.7b", tokensPerSecond: 90, passed: 1 },
      ],
    });
    expect((await brk("models:list")).data.defaults).toMatchObject({ chari: "granite4.1:3b" });
  });

  it("gives chari no model that cannot call a tool", async () => {
    const wrong = () => [{ name: "delete_all", arguments: {} }];
    const { host } = await fakeOllama([model("qwen3:4b")], { answer: wrong });
    const { brk } = setup(host);
    expect((await brk("models:bench")).data.chari).toBeNull();
    expect((await brk("models:bench", "gone:1b")).code).toBe(1);
  });
});

describe("brk models:prune", () => {
  it("shows what goes, asks, and keeps what is used or not its own", async () => {
    const models = [model("qwen3:4b"), model("own:7b")];
    const { host, asked } = await fakeOllama(models);
    const { brk, make, memory } = setup(host);
    expect((await brk("models:prune", "--yes")).data).toMatchObject({ models: [], deleted: false });
    // Barbarik downloads a second one, which then loses against the first.
    await brk("models:pull", "lfm3:1.7b", "--yes");
    models.push(model("lfm3:1.7b"));
    const dry = await brk("models:prune", "--dry-run");
    expect(dry.data).toMatchObject({ models: ["lfm3:1.7b"], bytes: 1_099_638_463, deleted: false });
    const flags = { yes: false, json: false, dryRun: false, verbose: false };
    const person = { ...make(), interactive: true };
    const said: string[] = [];
    person.stderr = (text) => said.push(text);
    await modelsPrune([], person, flags, () => Promise.resolve(false));
    expect(said.join("")).toMatch(/lfm3:1\.7b +1\.1 GB\nThis frees up to 1\.1 GB/);
    expect(asked.filter((line) => line.startsWith("DELETE"))).toEqual([]);
    expect((await brk("models:prune", "--yes")).data.deleted).toBe(true);
    expect(asked.filter((line) => line.startsWith("DELETE"))).toEqual([
      "DELETE /api/delete lfm3:1.7b",
    ]);
    expect(memory()).toMatchObject({ pulled: [] });
    expect((await brk("models:prune", "own:7b", "--yes")).data.models).toEqual(["own:7b"]);
    expect((await brk("models:prune", "own:7b", "--yes")).code).toBe(1);
  });
});
