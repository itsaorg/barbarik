// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { rmSync, symlinkSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isClosed, openFiles, resolveOpen } from "../../src/privacy/open-files.js";
import { whySensitive } from "../../src/privacy/sensitive.js";
import type { BranchChange } from "../../src/types/index.js";
import { exec } from "../../src/util/exec.js";
import { fakeContext } from "../helpers.js";
import { gitRepo } from "../repo.js";

const context = () => fakeContext({ exec });

describe("the files open to a local model", () => {
  it.each([
    ".envs/prod",
    "app/.ENVS/x.txt",
    "data/users.csv",
    "packages/a/Data/x.json",
    ".env",
    "app/.env.production",
    "keys/server.pem",
    "id_ed25519",
    ".npmrc",
    "config/credentials.json",
    "service-account-prod.json",
    "secrets.yaml",
  ])("never has %s", (file) => {
    expect(isClosed(file)).toBe(true);
  });

  it.each([".env.example", "src/data.ts", "src/database/x.ts", "docs/keys.md", "src/token.ts"])(
    "has %s",
    (file) => {
      expect(isClosed(file)).toBe(false);
    },
  );

  it("has only what Git tracks, also when a closed or ignored file is tracked", () => {
    const { root, write } = gitRepo({
      ".gitignore": "ignored.txt\n",
      "ignored.txt": "tracked by force",
      "a.txt": "a",
      "src/ü b.txt": "b",
      "data/x.csv": "x",
      ".envs/prod": "x",
    });
    write("new.txt", "not tracked");
    expect([...openFiles(root, context())].sort()).toEqual([".gitignore", "a.txt", "src/ü b.txt"]);
  });

  it("cannot be left through a path or a link", () => {
    const { root } = gitRepo({ "a.txt": "a", "docs/x.txt": "x", "data/docs/x.txt": "secret" });
    const open = openFiles(root, context());
    expect(resolveOpen(root, "./docs/../a.txt", open)).toBe(path.join(root, "a.txt"));
    expect(resolveOpen(root, "docs\\x.txt", open)).toBe(path.join(root, "docs", "x.txt"));
    const wrong = ["../a.txt", "data/docs/x.txt", "docs/../data/docs/x.txt", root, "/etc/passwd"];
    for (const file of wrong) {
      expect(() => resolveOpen(root, file, open), file).toThrow(/not open to local models/);
    }
    // The tracked folder turns into a link to a closed one.
    rmSync(path.join(root, "docs"), { recursive: true });
    symlinkSync(path.join(root, "data", "docs"), path.join(root, "docs"), "junction");
    expect(() => resolveOpen(root, "docs/x.txt", open)).toThrow(/not open to local models/);
  });
});

describe("a sensitive change", () => {
  const change = (overrides: Partial<BranchChange>): BranchChange => ({
    base: "develop",
    files: ["src/a.ts"],
    untracked: [],
    text: "",
    ...overrides,
  });
  const diff = (...lines: string[]) =>
    [
      "diff --git a/src/a.ts b/src/a.ts",
      "--- a/src/a.ts",
      "+++ b/src/a.ts",
      "@@ -1 +1 @@",
      ...lines,
    ].join("\n");

  it.each([
    ["src/payments/pay.ts", "money"],
    ["contracts/Escrow.sol", "contracts"],
    ["src/userLogin.ts", "sign-in"],
    ["src/api_token.ts", "secrets"],
  ])("shows in the name %s", (file, topic) => {
    expect(whySensitive(change({ files: [file] }))).toContain(topic);
  });

  it("shows in a changed line, also in one that looks like a header", () => {
    expect(whySensitive(change({ text: diff("+const jwt = 1;") }))).toContain("sign-in");
    expect(whySensitive(change({ text: diff("--- the password column") }))).toContain("sign-in");
    expect(whySensitive(change({ text: diff(" const jwt = 1;", "+const x = 1;") }))).toBeNull();
  });

  it("does not take a part of a word for a match", () => {
    const text = diff("+const author = tokenizer(priceless);");
    expect(whySensitive(change({ files: ["src/authors.ts"], text }))).toBeNull();
  });

  it("includes a file that nobody checked", () => {
    expect(whySensitive(change({ untracked: ["x.ts"] }))).toContain("does not track x.ts");
  });
});
