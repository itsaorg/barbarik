// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import process from "node:process";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { ui } from "../../src/commands/ui.js";
import { readJournal, updateJournal } from "../../src/runner/journal.js";
import type { CardRun, PlanReading } from "../../src/types/index.js";
import { makeTicket, portsOf, prove, readDoor, ticketCheck, writeDoor } from "../../src/ui/door.js";
import { historyOf } from "../../src/ui/history.js";
import { contentRules, readPages } from "../../src/ui/pages.js";
import { openPanel } from "../../src/ui/panel.js";
import { plansOf } from "../../src/ui/plans.js";
import { readSystem } from "../../src/ui/system.js";
import { fakeContext, tempTree } from "../helpers.js";

const PAGES = {
  "index.html": `<script src="/a.js"></script><script>start()</script>`,
  "tools/git/index.html": "<p>Git</p>",
  "tools/git/__next.tools/part.txt": "part",
  "_next/a.js": "",
  "secret.key": "",
};

const homeWith = (folder: string) =>
  tempTree({
    ".barbarik/device.json": {
      agents: { claude: { plan: "subscription", runsPerDay: 4 } },
      watched: [{ repo: "acme/app", folder, account: "ana" }],
    },
  });

/** Serves the page, signs in, and ends it after the test. */
async function start(folder = "gone", home = homeWith(folder)) {
  const context = fakeContext({ home });
  const panel = await openPanel(context, [], tempTree(PAGES));
  let isEnded = false;
  const end = async () => {
    if (!isEnded) {
      isEnded = true;
      await panel.end(false);
    }
  };
  onTestFinished(end);
  const origin = `http://127.0.0.1:${String(panel.port)}`;
  const secret = readDoor(home)?.secret ?? "";
  /** `fetch` does not let a test choose the Host header. */
  const ask = (
    path: string,
    method = "GET",
    headers: http.OutgoingHttpHeaders = {},
    sent?: unknown,
  ) =>
    new Promise<{ code: number; body: string; headers: http.IncomingHttpHeaders }>(
      (resolve, reject) => {
        http
          .request(origin + path, { method, headers }, (response) => {
            let body = "";
            response.setEncoding("utf8").on("data", (text: string) => (body += text));
            response.on("end", () => {
              resolve({ code: response.statusCode ?? 0, body, headers: response.headers });
            });
          })
          .on("error", reject)
          .end(sent === undefined ? undefined : JSON.stringify(sent));
      },
    );
  const enter = (ticket: string) => ask("/api/enter", "POST", { "x-brk-key": ticket });
  const signIn = async () =>
    (JSON.parse((await enter(makeTicket(secret))).body) as { key: string }).key;
  return { context, home, origin, secret, key: await signIn(), enter, signIn, ask, end };
}

const FLAGS = { yes: false, json: false, dryRun: false, verbose: false };

