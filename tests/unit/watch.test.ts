// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { readDevice } from "../../src/device/profile.js";
import { exec } from "../../src/util/exec.js";
import { fakeContext, fakeVk, tempTree } from "../helpers.js";

/** A repo on GitHub, and a home folder. Changing `login` signs somebody else in. */
function setup(repo: string | null = "app") {
  const info = JSON.stringify({ ok: true, owner: repo && "acme", repo });
  const root = tempTree(fakeVk(`console.log(${JSON.stringify(info)})`));
  exec("git", ["init", "--quiet"], root);
  const home = tempTree();
  const who = { login: "ana" as string | null };
  const brk = async (cwd: string, ...args: string[]) => {
    const context = fakeContext({
      cwd,
      home,
      exec: (file, list, folder, options) =>
        file === "gh"
          ? { code: who.login ? 0 : 1, stdout: `${who.login ?? ""}\n`, stderr: "" }
          : exec(file, list, folder, options),
    });
    const code = await runCli(["watch", ...args, "--json"], context);
    return { code, data: JSON.parse(context.out()) as Record<string, unknown> };
  };
  return { root, home, who, brk, list: () => readDevice(home)?.watched ?? [] };
}

describe("brk watch", () => {
  it("adds a repo once, with its folder and account, and takes it off again", async () => {
    const { root, brk, list } = setup();
    expect((await brk(root, "add")).code).toBe(1);
    await brk(root, "add", "--dry-run");
    expect(list()).toEqual([]);
    expect((await brk(root, "add", "--yes")).data).toMatchObject({ added: true });
    expect(list()).toEqual([
      {
        repo: "acme/app",
        folder: root,
        account: "ana",
        unprotected: false,
        fork: null,
        schedules: [],
      },
    ]);
    expect((await brk(root, "add", "--yes")).data).toMatchObject({ added: false });
    expect((await brk(root, "list")).data.watched).toMatchObject([{ isThere: true }]);
    expect((await brk(root, "remove", "acme/other")).data.error).toMatchObject({
      message: "acme/other is not watched. Watched: acme/app.",
    });
    expect((await brk(root, "remove", "Acme/App")).code).toBe(0);
    expect(list()).toEqual([]);
  });

  it("follows a changed account, and warns without one", async () => {
    const { root, who, brk, list } = setup();
    await brk(root, "add", "--yes");
    who.login = null;
    const { data } = await brk(root, "add", "--yes");
    expect(data.warnings).toEqual([expect.stringContaining("not signed in")]);
    expect(list()).toEqual([
      {
        repo: "acme/app",
        folder: root,
        account: null,
        unprotected: false,
        fork: null,
        schedules: [],
      },
    ]);
  });

  it("remembers the main checkout, not a worktree", async () => {
    const { root, brk, list } = setup();
    const git = (...args: string[]) =>
      exec("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", ...args], root);
    git("commit", "--quiet", "--allow-empty", "--no-verify", "-m", "one");
    const linked = path.join(tempTree(fakeVk("")), "linked");
    expect(git("worktree", "add", "--quiet", linked).code).toBe(0);
    await brk(linked, "add", "--yes");
    expect(list().map(({ folder }) => folder)).toEqual([root]);
  });

  it("needs a repo on GitHub", async () => {
    const { root, brk } = setup(null);
    expect((await brk(root, "add", "--yes")).data.error).toMatchObject({
      message: expect.stringContaining("not on GitHub") as string,
    });
  });
});
