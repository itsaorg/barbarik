// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { deviceSetup } from "../../src/commands/device.js";
import { updateDevice } from "../../src/device/profile.js";
import type { CliContext, Device, Questions } from "../../src/types/index.js";
import { fakeContext, tempTree } from "../helpers.js";

const FILE = ".barbarik/device.json";
const FLAGS = { yes: false, json: false, dryRun: false, verbose: false };
const read = (home: string) => JSON.parse(readFileSync(path.join(home, FILE), "utf8")) as Device;

/** Runs brk for a home folder and returns its answer. */
async function brk(home: string, args: string[], overrides: Partial<CliContext> = {}) {
  const context = fakeContext({ home, ...overrides });
  const code = await runCli([...args, "--json"], context);
  const data = JSON.parse(context.out()) as { error?: { message: string }; device?: Device };
  return { code, data, message: data.error?.message ?? "" };
}

/** A person who ticks Claude Code, and always takes the choice at this place. */
const person = (at: number, yes = true): Questions & { asked: string[] } => {
  const asked: string[] = [];
  return {
    asked,
    confirm: (message) => {
      asked.push(message);
      return Promise.resolve(yes);
    },
    pickOne: (message, choices) => {
      asked.push(message);
      const choice = choices[at];
      if (!choice) throw new Error("no such choice");
      return Promise.resolve(choice.value);
    },
    pickSome: (message, choices) => {
      asked.push(message);
      return Promise.resolve(choices.slice(0, 1).map(({ value }) => value));
    },
  };
};

describe("brk device", () => {
  it("asks once, and keeps the answers outside every repo", async () => {
    const context = fakeContext({ interactive: true });
    const first = person(1);
    expect((await deviceSetup(context, FLAGS, first)).data.saved).toBe(true);
    expect(first.asked).toHaveLength(4);
    expect(read(context.home)).toEqual({
      agents: { claude: { plan: "api", runsPerDay: 12 } },
      limits: { minutesPerRun: 60, turnsPerRun: 100, atOnce: 1, keepWeek: 30 },
      atLogin: null,
      hours: "09:00-18:00",
      updates: "day",
      watched: [],
    });
    expect(existsSync(path.join(context.cwd, ".barbarik"))).toBe(false);
    const second = person(0);
    await deviceSetup(context, FLAGS, second);
    expect(second.asked).toEqual([]);
    await deviceSetup(context, { ...FLAGS, again: true }, second);
    expect(read(context.home).agents.claude).toEqual({ plan: "subscription", runsPerDay: 4 });
  });

  it("asks nothing without a terminal, and takes the installed agents with --yes", async () => {
    const home = tempTree();
    const env = { PATH: tempTree({ agy: "", "agy.exe": "" }) };
    expect((await brk(home, ["device", "setup"], { env })).message).toMatch(/in a terminal/);
    await brk(home, ["device", "setup", "--dry-run"], { env });
    expect(existsSync(path.join(home, FILE))).toBe(false);
    await brk(home, ["device", "setup", "--yes"], { env });
    expect(read(home).agents).toEqual({ antigravity: { plan: "subscription", runsPerDay: 4 } });
  });

  it("changes one setting at a time, and refuses what makes no sense", async () => {
    const home = tempTree();
    const set = (...args: string[]) => brk(home, ["device", "set", ...args]);
    expect((await set("claude.runs", "5")).message).toMatch(/device set claude subscription/);
    for (const [name, value] of [
      ["claude", "subscription"],
      ["claude.runs", "9"],
      ["grok", "api"],
      ["grok", "off"],
      ["minutes", "30"],
      ["at-once", "2"],
      ["hours", "22:00-06:30"],
    ] as const) {
      expect((await set(name, value)).code, name).toBe(0);
    }
    const before = read(home);
    expect(before).toMatchObject({
      agents: { claude: { plan: "subscription", runsPerDay: 9 } },
      limits: { minutesPerRun: 30, turnsPerRun: 100, atOnce: 2, keepWeek: 30 },
      hours: "22:00-06:30",
    });
    expect(before.agents).not.toHaveProperty("grok");
    for (const [name, value, why] of [
      ["claude.runs", "many", /claude\.runsPerDay/],
      ["turns", "0", /limits\.turnsPerRun/],
      ["hours", "25:00-26:00", /two times/],
      ["updates", "hourly", /day, week, month, off/],
      ["claude", "gold", /subscription, api, free or off/],
      ["codex", "api", /no setting "codex"/],
      ["constructor", "1", /no setting/],
    ] as const) {
      expect((await set(name, value)).message, name).toMatch(why);
    }
    expect((await set("hours", "any", "--dry-run")).data.device?.hours).toBeNull();
    expect(read(home)).toEqual(before);
  });

  it("names what is wrong in a broken file, and replaces it only after a yes", async () => {
    const home = tempTree({ [FILE]: { hours: "always" } });
    for (const args of [["show"], ["setup", "--yes"], ["set", "minutes", "9"]]) {
      expect((await brk(home, ["device", ...args])).message).toMatch(/device\.json.*\n.*hours/);
    }
    const context = fakeContext({ home, interactive: true });
    await deviceSetup(context, FLAGS, person(0, false));
    expect(read(home)).toEqual({ hours: "always" });
    await deviceSetup(context, FLAGS, person(0));
    expect(read(home).hours).toBeNull();
    expect(readFileSync(path.join(home, `${FILE}.broken`), "utf8")).toContain("always");
  });

  it("keeps what a newer Barbarik wrote", () => {
    const home = tempTree({ [FILE]: { agents: { codex: { x: 1 } }, later: true } });
    updateDevice(home, (device) => ({ ...device, hours: "09:00-10:00" }));
    expect(read(home)).toMatchObject({ agents: { codex: { x: 1 } }, later: true });
  });
});