describe("the dashboard", () => {
  it("shows what runs and waits, only with the key", async () => {
    const { key, ask, home } = await start();
    const { code, body } = await ask("/api/state", "GET", { "x-brk-key": key });
    expect(code).toBe(200);
    expect(JSON.parse(body)).toMatchObject({
      status: { running: false, agents: [{ agent: "claude", runsToday: 0, runsPerDay: 4 }] },
      limits: { minutesPerRun: 60 },
      watched: [{ repo: "acme/app", isThere: false }],
      runs: [],
    });
    expect(body).not.toContain(key);
    for (const wrong of ["", "x", key.slice(1)]) {
      expect((await ask("/api/state", "GET", { "x-brk-key": wrong })).code).toBe(401);
      expect((await ask("/api/pause", "POST", { "x-brk-key": wrong })).code).toBe(401);
    }
    expect(readJournal(home).pausedSince).toBeNull();
  });

  it("offers the watched repos, and the home folder without any", async () => {
    const repo = tempTree({ ".git/HEAD": "" });
    const { key, ask } = await start(repo);
    const { body } = await ask("/api/state", "GET", { "x-brk-key": key });
    expect(JSON.parse(body)).toMatchObject({ folders: [repo] });
    const none = await start();
    const { body: text } = await none.ask("/api/state", "GET", { "x-brk-key": none.key });
    expect(JSON.parse(text)).toMatchObject({ folders: [none.home] });
  });

  it("pauses and resumes", async () => {
    const { key, ask, home } = await start();
    const headers = { "x-brk-key": key };
    expect((await ask("/api/pause", "POST", headers)).code).toBe(200);
    expect(readJournal(home).pausedSince).not.toBeNull();
    expect((await ask("/api/resume", "POST", headers)).code).toBe(200);
    expect(readJournal(home).pausedSince).toBeNull();
    expect((await ask("/api/pause", "GET", headers)).code).toBe(404);
  });

  it("refuses other websites, also with the right key", async () => {
    const { key, ask, origin, home } = await start();
    const headers = { "x-brk-key": key };
    const port = new URL(origin).port;
    for (const more of [
      { host: `evil.example:${port}` },
      { host: `localhost:${port}` },
      { origin: "https://evil.example" },
      { origin: "null" },
      { "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "same-site" },
    ]) {
      expect((await ask("/api/pause", "POST", { ...headers, ...more })).code).toBe(403);
    }
    expect((await ask("/", "GET", { host: "evil.example" })).code).toBe(403);
    expect((await ask("/api/pause", "OPTIONS")).code).toBe(401);
    expect(readJournal(home).pausedSince).toBeNull();
    const { headers: sent } = await ask("/");
    expect(sent["access-control-allow-origin"]).toBeUndefined();
    expect(sent["content-security-policy"]).toMatch(/default-src 'none'.*frame-ancestors 'none'/);
  });

  it("lets a ticket in once, for a minute, and gives each browser a key of its own", async () => {
    const { enter, signIn, secret, home, key, end } = await start();
    const ticket = makeTicket(secret);
    expect((await enter(ticket)).code).toBe(200);
    for (const wrong of [
      ...["", "x", ticket, secret, makeTicket("other"), ticket.slice(0, -1)],
      ...[makeTicket(secret, Date.now() - 61_000), makeTicket(secret, Date.now() + 61_000)],
      // A proof for something else is no ticket.
      ticket.replace(/[^.]+$/, prove(secret, "hello", ticket.replace(/\.[^.]+$/, ""))),
    ]) {
      expect((await enter(wrong)).code).toBe(401);
    }
    expect(await signIn()).not.toBe(key);
    const port = readDoor(home)?.port;
    await end();
    expect(readDoor(home)).toBeNull();
    // The address stays, and the secret and the keys do not.
    const again = await start("gone", home);
    expect(readDoor(home)?.port).toBe(port);
    expect(again.secret).not.toBe(secret);
    expect((await again.enter(makeTicket(secret))).code).toBe(401);
    expect((await again.ask("/api/state", "GET", { "x-brk-key": key })).code).toBe(401);
  });

  it("forgets a key that nobody used for half a day", async () => {
    const { key, ask } = await start();
    const headers = { "x-brk-key": key };
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 11 * 3_600_000);
    onTestFinished(() => {
      clock.mockRestore();
    });
    expect((await ask("/api/state", "GET", headers)).code).toBe(200);
    clock.mockReturnValue(now + 24 * 3_600_000);
    expect((await ask("/api/state", "GET", headers)).code).toBe(401);
  });

  it("takes the next port when another program has the first one", async () => {
    const home = homeWith("gone");
    const [first = 0] = portsOf(home);
    const other = http.createServer();
    await new Promise<void>((resolve) => other.listen(first, "127.0.0.1", resolve));
    onTestFinished(() => void other.close());
    const { origin } = await start("gone", home);
    expect(portsOf(home).slice(1)).toContain(Number(new URL(origin).port));
  });

  it.skipIf(process.platform === "win32")("keeps its secret from other people", async () => {
    const { home } = await start();
    expect(statSync(path.join(home, ".barbarik/page.json")).mode & 0o077).toBe(0);
  });

  it("runs commands only with the key, and only what it understands", async () => {
    const { key, ask, home: cwd } = await start();
    const headers = { "x-brk-key": key };
    const wanted = {
      ...{ tool: "brk", command: "x", folder: cwd, values: {}, mode: "run", steps: false },
    };
    expect((await ask("/api/run", "POST", {}, wanted)).code).toBe(401);
    expect((await ask("/api/commands", "POST", {}, { folder: cwd })).code).toBe(401);
    expect((await ask("/api/job/1", "GET")).code).toBe(401);
    expect((await ask("/api/stop/1", "POST")).code).toBe(401);
    const run = async (sent: unknown) => {
      const { code, body } = await ask("/api/run", "POST", headers, sent);
      return [code, (JSON.parse(body) as { error: string }).error];
    };
    expect(await run(wanted)).toEqual([400, "brk has no command x."]);
    expect(await run({ ...wanted, shell: true })).toEqual([
      ...[400, "The page sent something that brk does not understand."],
    ]);
    expect((await run({ ...wanted, folder: tempTree() }))[1]).toMatch(/not on the watch list/);
    expect((await run({ ...wanted, command: "x".repeat(2 ** 20) }))[1]).toMatch(/too long/);
    expect((await ask("/api/run", "GET", headers)).code).toBe(404);
    expect((await ask("/api/job/1", "GET", headers)).code).toBe(400);
    const state = JSON.parse((await ask("/api/state", "GET", headers)).body) as object;
    expect(state).toMatchObject({ folders: [cwd], jobs: [] });
  });

  it("serves only its own files, and ends cleanly", async () => {
    const { ask, end, home } = await start();
    for (const path of ["/", "/?_rsc=1", "/_next/a.js", "/tools/git", "/tools/git/"]) {
      expect((await ask(path)).code).toBe(200);
      expect(await ask(path, "HEAD")).toMatchObject({ code: 200, body: "" });
    }
    // Next.js writes folders on Windows and asks with dots.
    expect((await ask("/tools/git/__next.tools.part.txt")).body).toBe("part");
    for (const path of ["/../package.json", "/%2e%2e/package.json", "/secret.key", "/x"]) {
      expect((await ask(path)).code).toBe(401);
    }
    expect((await ask("/", "POST")).code).toBe(401);
    await end();
    expect(existsSync(path.join(home, ".barbarik/page.json"))).toBe(false);
    await expect(ask("/")).rejects.toThrow(/ECONNREFUSED/);
  });
});

