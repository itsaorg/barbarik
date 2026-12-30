// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { realpathSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { readGit, splitNames } from "../git/run.js";
import type { CliContext } from "../types/index.js";

/** Folders that a local model never sees, wherever they are in the repo. */
const CLOSED_FOLDERS = [".envs", "data", ".ssh", ".aws", ".gnupg", "secrets"];

/** Files that hold keys or passwords. The examples of a repo hold none, so they stay open. */
const CLOSED_FILES = [
  /^\.env(?!\.(example|sample|template)$)/,
  /\.(pem|key|p12|pfx|jks|keystore|kdbx|ppk|asc|gpg)$/,
  /^id_(rsa|dsa|ecdsa|ed25519)/,
  /^\.(npmrc|netrc|pypirc|pgpass|git-credentials)$/,
  /(^|[._-])(credentials?|secrets?|service[._-]?account)([._-].*)?\.(json|ya?ml|toml|ini|txt)$/,
];

/** Whether a path is closed by its name, also when Git tracks it. */
export function isClosed(file: string): boolean {
  // Lower case, because Windows and macOS open `Data/` when somebody asks for `data/`.
  const parts = file.toLowerCase().split("/");
  const name = parts.pop() ?? "";
  return (
    parts.some((folder) => CLOSED_FOLDERS.includes(folder)) ||
    CLOSED_FILES.some((pattern) => pattern.test(name))
  );
}

/** The files that a local model may open: tracked, not ignored, and not closed by their name. */
export function openFiles(root: string, context: CliContext): Set<string> {
  const list = (...args: string[]) =>
    splitNames(readGit(root, ["ls-files", "-z", ...args], context));
  const ignored = new Set(list("--cached", "--ignored", "--exclude-standard"));
  return new Set(list("--cached").filter((file) => !ignored.has(file) && !isClosed(file)));
}

/**
 * Gives the full path of a file that a local model asks for, or stops. Everything that a local
 * model reads goes through here. A link counts as the file behind it.
 */
export function resolveOpen(root: string, file: string, open: Set<string>): string {
  const refuse = () => new CliError(`${file} is not open to local models.`);
  const wanted = path.posix.normalize(file.replaceAll("\\", "/"));
  if (!open.has(wanted)) {
    throw refuse();
  }
  let real: string;
  let top: string;
  try {
    real = realpathSync.native(path.join(root, wanted));
    top = realpathSync.native(root);
  } catch {
    throw refuse();
  }
  if (!open.has(path.relative(top, real).replaceAll("\\", "/"))) {
    throw refuse();
  }
  return real;
}
