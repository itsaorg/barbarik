// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

// Asks Claude Code and Antigravity every question in prompts.json, in a small repo of its own,
// and checks that each one starts the right skill. It stops a tool as soon as that is known, but
// still uses your plan, so it is not a part of `npm run check`.
//
//   npm run skills:try
//   npm run skills:try -- claude grill-me safe-ops

import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { clearTimeout, setTimeout } from "node:timers";
import { fileURLToPath } from "node:url";

const AT_ONCE = 4;
const LIMIT_MS = 120_000;
const prompts = JSON.parse(readFileSync(new URL("./prompts.json", import.meta.url), "utf8"));
const brk = fileURLToPath(new URL("../../dist/cli/main.js", import.meta.url));

const TOOLS = {
  claude: {
    args: ["--model", "haiku", "--output-format", "stream-json", "--verbose"],
    started: (line) => /"name":"Skill","input":\{"skill":"([\w-]+)"/.exec(line)?.[1],
  },
  agy: {
    args: ["--mode", "plan", "--output-format", "stream-json"],
    // Antigravity starts a skill by reading its file.
    started: (line) => /skills[\\/]+([\w-]+)[\\/]+SKILL\.md/.exec(line)?.[1],
  },
};

const FILES = {
  "package.json": '{ "name": "shop", "type": "module", "scripts": { "test": "node --test" } }\n',
  "src/price.js":
    "export const formatPrice = (cents) => `${Math.round(cents) / 100} EUR`;\nexport const total = (prices) => prices.reduce((sum, price) => sum + price, 0);\n",
  "src/order.js":
    'import { formatPrice } from "./price.js";\nexport const show = (order) => formatPrice(order.price);\n',
  "schema/order.json": '{ "properties": { "price": { "type": "number" } } }\n',
  "db/001.sql": "ALTER TABLE orders ALTER COLUMN price TYPE text;\n",
  "docs/plan.md": "# Plan\n\n1. Store every price as text.\n2. Delete the old column.\n",
};

/** Runs one prompt, and returns the first skill that starts, or null. */
function tryPrompt(tool, prompt, cwd) {
  return new Promise((resolve) => {
    const child = spawn(tool, ["-p", prompt, ...TOOLS[tool].args], {
      cwd,
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    });
    let rest = "";
    let found = null;
    const timer = setTimeout(() => child.kill(), LIMIT_MS);
    child.stdout.setEncoding("utf8").on("data", (text) => {
      const lines = (rest + text).split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) {
        found ??= TOOLS[tool].started(line) ?? null;
      }
      if (found) {
        child.kill();
      }
    });
    child.on("error", () => undefined);
    child.on("close", () => {
      clearTimeout(timer);
      resolve(found);
    });
  });
}

const words = process.argv.slice(2);
const tools = Object.keys(TOOLS).filter((tool) => words.includes(tool));
const names = Object.keys(prompts).filter((name) => words.includes(name));
const jobs = (tools.length > 0 ? tools : Object.keys(TOOLS)).flatMap((tool) =>
  (names.length > 0 ? names : Object.keys(prompts)).map((name) => ({ tool, name })),
);

const cwd = mkdtempSync(path.join(tmpdir(), "brk-skills-"));
let wrong = 0;
try {
  for (const [file, text] of Object.entries(FILES)) {
    mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    writeFileSync(path.join(cwd, file), text);
  }
  spawnSync("git", ["init", "--quiet", "--initial-branch", "develop"], { cwd });
  const init = spawnSync(process.execPath, [brk, "init", "--yes"], { cwd, encoding: "utf8" });
  if (init.status !== 0) {
    throw new Error(`brk init failed. Run npm run tsc:build first. ${init.stderr}`);
  }
  const worker = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const found = await tryPrompt(job.tool, prompts[job.name], cwd);
      const right = found === job.name;
      wrong += right ? 0 : 1;
      console.log(
        `${right ? "ok   " : "wrong"} ${job.tool.padEnd(6)} ${job.name}${right ? "" : ` got ${found ?? "no skill"}`}`,
      );
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
} finally {
  // Windows needs a moment until the tools that were stopped let go of the folder.
  rmSync(cwd, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
}
process.exitCode = wrong > 0 ? 1 : 0;