describe("brk ui", () => {
  const no = () => Promise.resolve(false);
  /** Opens nothing, and remembers the address. */
  const browser = () => {
    const opened: string[] = [];
    return { opened, open: (address: string) => Promise.resolve(opened.push(address) > 0) };
  };

  it("opens the page that runs, with a ticket", async () => {
    const { context, origin, enter, secret } = await start();
    const { opened, open } = browser();
    const { text } = await ui(context, { ...FLAGS, open: true }, open, no);
    expect(text).toEqual([`The page is open in your browser: ${origin}`]);
    const [at, ticket = ""] = (opened[0] ?? "").split("/#ticket=");
    expect(at).toBe(origin);
    expect((await enter(ticket)).code).toBe(200);
    expect((await enter(ticket)).code).toBe(401);
    const shown = await ui(context, { ...FLAGS, open: false }, open, no);
    expect(opened).toHaveLength(1);
    expect(shown.data.address).toContain(`${origin}/#ticket=`);
    expect(JSON.stringify(shown)).not.toContain(secret);
  });

  it("does not open another program that has the port", async () => {
    const home = homeWith("gone");
    const fake = http.createServer((_, response) => {
      response.end(JSON.stringify({ proof: "x" }));
    });
    await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
    onTestFinished(() => void fake.close());
    const { port } = fake.address() as AddressInfo;
    writeDoor(home, { port, secret: "s".repeat(43) });
    const now = {
      pid: process.pid,
      since: "",
      card: null,
      text: "",
      background: true,
      reasons: [],
    };
    updateJournal(home, () => ({ now }));
    const { opened, open } = browser();
    await expect(ui(fakeContext({ home }), { ...FLAGS, open: true }, open, no)).rejects.toThrow(
      /does not serve the page/,
    );
    expect(opened).toEqual([]);
  });

  it("starts the service when it does not run, and asks before it turns it on", async () => {
    const pkg = "lib/node_modules/@itsaorg/barbarik";
    const global = tempTree({
      "bin/x": "",
      [`${pkg}/package.json`]: { version: "0.8.0", bin: { brk: "main.js" } },
      [`${pkg}/main.js`]: "",
    });
    const home = homeWith("gone");
    const calls: string[] = [];
    let isOn = false;
    let service: ReturnType<typeof start> | undefined;
    const context = fakeContext({
      ...{ home, platform: "linux", interactive: true },
      env: { PATH: path.join(global, "bin") },
      exec: (_, [, verb = ""]) => {
        if (verb === "is-enabled") {
          return { code: isOn ? 0 : 1, stdout: "", stderr: "" };
        }
        calls.push(verb);
        isOn ||= verb === "enable";
        if (verb === "restart") {
          service = start("gone", home);
        }
        return { code: 0, stdout: "", stderr: "" };
      },
      sleep: () => new Promise((resolve) => setTimeout(resolve, 20)),
    });
    const { opened, open } = browser();
    const options = { ...FLAGS, open: true };
    expect((await ui(context, options, open, no)).text).toEqual(["Nothing was changed."]);
    expect(calls).toEqual([]);
    await ui(context, options, open, () => Promise.resolve(true));
    expect(calls).toContain("enable");
    expect(opened).toHaveLength(1);
    await (await service)?.end();
    calls.length = 0;
    await ui(context, options, open, no);
    expect(calls).toEqual(["restart"]);
    expect(opened).toHaveLength(2);
    await service;
  });

  it("starts nothing with --dry-run", async () => {
    const { opened, open } = browser();
    await ui(fakeContext(), { ...FLAGS, dryRun: true, open: true }, open, no);
    expect(opened).toEqual([]);
  });
});

