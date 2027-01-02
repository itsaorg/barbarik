// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

// Installs the package the way a person gets it from npm, in a repo of its own, and runs it there.
// Run `npm run tsc:build` first. Everything it creates goes away again.
//
//   npm run pack:try

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../../", import.meta.url));
const manifest = JSON.parse(readFileSync(path.join(source, "package.json"), "utf8"));
const cwd = mkdtempSync(path.join(tmpdir(), "brk-package-"));

/** Runs one command line. On Windows npm and the commands it installs are scripts for a shell. */
function run(line, folder = cwd) {
  const { status, stdout, stderr } = spawnSync(line, {
    cwd: folder,
    shell: true,
    encoding: "utf8",
  });
  if (status !== 0) {
    throw new Error(`${line} ended with ${String(status)}\n${stdout}\n${stderr}`);
  }
  return stdout.trim();
}

/** Stops when something is not as it should be. */
function expect(what, right) {
  if (!right) {
    throw new Error(`Wrong: ${what}`);
  }
  console.log(`ok ${what}`);
}

/** Starts Barbarik, signs in with `brk ui`, and gets each page with everything that is written in it. */
async function tryPages(main) {
  // A home folder of its own, so that nothing of this person is read or changed.
  const home = path.join(cwd, "home");
  mkdirSync(path.join(home, ".barbarik"), { recursive: true });
  writeFileSync(path.join(home, ".barbarik", "device.json"), JSON.stringify({ updates: "off" }));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  const child = spawn(process.execPath, [main, "run", "--background"], {
    cwd: home,
    env,
    stdio: "ignore",
  });
  try {
    for (let tries = 0; !existsSync(path.join(home, ".barbarik", "page.json")); tries++) {
      if (tries > 300 || child.exitCode !== null) {
        const log = path.join(home, ".barbarik", "service.log");
        throw new Error(`No page. ${existsSync(log) ? readFileSync(log, "utf8") : ""}`);
      }
      await setTimeout(100);
    }
    const { status: code, stdout } = spawnSync(process.execPath, [main, "ui", "--no-open"], {
      cwd: home,
      env,
      encoding: "utf8",
    });
    const [, origin, ticket] = /(http:\/\/127\.0\.0\.1:\d+)\/#ticket=(\S+)/.exec(stdout) ?? [];
    expect("brk ui gives an address", code === 0 && origin !== undefined);
    const enter = () =>
      fetch(`${origin}/api/enter`, { method: "POST", headers: { "x-brk-key": ticket } });
    const { key } = await (await enter()).json();
    const look = (headers) => fetch(`${origin}/api/state`, { headers });
    expect("the page opens with it", (await look({ "x-brk-key": key })).status === 200);
    expect("the address works only once", (await enter()).status === 401);
    expect("the page needs a key", (await look({})).status === 401);
    const loaded = new Set();
    for (const page of ["/", "/work/", "/agents/", "/tools/", "/tools/git/", "/computer/"]) {
      const response = await fetch(origin + page);
      const html = await response.text();
      const rules = response.headers.get("content-security-policy") ?? "";
      for (const [, text] of html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
        const hash = createHash("sha256").update(text).digest("base64");
        expect(`${page} may run its script ${hash.slice(0, 6)}`, rules.includes(hash));
      }
      // The rules refuse a style inside the page, so none may be there.
      expect(`${page} has no style of its own`, !/<style|\sstyle="/.test(html));
      for (const [, file] of html.matchAll(/(?:src|href)="(\/[^"]*\.(?:js|css|svg)[^"]*)"/g)) {
        loaded.add(file);
      }
    }
    for (const file of loaded) {
      const { status } = await fetch(origin + file);
      expect(`brk ui serves ${file}`, status === 200);
    }
  } finally {
    child.kill();
    if (child.exitCode === null && child.signalCode === null) {
      await once(child, "exit");
    }
  }
}

try {
  // Without scripts, because `prepare` sets up the Git hooks of this repo.
  run(`npm pack --ignore-scripts --pack-destination "${cwd}"`, source);
  const file = readdirSync(cwd).find((name) => name.endsWith(".tgz"));
  writeFileSync(path.join(cwd, "package.json"), '{ "name": "app", "private": true }\n');
  run("git init --quiet");
  // npm brings vk along, because it is a peer.
  run(`npm install --no-audit --no-fund "./${file}"`);

  const bin = path.join("node_modules", ".bin");
  const brk = `"${path.join(bin, "brk")}"`;
  expect("brk has the right version", run(`${brk} --version`) === manifest.version);
  expect(
    "barbarik is the same command",
    run(`"${path.join(bin, "barbarik")}" --version`) === manifest.version,
  );
  expect("brk info finds vk", JSON.parse(run(`${brk} info --json`)).ok === true);
  const other = `node "${path.join(source, "dist/cli/main.js")}"`;
  const { brk: copy } = JSON.parse(run(`${other} info --json`));
  expect("another copy hands off to the one of the repo", copy.source === "repo");
  const pages = path.join(cwd, "node_modules", "@itsaorg", "barbarik", "dashboard", "out");
  expect(
    "the pages of brk ui are there",
    ["index.html", "work/index.html", "tools/git/index.html"].every((file) =>
      existsSync(path.join(pages, file)),
    ),
  );
  await tryPages(path.join(cwd, "node_modules", "@itsaorg", "barbarik", "dist/cli/main.js"));
  run(`${brk} init --yes`);
  const files = [
    ".claude/agents/chari.md",
    ".agents/agents/chari.md",
    ".claude/skills/astra/SKILL.md",
    "AGENTS.md",
  ];
  expect(
    "brk init writes subagents and skills",
    files.every((file) => existsSync(path.join(cwd, file))),
  );
  run(`${brk} init --check`);
  expect("brk init --check agrees", true);
} finally {
  rmSync(cwd, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
}
