// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { setup } from "../../src/commands/setup.js";
import type { CliContext, GlobalOptions, Questions, SetupStep } from "../../src/types/index.js";
import { exec } from "../../src/util/exec.js";
import { fakeContext, fakeVk, tempTree } from "../helpers.js";

const FLAGS: GlobalOptions = { yes: false, json: false, dryRun: false, verbose: false };

/** A vk that reads what is installed and signed in from a file, as a machine would know it. */
const VK = `
import { readFileSync } from "node:fs";
const state = JSON.parse(readFileSync(new URL("./state.json", import.meta.url), "utf8"));
const [group, action, ...ids] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const results = ids.map((id) => {
  const isThere = state.installed.includes(id);
  if (action === "install") {
    return { id, status: isThere ? "present" : "planned", parts: [{ status: "planned", detail: "x" }] };
  }
  const status = !isThere ? "missing" : id === "agy-cli" ? "unknown" : state.signedIn.includes(id) ? "signed-in" : "signed-out";
  return { id, title: id, status };
});
const reply = group === "info" ? { owner: "acme", repo: "app" }
  : action === "profile" ? { ramBytes: 16e9, modelTier: 0, modelStores: [] } : { results };
console.log(JSON.stringify({ ok: action !== "signin", ...reply }));
`;

/** A repo that uses Barbarik, on a machine with Git and nothing else. */
function machine(overrides: Partial<CliContext> = {}, repo: Record<string, unknown> = {}) {
  const cwd = tempTree({
    ".git/HEAD": "",
    ".barbarik/brk.json": {},
    ...fakeVk(VK),
    "node_modules/@itsaorg/vishwakarma/state.json": { installed: ["git"], signedIn: [] },
    ...repo,
  });
  const file = path.join(cwd, "node_modules/@itsaorg/vishwakarma/state.json");
  const read = () =>
    JSON.parse(readFileSync(file, "utf8")) as { installed: string[]; signedIn: string[] };
  const ran: string[] = [];
  const broken = new Set<string>();
  const context = fakeContext({
    cwd,
    interactive: true,
    // Nobody listens there, so there is no Ollama.
    env: { PATH: "", OLLAMA_HOST: "127.0.0.1:9" },
    exec: (program, args, folder, options) =>
      program === "git"
        ? { code: 0, stdout: `${path.join(cwd, ".git")}\n`, stderr: "" }
        : exec(program, args, folder, options),
    run: ([, , ...args]) => {
      ran.push(args.join(" "));
      const state = read();
      const ids = args.slice(2).filter((arg) => !arg.startsWith("--") && !broken.has(arg));
      state[args[1] === "install" ? "installed" : "signedIn"].push(...ids);
      writeFileSync(file, JSON.stringify(state));
      return broken.size > 0 ? 1 : 0;
    },
    ...overrides,
  });
  return { context, cwd, ran, broken };
}

/** A person who uses Claude Code and Antigravity, and answers every question the same way. */
function person(yes: boolean): Questions & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    confirm: (message) => {
      asked.push(message);
      return Promise.resolve(yes);
    },
    pickOne: (_message, choices) => {
      const [choice] = choices;
      if (!choice) throw new Error("no choice");
      return Promise.resolve(choice.value);
    },
    pickSome: (_message, choices) => Promise.resolve(choices.slice(0, 2).map(({ value }) => value)),
  };
}

const nobody: Questions = {
  confirm: () => Promise.reject(new Error("must not ask")),
  pickOne: () => Promise.reject(new Error("must not ask")),
  pickSome: () => Promise.reject(new Error("must not ask")),
};

const statuses = (steps: unknown) =>
  Object.fromEntries((steps as SetupStep[]).map(({ id, status }) => [id, status]));

