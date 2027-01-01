// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import process from "node:process";
import { describe, expect, it } from "vitest";
import { tools } from "../../src/commands/tools.js";
import type { LaunchResult, ToolState } from "../../src/types/index.js";
import { fakeContext, fakeVk, tempTree } from "../helpers.js";

const answer = (stdout: string, code: number | null = 0): LaunchResult => ({
  ...{ code, stdout, stderr: "", stopped: null },
});
const VERSIONS: Record<string, string> = {
  git: "git version 2.56.1.windows.2",
  gh: "gh version 2.106.1 (2026-12-04)",
  claude: "2.1.337 (Claude Code)",
};

/** Looks at the tools of a device that has Git, GitHub CLI and Claude Code. */
async function look(signIns: object | null, allowed: object = { claude: {} }) {
  const context = fakeContext({
    cwd: tempTree({ ".git/HEAD": "", ...fakeVk("") }),
    home: tempTree({ ".barbarik/device.json": { agents: allowed } }),
    // Nothing answers there, so a real Ollama of this device plays no part.
    env: { PATH: "", OLLAMA_HOST: "127.0.0.1:1" },
    launch: (file, args) => {
      if (file === process.execPath) {
        const results = Object.entries<unknown>({ ...signIns }).map(([id, status]) => ({
          id,
          status,
        }));
        return Promise.resolve(
          signIns === null
            ? answer(JSON.stringify({ ok: false, error: { message: "vk is broken" } }), 1)
            : answer(JSON.stringify({ ok: false, results })),
        );
      }
      expect(args).toEqual(["--version"]);
      const version = VERSIONS[file];
      return Promise.resolve(version ? answer(version) : answer("", null));
    },
  });
  const result = await tools(context);
  const all = result.data.tools as ToolState[];
  return { result, tool: (id: string) => all.find((one) => one.id === id) };
}

describe("brk tools", () => {
  it("shows each tool with its version and its sign-in", async () => {
    const { tool, result } = await look({ gh: "signed-in", "claude-cli": "signed-in" });
    expect(tool("vk")).toMatchObject({ version: "0.6.0", state: "good" });
    expect(tool("node")).toMatchObject({ version: process.versions.node });
    expect(tool("git")).toMatchObject({ version: "2.56.1", state: "good", signedIn: null });
    expect(tool("gh")).toMatchObject({ version: "2.106.1", state: "good", signedIn: true });
    expect(tool("claude")).toMatchObject({ version: "2.1.337", isUsed: true, fix: null });
    expect(result.warnings).toEqual([]);
  });

  it("calls a missing tool a problem only when somebody needs it", async () => {
    const { tool } = await look({ gh: "signed-in" }, { antigravity: {} });
    expect(tool("grok")).toMatchObject({ state: "missing", isUsed: false });
    expect(tool("antigravity")).toMatchObject({
      ...{ state: "problem", detail: "Not installed", fix: "vk machine install agy-cli" },
    });
  });

  it("says how to sign in", async () => {
    const { tool, result } = await look({ gh: "signed-out" });
    expect(tool("gh")).toMatchObject({ signedIn: false, fix: "vk machine signin gh" });
    expect(result.text.join("\n")).toContain("Not signed in. Run: vk machine signin gh");
    expect(tool("claude")).toMatchObject({ state: "good", signedIn: null });
  });

  it("shows the rest when vk cannot tell who is signed in", async () => {
    const { tool, result } = await look(null);
    expect(tool("gh")).toMatchObject({ state: "good", detail: "Cannot tell if it is signed in" });
    expect(result.warnings?.join()).toContain("vk is broken");
  });

  it("finds an Ollama that is there and does not run", async () => {
    VERSIONS.ollama = "ollama version is 0.40.26";
    const { tool } = await look({});
    delete VERSIONS.ollama;
    expect(tool("ollama")).toMatchObject({ state: "problem", fix: "ollama serve" });
  });
});
