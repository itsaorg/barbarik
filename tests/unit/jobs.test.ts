// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { describe, expect, it, onTestFinished } from "vitest";
import { buildArguments } from "../../src/ui/arguments.js";
import { createJobs } from "../../src/ui/jobs.js";
import { launch } from "../../src/util/launch.js";
import type { CommandInfo, PageRequest } from "../../src/types/index.js";
import { fakeContext, fakeVk, tempTree } from "../helpers.js";

const option = (flag: string, more: Partial<CommandInfo["options"][number]> = {}) => ({
  ...{ flag, flags: flag, description: "", takesValue: true, isRequired: false },
  ...{ isRepeatable: false, default: null },
  ...more,
});
const argument = (name: string, isRequired: boolean, isRepeatable = false) => ({
  ...{ name, description: "", isRequired, isRepeatable },
});
const command = (name: string, more: Partial<CommandInfo> = {}): CommandInfo => ({
  ...{ name, description: "", kind: "change", arguments: [], options: [] },
  ...more,
});

const COMMANDS = [
  command("echo", {
    arguments: [argument("words", false, true)],
    options: [
      option("--title", { isRequired: true }),
      option("--body-file"),
      option("--label", { isRepeatable: true }),
      option("--all", { takesValue: false }),
    ],
  }),
  command("look", { kind: "look" }),
  command("wait"),
  command("machine update"),
  command("signin", { kind: "terminal" }),
];
const TOKEN = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";

/** Answers like vk: it lists its commands, shows its arguments, or runs until somebody stops it. */
const VK = `
import { readFileSync } from "node:fs";
const args = process.argv.slice(2);
if (args[0] === "commands") console.log(JSON.stringify({ ok: true, commands: ${JSON.stringify(COMMANDS)} }));
else if (args[0] === "wait") { console.log("waits"); setInterval(() => {}, 1000); }
else if (args[0] === "machine") setTimeout(() => console.log("installed"), 1500);
else if (args[0] === "look") console.log("noise\\n" + JSON.stringify({ ok: true, text: "${TOKEN}", n: 1 }));
else {
  const file = args.find((arg) => arg.startsWith("--body-file="))?.split("=")[1];
  console.log(JSON.stringify(args.slice(1).filter((arg) => !arg.startsWith("--body-file="))));
  if (file) console.log("text:" + readFileSync(file, "utf8"));
  console.error("key ${TOKEN}");
  process.exitCode = 2;
}`;

function start() {
  const folder = tempTree(fakeVk(VK));
  const sleep = (seconds: number) =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, seconds * 1000);
    });
  const jobs = createJobs(fakeContext({ launch, sleep }), () => [folder], []);
  onTestFinished(() => jobs.stopAll());
  const request = (name: string, more: Partial<PageRequest> = {}): PageRequest => ({
    ...{ tool: "vk", command: name, folder, values: {}, mode: "run", steps: false },
    ...more,
  });
  const end = async (id: number) => {
    await expect.poll(() => jobs.read(id).isRunning, { timeout: 10_000 }).toBe(false);
    return jobs.read(id);
  };
  return { folder, jobs, request, end };
}

const texts = () => readdirSync(tmpdir()).filter((name) => name.startsWith("brk-ui-"));

