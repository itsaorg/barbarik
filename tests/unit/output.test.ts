// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { redact } from "../../src/output/redact.js";
import { createReporter } from "../../src/output/reporter.js";
import type { CliContext, GlobalOptions } from "../../src/types/index.js";
import { fakeContext, tempTree } from "../helpers.js";

const options: GlobalOptions = { yes: false, json: false, dryRun: false, verbose: false };
const TOKEN = `ghp_${"a".repeat(36)}`;
const VK = "/x/node_modules/@itsaorg/vishwakarma/dist/cli/main.js";

const brk = async (args: string[], overrides: Partial<CliContext> = {}) => {
  const context = fakeContext({ cwd: tempTree({ ".git/HEAD": "" }), terminal: true, ...overrides });
  const code = await runCli(args, context);
  return { code, out: context.out(), err: context.err().replace(/\d+\.\d s/g, "0.0 s") };
};

describe("what a person sees", () => {
  it("has a box around each command, with its result", async () => {
    const { out, err } = await brk(["config", "validate"]);
    expect(out).not.toMatch(/[╔┌]/);
    expect(err).toMatch(/^╔═+╗\n║ {2}▶️ {2}config validate — brk [\d.]+ {2}║\n╚═+╝\n/);
    expect(err).toMatch(/┌─+┐\n│ {2}✅ config validate \(0\.0 s\) {2}│\n└─+┘\n$/);
    const failed = await brk(["watch", "remove", "acme/app"]);
    expect(failed.err).toMatch(/Error: acme\/app is not watched[\s\S]*│ {2}❌ watch remove/);
  });

  it("is the same as before without a terminal, with --json and with --quiet", async () => {
    const plain = await brk(["config", "validate"], { terminal: false });
    expect(plain.err).toBe("");
    expect((await brk(["config", "validate", "--json"])).err).toBe("");
    expect(await brk(["config", "validate", "--quiet"])).toEqual(plain);
    expect((await brk(["--help"])).err).toBe("");
  });
});

describe("the programs that brk runs", () => {
  const report = (given: Partial<GlobalOptions>, stdout = "", terminal = true) => {
    const base = fakeContext({
      terminal,
      exec: () => ({ code: 0, stdout, stderr: "" }),
      run: () => 0,
    });
    const { context } = createReporter(base, () => ({ ...options, ...given }));
    return { context, err: base.err };
  };

  it("shows calls to vk as somebody would type them, and the rest only with --verbose", () => {
    const plain = report({});
    plain.context.exec("git", ["status"], ".");
    plain.context.exec("/x/node", [VK, "vcs", "clone", "acme/app", "--json"], ".");
    expect(plain.err()).toBe("▶️  vk vcs clone acme/app\n");
    const verbose = report({ verbose: true, json: true }, "one\ntwo", false);
    verbose.context.exec("git", ["status"], ".");
    expect(verbose.err()).toMatch(/^🔎 git status \(exit code 0, \d\.\d s\)\n {3}one\n {3}two\n$/);
  });

  it("never shows a token, or an answer that names an account", () => {
    const secret = report({ verbose: true }, `ana ana@example.com ${TOKEN}`);
    secret.context.exec("gh", ["api", "user", "--jq", ".login"], ".");
    secret.context.exec("node", [VK, "machine", "signin", "gh", "--check"], ".");
    secret.context.run(["git", "push", `https://ana:${TOKEN}@github.com/a/b`], ".");
    expect(secret.err()).not.toMatch(/ana|ghp_/);
    expect(redact(`password=${TOKEN}`)).toBe("password=[hidden]");
  });

  it("says what it does, unless --quiet is set", () => {
    const shown = report({});
    shown.context.progress("Cloning");
    expect(shown.err()).toBe("ℹ️  Cloning\n");
    const plain = report({}, "", false);
    plain.context.progress("Cloning");
    plain.context.run(["git", "push"], ".");
    expect(plain.err()).toBe("Cloning\n");
    const quiet = report({ quiet: true, verbose: true });
    quiet.context.progress("Cloning");
    quiet.context.exec("git", ["status"], ".");
    expect(quiet.err()).toBe("");
  });
});
