// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import type { Exec } from "../../src/types/index.js";
import { exec } from "../../src/util/exec.js";
import { findWorkspace } from "../../src/workspace/list.js";
import { cloneRepo, githubName } from "../../src/workspace/repos.js";
import { fakeContext, fakeVk, tempTree } from "../helpers.js";
import { gitRepo } from "../repo.js";

const web = { path: "apps/web", repo: "acme/web" };
const api = { path: "api", repo: "acme/api", branch: "develop" };

/** An empty folder, and repos on a GitHub that is really a folder on this machine. */
function setup(list: object = { name: "acme", repos: [api, web] }) {
  const source = gitRepo({ "a.txt": "one\n" });
  const github = tempTree();
  for (const name of ["api", "web"]) {
    source.git("clone", "-q", "--bare", source.root, path.join(github, `${name}.git`));
  }
  const rewrite = `url.${github.replaceAll("\\", "/")}/.insteadOf=https://github.com/acme/`;
  const run: Exec = (file, args, cwd, options) =>
    exec(file, file === "git" ? ["-c", rewrite, ...args] : args, cwd, options);
  const root = tempTree({ "list.json": list });
  const brk = async (args: string[], cwd = root) => {
    const context = fakeContext({ cwd, exec: run });
    const code = await runCli([...args, "--json"], context);
    const data = JSON.parse(context.out()) as {
      repos: Record<string, unknown>[];
      warnings: string[];
    };
    return { code, data, err: context.err() };
  };
  return { root, brk, source, github };
}

describe("brk ws:bootstrap", () => {
  it("fills an empty folder, and changes nothing the second time", async () => {
    const { root, brk } = setup();
    const dry = await brk(["ws:bootstrap", "--from", "list.json", "--dry-run"]);
    expect(dry.data.repos.map(({ state }) => state)).toEqual(["missing", "missing"]);
    expect((await brk(["ws:bootstrap", "--from", "list.json"])).code).toBe(1);
    expect(readdirSync(root)).toEqual(["list.json"]);

    const first = await brk(["ws:bootstrap", "--from", "list.json", "--yes"]);
    expect(first.code).toBe(0);
    expect(first.data.repos.map(({ state }) => state)).toEqual(["cloned", "cloned"]);
    expect(readFileSync(path.join(root, "apps/web/a.txt"), "utf8").trim()).toBe("one");
    expect(readdirSync(path.join(root, ".barbarik/tmp"))).toEqual([]);

    const second = await brk(["ws:bootstrap"], path.join(root, "api"));
    expect(second.code).toBe(0);
    expect(second.data.repos.map(({ state }) => state)).toEqual(["present", "present"]);
  });

  it("never touches local work or a folder with something else", async () => {
    const { root, brk } = setup();
    mkdirSync(path.join(root, "apps/web"), { recursive: true });
    writeFileSync(path.join(root, "apps/web/mine.txt"), "mine");
    const first = await brk(["ws:bootstrap", "--from", "list.json", "--yes"]);
    expect(first.code).toBe(1);
    expect(first.data.repos.map(({ state }) => state)).toEqual(["cloned", "blocked"]);
    expect(first.data.warnings).toEqual([expect.stringContaining("is not a Git repo")]);
    expect(readdirSync(path.join(root, "apps/web"))).toEqual(["mine.txt"]);

    writeFileSync(path.join(root, "api/a.txt"), "my work");
    await brk(["ws:bootstrap", "--yes"]);
    expect(readFileSync(path.join(root, "api/a.txt"), "utf8")).toBe("my work");
    exec(
      "git",
      ["remote", "set-url", "origin", "https://github.com/other/api"],
      path.join(root, "api"),
    );
    const other = await brk(["ws:bootstrap", "--yes"]);
    expect(other.data.warnings).toContainEqual(expect.stringContaining("other/api"));
  });

  it("goes on after a clone that fails, and leaves no half clone", async () => {
    const gone = { path: "gone", repo: "acme/gone" };
    const { root, brk } = setup({ name: "acme", repos: [gone, api] });
    const { code, data } = await brk(["ws:bootstrap", "--from", "list.json", "--yes"]);
    expect(code).toBe(1);
    expect(data.repos.map(({ state }) => state)).toEqual(["failed", "cloned"]);
    expect(existsSync(path.join(root, "gone"))).toBe(false);
    expect(readdirSync(path.join(root, ".barbarik/tmp"))).toEqual([]);
  });

  it("does not take a clone that was killed for the repo", async () => {
    const { root, brk } = setup();
    await brk(["ws:bootstrap", "--from", "list.json", "--yes"]);
    const context = fakeContext({ exec: () => ({ code: null, stdout: "", stderr: "ETIMEDOUT" }) });
    expect(cloneRepo(root, api, context)).toBe("ETIMEDOUT");
    const { code, data } = await brk(["ws:bootstrap", "--yes"]);
    expect(code).toBe(1);
    expect(data.repos.map(({ state }) => state)).toEqual(["blocked", "present"]);
    expect(data.warnings).toEqual([expect.stringContaining("stopped halfway")]);
  });

  it("does not replace the list of a workspace", async () => {
    const { root, brk } = setup();
    await brk(["ws:bootstrap", "--from", "list.json", "--yes"]);
    writeFileSync(path.join(root, "list.json"), JSON.stringify({ name: "acme", repos: [api] }));
    const { code, err } = await brk(["ws:bootstrap", "--from", "list.json", "--yes"]);
    expect(code).toBe(1);
    expect(err).toContain("has another list");
    expect((await brk(["ws:bootstrap", "--from", "http://x.test/a.json"])).err).toContain(
      "not safe",
    );
    expect((await brk(["ws:bootstrap", "--from", "no.json"])).err).toContain("There is no");
  });

  it.each([
    [{ ...api, path: "../api" }],
    [{ ...api, path: "/api" }],
    [{ ...api, path: "C:/api" }],
    [{ ...api, path: ".git" }],
    [{ ...api, path: "a/../b" }],
    [{ ...api, repo: "--upload-pack=x/y" }],
    [{ ...api, repo: "https://example.com/x" }],
    [{ ...api, branch: "--config=x" }],
    [{ ...web, path: "APPS/web/inner" }],
  ])("refuses %j", async (repo) => {
    const { root, brk } = setup({ name: "acme", repos: [web, repo] });
    const { code, err } = await brk(["ws:bootstrap", "--from", "list.json", "--yes"]);
    expect(code).toBe(1);
    expect(err).toContain("repos.1");
    expect(readdirSync(root)).toEqual(["list.json"]);
  });
});