describe("the commands of the page", () => {
  it("runs a command with its form, shows its output without tokens, and keeps no text", async () => {
    const { jobs, request, end } = start();
    const before = texts();
    const values = {
      words: ["a b", '"; rm x'],
      "--title": ["--yes"],
      "--body-file": ["one\ntwo"],
      "--label": ["x", "y"],
      "--all": [],
    };
    const job = await end(await jobs.start(request("echo", { values, steps: true })));
    expect(job.code).toBe(2);
    expect(JSON.parse(job.output.split("\n")[0] ?? "")).toEqual([
      ...["a b", '"; rm x', "--title=--yes", "--label=x", "--label=y", "--all"],
      ...["--yes", "--verbose"],
    ]);
    expect(job.output).toContain("text:one\ntwo");
    expect(job.output).not.toContain(TOKEN);
    expect(texts()).toEqual(before);
    expect(jobs.list()).toMatchObject([{ id: job.id, code: 2, isRunning: false }]);
  });

  it("only previews with --dry-run, and answers questions as data", async () => {
    const { jobs, request, end } = start();
    const values = { "--title": ["t"] };
    const preview = await end(await jobs.start(request("echo", { values, mode: "preview" })));
    expect(preview.output).toContain('"--dry-run"');
    expect(preview.output).not.toContain("--yes");
    const answer = await end(await jobs.start(request("look", { mode: "data" })));
    expect(answer.data).toEqual({ ok: true, text: "[hidden]", n: 1 });
    expect(jobs.list()).toHaveLength(1);
    await expect(jobs.start(request("echo", { values, mode: "data" }))).rejects.toThrow(/changes/);
  });

  it("refuses other folders, unknown commands and ones for a terminal", async () => {
    const { jobs, request } = start();
    const other = tempTree();
    await expect(jobs.start(request("echo", { folder: other }))).rejects.toThrow(/watch list/);
    await expect(jobs.commands(other)).rejects.toThrow(/watch list/);
    await expect(jobs.start(request("rm"))).rejects.toThrow(/no command rm/);
    await expect(jobs.start(request("signin"))).rejects.toThrow(/needs a terminal/);
    expect(jobs.list()).toEqual([]);
  });

  it("stops a command, and allows only some at once", async () => {
    const { jobs, request, end } = start();
    const ids = [];
    for (let count = 0; count < 4; count++) {
      ids.push(await jobs.start(request("wait")));
    }
    await expect(jobs.start(request("wait"))).rejects.toThrow(/4 commands run already/);
    const [first = 0, second = 0] = ids;
    await expect.poll(() => jobs.read(first).output, { timeout: 10_000 }).toContain("waits");
    jobs.stop(first);
    expect(await end(first)).toMatchObject({ code: null });
    expect(jobs.read(second).isRunning).toBe(true);
    await jobs.stopAll();
    expect(jobs.list().some(({ isRunning }) => isRunning)).toBe(false);
  });

  it("lets an update finish before the page ends, and starts nothing new", async () => {
    const { jobs, request } = start();
    const waits = await jobs.start(request("wait"));
    const id = await jobs.start(request("machine update"));
    let said = 0;
    const end = jobs.finish(false, () => said++);
    await expect(jobs.start(request("look"))).rejects.toThrow(/about to end/);
    await end;
    expect(said).toBe(1);
    expect(jobs.read(id)).toMatchObject({
      code: 0,
      output: expect.stringContaining("installed") as string,
    });
    expect(jobs.read(waits).isRunning).toBe(true);
  });

  it("also waits for other commands when brk itself was updated", async () => {
    const { jobs, request } = start();
    const waits = await jobs.start(request("wait"));
    let isDone = false;
    const end = jobs.finish(true, () => undefined).then(() => (isDone = true));
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(isDone).toBe(false);
    jobs.stop(waits);
    await end;
  });

  it("still has the commands of brk when vk is missing", async () => {
    const folder = tempTree();
    const own = [command("info", { kind: "look" })];
    const jobs = createJobs(fakeContext({ launch }), () => [folder], own);
    const answer = await jobs.commands(folder);
    expect(answer).toMatchObject({ brk: own, vk: [] });
    expect(answer.problem).toMatch(/Barbarik needs vk/);
  });
});

describe("buildArguments", () => {
  const [echo = command("")] = COMMANDS;
  const build = (values: Record<string, string[]>) =>
    buildArguments(echo, { values, mode: "run", steps: false }, () => "file");

  it.each([
    [{ "--title": ["t"], "--admin": [] }, /does not take --admin/],
    [{}, /--title is missing/],
    [{ "--title": [" "] }, /--title is missing/],
    [{ "--title": ["a", "b"] }, /only one value/],
    [{ "--title": ["t"], words: ["--admin"] }, /looks like an option/],
  ])("refuses %j", (values, message) => {
    expect(() => build(values)).toThrow(message);
  });
});
