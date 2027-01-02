// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { changeUpdates, readUpdates } from "../../src/updates/state.js";
import { beTheOnlyOne } from "../../src/runner/only-one.js";
import { notify } from "../../src/util/notify.js";
import { fakeBoard } from "../fake-board.js";
import { fakeContext, fakeVk, tempTree } from "../helpers.js";

const item = (id: string, more: object = {}) => ({
  ...{ id, title: id.toUpperCase(), kind: "app", version: "1.0", latest: "1.1", hasUpdate: true },
  ...more,
});

const withUpdates = (...items: object[]) => {
  const board = fakeBoard([], undefined, { device: { watched: [] } });
  board.change((state) => {
    state.items = items;
  });
  return board;
};
const updated = (calls: string[]) => calls.filter((call) => call.startsWith("machine update"));

describe("brk updates", () => {
  it("looks without installing, and installs only what a person named", async () => {
    const board = withUpdates(item("vlc"), item("git"), item("node", { hasUpdate: false }));
    expect((await board.brk(["updates", "list"])).data).toMatchObject({ checkedAt: null });
    const { data } = await board.brk(["updates", "check"]);
    expect(data.updates).toMatchObject([{ id: "vlc", latest: "1.1" }, { id: "git" }]);
    expect((await board.brk(["updates", "install", "vlc"])).err).toContain("--yes");
    await board.brk(["updates", "install", "vlc", "--dry-run"]);
    expect(updated(board.vkCalls())).toEqual([]);
    const { data: after } = await board.brk(["updates", "install", "vlc", "--yes"]);
    expect(after).toMatchObject({ updates: [{ id: "vlc" }], left: [] });
    expect(updated(board.vkCalls())).toEqual(["machine update vlc --yes --json"]);
    expect(readUpdates(board.home).updates.map(({ id }) => id)).toEqual(["git"]);
  });

  it("refuses what it did not find, and says what was not installed", async () => {
    const board = withUpdates(item("vishwakarma"), item("vlc"));
    await board.brk(["updates", "check"]);
    expect((await board.brk(["updates", "install", "--yes"])).err).toContain("--all");
    expect((await board.brk(["updates", "install", "zoom", "--yes"])).err).toContain("zoom");
    board.change((state) => {
      state.stuck = ["vlc"];
    });
    const { data, code } = await board.brk(["updates", "install", "--all", "--yes"]);
    expect(code).toBe(1);
    expect(data.left).toMatchObject([{ id: "vlc" }]);
    expect(JSON.stringify(data.left)).toContain("The old version is still there");
    // npm replaces vk while it works, so that comes last.
    expect(updated(board.vkCalls())).toEqual(["machine update vlc vishwakarma --yes --json"]);
  });

  it("shows why an update failed, without the animations of winget", async () => {
    const board = withUpdates(item("git"), item("windows-terminal"), item("vlc"));
    await board.brk(["updates", "check"]);
    const reasons = {
      git: "These programs use it: bash (12). Close them.",
      "windows-terminal": "The server did not answer.",
    };
    board.change((state) => {
      state.stuck = Object.keys(reasons);
      state.reasons = reasons;
      state.noise =
        "\r   - \r   \\ \r\n\r\n  ██▒▒  1 MB / 2 MB\r   | \rFound Git\r\n   / \r  \r\nFailed";
    });
    const { out, err, code } = await board.show(["updates", "install", "--all", "--yes"]);
    expect(code).toBe(1);
    expect(out).toContain("✅ VLC 1.0 to 1.1");
    expect(out).toContain(`❌ GIT 1.0 to 1.1 was not installed. ${reasons.git}`);
    expect(out).toContain(`❌ WINDOWS-TERMINAL 1.0 to 1.1 was not installed. The server did`);
    expect(out + err).not.toMatch(/Close these apps|still open|█|"ok"/);
    expect(err).toContain("Found Git\nFailed\n");
  });

  it("waits for another update, and leaves out what that one did", async () => {
    const board = withUpdates(item("vlc"), item("git"));
    await board.brk(["updates", "check"]);
    const giveBack = await beTheOnlyOne(board.home, undefined, "update");
    const sleep = async () => {
      changeUpdates(board.home, ({ updates }) => ({
        updates: updates.filter(({ id }) => id !== "vlc"),
      }));
      await giveBack();
    };
    const args = ["updates", "install", "--all", "--yes"];
    const { err, data } = await board.brk(args, { sleep });
    expect(err).toContain("Another update is running");
    expect(data.updates).toMatchObject([{ id: "git" }]);
    expect(updated(board.vkCalls())).toEqual(["machine update git --yes --json"]);
  });

  it("skips one version, and counts the next one again", async () => {
    const board = withUpdates(item("vlc"), item("git"));
    await board.brk(["updates", "check"]);
    await board.brk(["updates", "skip", "vlc"]);
    await board.brk(["updates", "install", "--all", "--yes"]);
    expect(updated(board.vkCalls())).toEqual(["machine update git --yes --json"]);
    await board.brk(["updates", "skip", "vlc", "--undo"]);
    expect(readUpdates(board.home).skipped).toEqual({});
    await board.brk(["updates", "skip", "vlc"]);
    board.change((state) => {
      state.items = [item("vlc", { latest: "1.2" })];
    });
    await board.brk(["updates", "check"]);
    await board.brk(["updates", "install", "--all", "--yes"]);
    expect(updated(board.vkCalls())).toHaveLength(2);
  });

  it("needs a vk that can list", async () => {
    const PATH = tempTree(fakeVk("", "0.7.0"));
    const { checkUpdates } = await import("../../src/updates/check.js");
    const context = fakeContext({ platform: "win32", env: { PATH } });
    await expect(checkUpdates(context)).rejects.toThrow(/vk 0\.8\.0 or newer/);
  });
});

