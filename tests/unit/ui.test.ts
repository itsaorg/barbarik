// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import http from "node:http";
import { describe, expect, it, onTestFinished } from "vitest";
import { ui } from "../../src/commands/ui.js";
import { readJournal } from "../../src/runner/journal.js";
import { fakeContext, tempTree } from "../helpers.js";

/** Starts `brk ui`, and ends it after the test. */
async function start() {
  const home = tempTree({
    ".barbarik/device.json": {
      agents: { claude: { plan: "subscription", runsPerDay: 4 } },
      watched: [{ repo: "acme/app", folder: "gone", account: "ana" }],
    },
  });
  const stop = new AbortController();
  const context = fakeContext({ home, whenStopped: () => stop.signal });
  const opened: string[] = [];
  const end = ui(context, { ...FLAGS, open: true }, (address) => {
    opened.push(address);
    return Promise.resolve(true);
  });
  onTestFinished(async () => {
    stop.abort();
    await end;
  });
  await expect.poll(() => context.err() + context.out()).toContain("#key=");
  const [, origin = "", key = ""] =
    /(http:\/\/127\.0\.0\.1:\d+)\/#key=(\S+)/.exec(context.err() + context.out()) ?? [];
  const ticket = opened[0]?.split("#ticket=")[1] ?? "";
  /** `fetch` does not let a test choose the Host header. */
  const ask = (path: string, method = "GET", headers: http.OutgoingHttpHeaders = {}) =>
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
          .end();
      },
    );
  return { home, origin, key, ticket, opened, ask, stop, end };
}

const FLAGS = { yes: false, json: false, dryRun: false, verbose: false };

describe("brk ui", () => {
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

  it("gives the browser an address that works once, and a new key at every start", async () => {
    const first = await start();
    expect(first.opened).toHaveLength(1);
    expect(first.opened[0]).not.toContain(first.key);
    const enter = () => first.ask("/api/enter", "POST", { "x-brk-key": first.ticket });
    expect(JSON.parse((await enter()).body)).toEqual({ key: first.key });
    expect((await enter()).code).toBe(401);
    expect((await start()).key).not.toBe(first.key);
  });

  it("serves only its own three files, and ends cleanly", async () => {
    const { ask, stop, end } = await start();
    for (const path of ["/", "/page.css", "/page.js"]) {
      expect((await ask(path)).code).toBe(200);
    }
    for (const path of ["/../package.json", "/%2e%2e/package.json", "/constructor", "/x"]) {
      expect((await ask(path)).code).toBe(401);
    }
    stop.abort();
    expect((await end).text).toEqual(["The page has ended. The agents go on."]);
    await expect(ask("/")).rejects.toThrow(/ECONNREFUSED/);
  });

  it("starts nothing with --dry-run", async () => {
    const opened: string[] = [];
    const open = (address: string) => Promise.resolve(opened.push(address) > 0);
    await ui(fakeContext(), { ...FLAGS, dryRun: true, open: true }, open);
    expect(opened).toEqual([]);
  });
});

describe("the page", () => {
  const read = (name: string) => readFileSync(`ui/${name}`, "utf8");

  it("has every part that the script uses, and never writes HTML", () => {
    const html = read("index.html");
    const script = read("page.js");
    for (const [, id = ""] of script.matchAll(/byId\("([^"]+)"\)/g)) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(script).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
    expect(html + read("page.css")).not.toMatch(/https?:\/\//);
  });
});