describe("a ticket", () => {
  it("stays used until it is too old anyway", () => {
    const isTicket = ticketCheck("secret");
    const ticket = makeTicket("secret");
    expect([isTicket(ticket), isTicket(ticket), isTicket(makeTicket("secret"))]).toEqual([
      ...[true, false, true],
    ]);
  });
});

describe("the pages", () => {
  it("run only their own scripts", () => {
    const hash = createHash("sha256").update("start()").digest("base64");
    const rules = contentRules(
      `<script src="/a.js" async=""></script><script>start()</script><script id="x">start()</script>`,
    );
    expect(rules).toContain(`script-src 'self' 'sha256-${hash}';`);
    expect(rules).toMatch(/default-src 'none'.*frame-ancestors 'none'/);
    expect(rules).not.toContain("unsafe");
    expect(contentRules("")).toContain("script-src 'self';");
  });

  it("are missed when nobody built them", () => {
    expect(() => readPages(tempTree())).toThrow(/npm run dashboard:build/);
  });
});

describe("the numbers for the charts", () => {
  const now = new Date(2027, 0, 2, 9);
  const run = (day: number, agent: CardRun["agent"], outcome: CardRun["outcome"]): CardRun => ({
    ...{ id: "1", subagent: "shilpi", model: "sonnet", card: null, endedAt: null, detail: "" },
    ...{ url: null, agent, outcome, startedAt: new Date(2027, 0, day, 23).toISOString() },
  });

  it("count the runs of the last 14 days by agent and by their end", () => {
    const { days, outcomes } = historyOf(
      [
        ...[run(-13, "claude", "done"), run(-11, "claude", "done"), run(1, "claude", "failed")],
        ...[run(1, "antigravity", "blocked"), run(2, "claude", "running")],
      ],
      now,
    );
    expect(days).toHaveLength(14);
    expect(days[0]).toEqual({ day: "2026-12-20", claude: 1, antigravity: 0 });
    expect(days[12]).toEqual({ day: "2027-01-01", claude: 1, antigravity: 1 });
    expect(days[13]).toEqual({ day: "2027-01-02", claude: 1, antigravity: 0 });
    expect(outcomes).toEqual({ done: 1, failed: 1, blocked: 1, stopped: 0 });
  });

  it("add up the tokens by day, agent and repo", () => {
    const of = (card: string, tokens?: number): CardRun => ({
      ...run(2, "claude", "done"),
      ...{ card, tokens },
    });
    const { tokens } = historyOf([of("acme/app#1", 100), of("acme/web#2", 300), of("a/b#3")], now);
    expect(tokens.days[13]).toEqual({ day: "2027-01-02", claude: 400, antigravity: 0 });
    expect(tokens.repos).toEqual([
      { repo: "acme/web", tokens: 300 },
      { repo: "acme/app", tokens: 100 },
    ]);
    expect(tokens.uncounted).toBe(1);
  });

  it("say whether a week of a plan lasts until its reset", () => {
    const resetsAt = "2027-01-06T00:00:00.000Z";
    const reading = (at: string, used: number): PlanReading => ({
      ...{ agent: "claude", at, plan: null },
      windows: [{ window: "week", group: null, used, resetsAt }],
    });
    const later = new Date("2027-01-02T00:00:00Z");
    const [plan] = plansOf(
      [
        // The week before is not part of this one.
        reading("2026-12-29T00:00:00.000Z", 0.9),
        reading("2026-12-31T00:00:00.000Z", 0.2),
        reading("2027-01-02T00:00:00.000Z", 0.6),
      ],
      later,
    );
    expect(plan?.limits[0]).toMatchObject({
      used: 0.6,
      points: [{ used: 0.2 }, { used: 0.6 }],
      pace: { emptyAt: "2027-01-04T00:00:00.000Z" },
    });
    const slow = plansOf([reading("2027-01-02T00:00:00.000Z", 0.3)], later);
    expect(slow[0]?.limits[0]?.pace).toMatchObject({ emptyAt: null });
    expect(slow[0]?.limits[0]?.pace?.atReset).toBeCloseTo(0.7);
    const over = plansOf([reading("2027-01-02T00:00:00.000Z", 0.3)], new Date(resetsAt));
    expect(over[0]?.limits[0]?.pace).toBeNull();
    expect(plansOf([])).toEqual([]);
  });

  it("show each disk once, and the memory", () => {
    const { memory, cpu, disks } = readSystem([process.cwd(), process.cwd()]);
    expect(disks).toHaveLength(1);
    expect(memory.free).toBeLessThan(memory.total);
    expect(cpu.idle).toBeGreaterThan(0);
  });
});
