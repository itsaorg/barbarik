// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { serviceOff, serviceOn } from "../../src/commands/service-login.js";
import { setup } from "../../src/commands/setup.js";
import { readDevice } from "../../src/device/profile.js";
import { readJournal } from "../../src/runner/journal.js";
import { addressOf, askToStop, beTheOnlyOne } from "../../src/runner/only-one.js";
import { findService, isServiceOn } from "../../src/service/find.js";
import { withLog } from "../../src/service/log-file.js";
import type { CliContext, GlobalOptions } from "../../src/types/index.js";
import { answer, fakeBoard, readyCard } from "../fake-board.js";
import { fakeContext, tempTree } from "../helpers.js";

const FLAGS: GlobalOptions = { yes: true, json: false, dryRun: false, verbose: false };
const yes = () => Promise.resolve(true);
const no = () => Promise.resolve(false);
const ok = { code: 0, stdout: "", stderr: "" };

/** A device of some kind. Its system only remembers what it was told, so nothing real changes. */
function device(platform: NodeJS.Platform, refuse: (command: string) => boolean = () => false) {
  const isWindows = platform === "win32";
  const pkg = `${isWindows ? "" : "lib/"}node_modules/@itsaorg/barbarik`;
  const global = tempTree({
    "bin/x": "",
    [`${pkg}/package.json`]: { version: "0.3.0", bin: { brk: "dist/cli/main.js" } },
    [`${pkg}/dist/cli/main.js`]: "",
  });
  const repo = tempTree({ ".git/HEAD": "" });
  const home = tempTree({
    ".barbarik/device.json": {
      agents: { claude: {} },
      watched: [{ repo: "acme/app", folder: repo, account: "ana" }],
    },
  });
  const calls: string[] = [];
  let isOn = false;
  const context = fakeContext({
    ...{ home, platform, cwd: repo },
    env: { PATH: isWindows ? global : path.join(global, "bin") },
    exec: (program, args) => {
      const command = [program, ...args].join(" ");
      if (program.endsWith("whoami.exe")) {
        return { ...ok, stdout: '"pc\\ana","S-1-5-21-7"\r\n' };
      }
      if (/\/query|is-enabled|launchctl print/.test(command)) {
        return { ...ok, code: isOn ? 0 : 1 };
      }
      calls.push(command);
      if (refuse(command)) {
        return { code: 1, stdout: "", stderr: "Access is denied." };
      }
      if (/\/create| enable |bootstrap/.test(command)) {
        isOn = true;
      }
      if (/\/delete| disable |bootout/.test(command)) {
        isOn = false;
      }
      return ok;
    },
  });
  return { context, home, calls };
}

const text = (context: CliContext) => {
  const { file, encoding } = findService(context);
  return readFileSync(file, encoding);
};

describe.each(["win32", "linux", "darwin"] as const)("brk service on %s", (platform) => {
  it("turns on and off, and leaves nothing behind", async () => {
    const { context, calls } = device(platform);
    const { file } = findService(context);
    const plan = await serviceOn(context, { ...FLAGS, dryRun: true }, yes);
    expect(plan.text.join("\n")).toContain("--background");
    expect(
      (await serviceOn({ ...context, interactive: true }, { ...FLAGS, yes: false }, no)).data.on,
    ).toBe(false);
    expect([existsSync(file), calls]).toEqual([false, []]);

    expect((await serviceOn(context, FLAGS, yes)).data.on).toBe(true);
    expect(text(context)).toMatch(/main\.js/);
    expect(isServiceOn(context)).toBe(true);
    await serviceOff(context, { ...FLAGS, dryRun: true });
    expect(existsSync(file)).toBe(true);
    await serviceOff(context, FLAGS);
    expect([existsSync(file), isServiceOn(context)]).toEqual([false, false]);
    expect(calls.join("\n")).not.toMatch(/sudo|highest/i);
  });
});