describe("the message about updates", () => {
  /** What `brk run` does after each login. */
  const login = (board: ReturnType<typeof fakeBoard>, hoursAgo: number) => {
    board.setChores({ updates: new Date(Date.now() - hoursAgo * 60 * 60_000).toISOString() });
    return board.brk(["run", "--once"]);
  };

  it("comes once for each version, and again after the days of later", async () => {
    const board = fakeBoard([]);
    board.change((state) => {
      state.items = [item("vlc")];
    });
    await login(board, 2);
    expect(board.messages).toEqual([expect.stringContaining("VLC 1.0 to 1.1")]);
    await login(board, 2);
    expect(board.messages).toHaveLength(1);
    board.change((state) => {
      state.items = [item("vlc", { latest: "1.2" })];
    });
    // A new start soon after a look does not look again.
    await login(board, 0);
    expect(board.messages).toHaveLength(1);
    expect((await board.brk(["updates", "later", "--days", "0"])).err).toContain("1 to 90");
    await board.brk(["updates", "later", "--days", "2"]);
    await login(board, 2);
    expect(board.messages).toHaveLength(1);
    await board.brk(["updates", "later"]);
    const { laterUntil } = readUpdates(board.home);
    expect(laterUntil).not.toBeNull();
  });

  it("never comes when the person turned it off", async () => {
    const board = fakeBoard([], undefined, { device: { updates: "off" } });
    board.change((state) => {
      state.items = [item("vlc")];
    });
    await login(board, 99);
    expect(board.messages).toEqual([]);
    expect(board.vkCalls().filter((call) => call.startsWith("machine list"))).toEqual([]);
  });

  it("cannot run a command that is in a name", () => {
    const calls: { program: string; args: string[]; env: object | undefined }[] = [];
    const text = '"; Remove-Item x; "$(whoami)';
    for (const platform of ["win32", "darwin", "linux"] as const) {
      const context = fakeContext({
        platform,
        exec: (program, args, _cwd, options) => {
          calls.push({ program, args, env: options?.env });
          return { code: 0, stdout: "", stderr: "" };
        },
      });
      notify("Title", text, context);
    }
    const [windows, mac, linux] = calls;
    expect(windows?.args.join(" ") ?? text).not.toContain(text);
    expect(mac?.args.join(" ") ?? text).not.toContain(text);
    expect(linux?.args).toEqual(["--", "Barbarik: Title", text]);
    expect(windows?.env).toMatchObject({ BRK_TEXT: text });
  });
});
