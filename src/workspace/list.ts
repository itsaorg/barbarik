// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { BRK_FOLDER } from "../config/files.js";
import type { Workspace } from "../types/index.js";
import { readJson } from "../util/read-json.js";

// No part starts with a dot or ends with one, so a path stays inside and never means `.git`.
const PART = "[A-Za-z0-9_](?:[\\w.-]*[\\w-])?";

const repoSchema = z.strictObject({
  path: z
    .string()
    .regex(
      new RegExp(`^${PART}(?:/${PART})*$`),
      "Use a folder inside the workspace, such as apps/web.",
    ),
  repo: z
    .string()
    .regex(/^[A-Za-z0-9][\w-]*\/[\w.-]+$/, "Use the name on GitHub, such as acme/app."),
  branch: z
    .string()
    .regex(/^\w[\w./-]*$/, "Use the name of a branch.")
    .optional(),
});

const listSchema = z
  .strictObject({
    $schema: z.string().optional(),
    name: z.string().min(1),
    repos: z.array(repoSchema).min(1, "Name at least one repo."),
  })
  .superRefine(({ repos }, context) => {
    // Lower case, because Windows and macOS see `App` and `app` as one folder.
    const paths = repos.map((repo) => `${repo.path.toLowerCase()}/`);
    paths.forEach((item, index) => {
      if (paths.some((other, at) => at !== index && item.startsWith(other))) {
        context.addIssue({
          code: "custom",
          path: ["repos", index, "path"],
          message: "Another repo already uses this folder, or one around it.",
        });
      }
    });
  });

const fileIn = (root: string) => path.join(root, BRK_FOLDER, "workspace.json");

/** Checks a list of repos. */
function parseList(value: unknown, source: string): Workspace {
  const list = listSchema.safeParse(value);
  if (!list.success) {
    const lines = list.error.issues.map(
      (issue) => `  ${issue.path.map(String).join(".") || "list"}: ${issue.message}`,
    );
    throw new CliError([`${source} is not a list of repos:`, ...lines].join("\n"));
  }
  const { name, repos } = list.data;
  return { name, repos };
}

/** Finds the workspace around a folder, or null. */
export function findWorkspace(start: string): { root: string; list: Workspace } | null {
  let root = path.resolve(start);
  while (!existsSync(fileIn(root))) {
    const parent = path.dirname(root);
    if (parent === root) {
      return null;
    }
    root = parent;
  }
  return { root, list: parseList(readJson(fileIn(root)), fileIn(root)) };
}

/** Reads a list from a file or an https address. */
export async function readList(source: string, cwd: string): Promise<Workspace> {
  if (!/^[a-z]+:\/\//i.test(source)) {
    const file = path.resolve(cwd, source);
    const value = readJson(file);
    if (value === undefined) {
      throw new CliError(`There is no ${file}.`);
    }
    return parseList(value, file);
  }
  if (!source.startsWith("https://")) {
    throw new CliError(`${source} is not safe. Use an address that starts with https://`);
  }
  let value: unknown;
  try {
    const response = await fetch(source, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) {
      throw new Error(`the server answered ${String(response.status)}`);
    }
    value = await response.json();
  } catch (error) {
    throw new CliError(
      `Could not read ${source}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return parseList(value, source);
}

/** Keeps a list in its workspace, so that later commands need no address. */
export function saveList(root: string, list: Workspace): void {
  mkdirSync(path.dirname(fileIn(root)), { recursive: true });
  writeFileSync(fileIn(root), `${JSON.stringify(list, null, 2)}\n`, { flag: "wx" });
}