describe("brk setup", () => {
  it("does everything for a person, and nothing twice", async () => {
    const { context, cwd, ran } = machine();
    const first = await setup(context, FLAGS, person(true));
    expect(ran).toEqual([
      "machine install gh claude-cli agy-cli --yes",
      "machine signin gh claude-cli agy-cli",
    ]);
    expect(statuses(first.data.steps)).toEqual({
      answers: "done",
      tools: "done",
      "sign-ins": "done",
      "local model": "skipped",
      skills: "done",
      files: "done",
      watch: "done",
      // brk is not installed for all folders here.
      "at login": "skipped",
    });
    expect(existsSync(path.join(cwd, ".claude", "agents", "chari.md"))).toBe(true);
    const again = await setup(context, FLAGS, nobody);
    expect(ran).toHaveLength(2);
    expect(statuses(again.data.steps)).toMatchObject({
      answers: "ready",
      tools: "ready",
      "sign-ins": "ready",
      skills: "ready",
      files: "ready",
      watch: "ready",
    });
  });

  it.each([
    ["CI", { env: { PATH: "", CI: "true" } }, FLAGS],
    ["no terminal", { interactive: false }, FLAGS],
    ["--json", {}, { ...FLAGS, json: true }],
  ])("only writes the files with %s", async (_name, overrides, options) => {
    const { context, cwd, ran } = machine(overrides);
    const { data, exitCode } = await setup(context, options, nobody);
    expect(ran).toEqual([]);
    expect(exitCode).toBe(0);
    expect(existsSync(path.join(cwd, "AGENTS.md"))).toBe(true);
    expect(existsSync(path.join(context.home, ".barbarik"))).toBe(false);
    expect(existsSync(path.join(context.home, ".claude"))).toBe(false);
    const { files, ...others } = statuses(data.steps);
    expect(files).toBe("done");
    expect(new Set(Object.values(others))).toEqual(new Set(["skipped"]));
  });

  it("goes on after each no, and names the command for later", async () => {
    const { context, cwd, ran } = machine();
    const { data, text } = await setup(context, FLAGS, person(false));
    expect(ran).toEqual(["machine signin gh claude-cli agy-cli"].slice(1));
    expect(statuses(data.steps)).toMatchObject({
      tools: "skipped",
      skills: "skipped",
      files: "done",
      watch: "skipped",
    });
    expect(text.join("\n")).toContain("vk machine install gh claude-cli agy-cli");
    expect(existsSync(path.join(cwd, "AGENTS.md"))).toBe(true);
  });

  it("goes on when a tool cannot be installed", async () => {
    const { context, broken } = machine();
    broken.add("claude-cli");
    const { data, text, exitCode } = await setup(context, FLAGS, person(true));
    expect(statuses(data.steps)).toMatchObject({ tools: "failed", files: "done", watch: "done" });
    expect(text.join("\n")).toMatch(
      /Not installed: claude-cli\. Try again with: vk machine install/,
    );
    expect(exitCode).toBe(0);
  });

  it("asks nothing with --yes, and leaves the choices of a person open", async () => {
    const { context, ran } = machine();
    const { data } = await setup(context, { ...FLAGS, yes: true }, nobody);
    expect(ran).toEqual(["machine install gh --yes"]);
    expect(statuses(data.steps)).toMatchObject({
      answers: "done",
      tools: "done",
      "sign-ins": "skipped",
      files: "done",
      watch: "skipped",
    });
  });

  it("changes nothing with --dry-run", async () => {
    const { context, cwd, ran } = machine();
    const { data } = await setup(context, { ...FLAGS, dryRun: true }, nobody);
    expect(ran).toEqual([]);
    expect(existsSync(path.join(cwd, "AGENTS.md"))).toBe(false);
    expect(existsSync(path.join(context.home, ".barbarik"))).toBe(false);
    expect(statuses(data.steps)).toMatchObject({
      answers: "planned",
      files: "planned",
      watch: "planned",
    });
  });

  it("only installs the agents that the repo and the person both want", async () => {
    const { context, ran } = machine(
      {},
      { ".barbarik/brk.json": { rules: { agents: ["claude"] } } },
    );
    await setup(context, FLAGS, person(true));
    expect(ran[0]).toBe("machine install gh claude-cli --yes");
  });

  it("leaves a repo without Barbarik alone when nobody is there, and asks a person", async () => {
    const { context, cwd } = machine({ interactive: false });
    const config = path.join(cwd, ".barbarik", "brk.json");
    const other = machine({ interactive: false, cwd: tempTree({ ".git/HEAD": "" }) });
    expect(existsSync(config)).toBe(true);
    const { data } = await setup(other.context, FLAGS, nobody);
    expect(statuses(data.steps).files).toBe("skipped");
    expect(existsSync(path.join(other.context.cwd, "AGENTS.md"))).toBe(false);
    const outside = await setup({ ...context, cwd: tempTree() }, FLAGS, nobody);
    expect(statuses(outside.data.steps)).toMatchObject({ files: "skipped", watch: "skipped" });
  });

  it("does not add @itsaorg/barbarik to package.json, and still recognizes a repo that has it", async () => {
    const manifest = { name: "my-app", devDependencies: {} };
    const plain = machine({ interactive: false }, { "package.json": manifest });
    await setup(plain.context, FLAGS, nobody);
    expect(JSON.parse(readFileSync(path.join(plain.cwd, "package.json"), "utf8"))).toEqual(
      manifest,
    );

    const pinnedRoot = tempTree({
      ".git/HEAD": "",
      "package.json": { name: "old-app", devDependencies: { "@itsaorg/barbarik": "0.6.0" } },
      ...fakeVk(VK),
      "node_modules/@itsaorg/vishwakarma/state.json": { installed: ["git"], signedIn: [] },
    });
    const pinned = machine({ interactive: false, cwd: pinnedRoot });
    const { data } = await setup(pinned.context, FLAGS, nobody);
    expect(statuses(data.steps).files).toBe("done");
    expect(existsSync(path.join(pinnedRoot, "AGENTS.md"))).toBe(true);
  });

  it("fails when the files of the repo cannot be written", async () => {
    const { context } = machine({ interactive: false }, { ".claude": "a file" });
    const { data, exitCode } = await setup(context, FLAGS, nobody);
    expect(statuses(data.steps).files).toBe("failed");
    expect(exitCode).toBe(1);
  });
});