describe("brk ws:status", () => {
  it("shows branch, open work and distance for each repo", async () => {
    const { root, brk, source, github } = setup();
    expect((await brk(["ws:status"])).err).toContain("no workspace yet");
    await brk(["ws:bootstrap", "--from", "list.json", "--yes"]);
    writeFileSync(path.join(root, "api/new.txt"), "x");
    source.write("a.txt", "two\n");
    source.git("commit", "-qam", "second");
    source.git("push", "-q", path.join(github, "web.git"), "develop");

    const before = await brk(["ws:status"], path.join(root, "apps/web"));
    expect(before.data.repos).toMatchObject([
      { path: "api", state: "present", branch: "develop", uncommitted: 1, ahead: 0, behind: 0 },
      { path: "apps/web", uncommitted: 0, behind: 0 },
    ]);
    const after = await brk(["ws:status", "--fetch"]);
    expect(after.data.repos[1]).toMatchObject({ uncommitted: 0, ahead: 0, behind: 1 });

    exec("git", ["checkout", "-q", "-b", "mine"], path.join(root, "api"));
    const context = fakeContext({ cwd: root, exec });
    await runCli(["ws:status"], context);
    expect(context.out()).toMatch(/api +mine {2}1 file not committed, not on the remote/);
    expect(context.out()).toMatch(/apps\/web +develop {2}clean, 1 behind/);
  });
});

describe("the lists", () => {
  it("knows a repo by every address that GitHub offers", () => {
    for (const url of [
      "https://github.com/Acme/web.git",
      "https://me@github.com/acme/web",
      "git@github.com:acme/web.git",
      "ssh://git@github.com/acme/web.git\n",
    ]) {
      expect(githubName(url)).toBe("acme/web");
    }
    expect(githubName("https://github.com.evil.test/acme/web")).toBeNull();
  });

  it("has a list for itsaorg that is valid", () => {
    const text = readFileSync("workspaces/itsaorg.json", "utf8");
    const root = tempTree({ ".barbarik/workspace.json": JSON.parse(text) as object });
    expect(findWorkspace(root)?.list.repos.length).toBeGreaterThan(5);
  });
});

describe("brk host setup", () => {
  const tool = (status: string, detail = "") => ({
    id: "gh-cli",
    status,
    parts: [{ name: "gh", status, detail }],
  });
  const run = async (args: string[], plan: object, done: object = plan, ok = true) => {
    const calls: string[] = [];
    const context = fakeContext({
      cwd: tempTree({ ".git/HEAD": "", ...fakeVk("") }),
      exec: (_file, [, ...rest]) => {
        calls.push(rest.join(" "));
        const dry = rest.includes("--dry-run");
        const reply = { ok: dry || ok, results: [dry ? plan : done] };
        return { code: reply.ok ? 0 : 1, stdout: JSON.stringify(reply), stderr: "" };
      },
    });
    const code = await runCli(["host", "setup", ...args], context);
    return { code, calls, out: context.out() };
  };

  it("shows the plan, and installs only after a yes", async () => {
    const dry = await run(["gh-cli", "--dry-run"], tool("planned"));
    expect(dry.calls).toEqual(["machine install gh-cli --dry-run --json"]);
    expect((await run([], tool("planned"))).code).toBe(1);
    const real = await run(["--profile", "full", "--yes"], tool("planned"), tool("installed"));
    expect(real.calls[1]).toBe("machine install --profile full --yes --json");
    expect(real.out).toMatch(/gh-cli +installed/);
    expect((await run(["--yes"], tool("present"))).out).toContain("Nothing to install");
  });

  it("shows what failed", async () => {
    const failed = await run(["--yes"], tool("planned"), tool("failed", "no network"), false);
    expect(failed.code).toBe(1);
    expect(failed.out).toMatch(/gh-cli +failed: no network/);
  });
});