describe("brk service", () => {
  it("uses the second way when Windows allows no task at the login", async () => {
    let first = true;
    const { context } = device("win32", (command) => {
      const refuse = first && command.includes("/create");
      first &&= !refuse;
      return refuse;
    });
    expect((await serviceOn(context, FLAGS, yes)).data.on).toBe(true);
    expect(text(context)).toContain("<TimeTrigger>");
    expect(text(context)).not.toContain("<LogonTrigger>");
  });

  it("says why it did not work, and removes its file", async () => {
    const { context } = device("win32", (command) => command.includes("/create"));
    await expect(serviceOn(context, FLAGS, yes)).rejects.toThrow(/Access is denied/);
    expect(existsSync(findService(context).file)).toBe(false);
  });

  it("needs a brk for all folders, but no watched repo", async () => {
    const { context, home } = device("linux");
    await expect(serviceOn({ ...context, env: { PATH: "" } }, FLAGS, yes)).rejects.toThrow(
      /npm install --global @itsaorg\/barbarik/,
    );
    writeFileSync(path.join(home, ".barbarik/device.json"), "{}");
    expect((await serviceOn(context, FLAGS, yes)).text.join()).toContain("brk watch add");
  });

  it("is offered by setup, which remembers a no", async () => {
    const { context } = device("linux");
    const questions = { confirm: no, pickOne: no as never, pickSome: no as never };
    const at = async () => {
      const { data } = await setup(
        { ...context, interactive: true },
        { ...FLAGS, yes: false },
        questions,
      );
      return (data.steps as { id: string; detail: string }[]).find(({ id }) => id === "at login");
    };
    expect(await at()).toMatchObject({ detail: "Nothing was changed." });
    expect(readDevice(context.home)?.atLogin).toBe("no");
    expect(await at()).toMatchObject({ detail: expect.stringMatching(/said no before/) as string });
  });

  it.skipIf(spawnSync("systemd-analyze", ["--version"]).status !== 0)(
    "writes a unit that systemd accepts",
    async () => {
      const { context } = device("linux");
      await serviceOn(context, FLAGS, yes);
      const { file } = findService(context);
      const { stderr } = spawnSync("systemd-analyze", ["verify", "--user", file], {
        encoding: "utf8",
      });
      expect(stderr.split("\n").filter((line) => line.includes("barbarik.service"))).toEqual([]);
    },
  );
});

describe("a brk run in the background", () => {
  it.each(["run", "update"] as const)("has a short address for %s, as macOS needs", (work) => {
    const name = addressOf(tempTree(), work)
      .split(/[\\/]/)
      .find((part) => part.startsWith("brk-") && !part.startsWith("brk-tests-"));
    expect(name?.length).toBeLessThanOrEqual(24);
  });

  it("ends politely when it is asked to", async () => {
    const home = tempTree();
    let asked = 0;
    const giveBack = await beTheOnlyOne(home, () => {
      asked += 1;
    });
    expect(await askToStop(home, 200)).toBe(false);
    expect(asked).toBe(1);
    const end = askToStop(home);
    await giveBack();
    expect(await end).toBe(true);
  });

  it("stops its agent, keeps the card, and writes a log", async () => {
    const board = fakeBoard([readyCard(7)], async ({ signal }) => {
      void askToStop(board.home);
      await new Promise((resolve) => signal?.addEventListener("abort", resolve));
      return { code: 1, stdout: "", stderr: "", stopped: "asked" };
    });
    const { data } = await board.brk(["run", "--background"]);
    expect(data).toMatchObject({ cards: [{ outcome: "stopped" }] });
    const file = path.join(board.home, ".barbarik", "service.log");
    expect(readFileSync(file, "utf8")).toMatch(/Claude Code works on/);
  });

  it("can be stopped during its first chores, and starts no agent after that", async () => {
    const controller = new AbortController();
    const board = fakeBoard([readyCard(7)], () => answer("done"), { chores: true });
    const now: unknown[] = [];
    const { data } = await board.brk(["run", "--background"], {
      whenStopped: () => controller.signal,
      exec: (...args) => {
        now.push(readJournal(board.home).now);
        controller.abort();
        return board.exec(...args);
      },
    });
    expect(now[0]).toMatchObject({ background: true, pid: process.pid });
    expect(data).toMatchObject({ cards: [] });
    expect(board.agentCalls).toEqual([]);
  });

  it("starts a new log file before the old one gets too large", () => {
    const home = tempTree({ ".barbarik/service.log": "x".repeat(1_000_001) });
    withLog(fakeContext({ home })).progress("hello");
    const file = path.join(home, ".barbarik", "service.log");
    expect(readFileSync(file, "utf8")).toMatch(/hello\n$/);
    expect(readFileSync(file, "utf8").length).toBeLessThan(100);
    expect(existsSync(`${file}.old`)).toBe(true);
  });
});
