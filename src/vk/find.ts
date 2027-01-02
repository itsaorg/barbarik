// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, VkInstall } from "../types/index.js";
import { pathFolders } from "../util/on-path.js";
import { isRecord, readJson } from "../util/read-json.js";

const VK_PACKAGE = "@itsaorg/vishwakarma";

/** The oldest vk with every command Barbarik calls. */
export const MIN_VK = "0.6.0";

/** The oldest vk that knows `machine list`, which only the updates need. */
export const MIN_VK_UPDATES = "0.8.0";

/** Reads a copy of vk from a `node_modules` folder. The name `vk` on npm is another package. */
function readInstall(modules: string, source: VkInstall["source"]): VkInstall | null {
  const folder = path.join(modules, ...VK_PACKAGE.split("/"));
  if (!existsSync(path.join(folder, "package.json"))) {
    return null;
  }
  const root = realpathSync(folder);
  const pkg = readJson(path.join(root, "package.json"));
  const bin = isRecord(pkg) && isRecord(pkg.bin) ? pkg.bin.vk : undefined;
  if (!isRecord(pkg) || typeof bin !== "string" || typeof pkg.version !== "string") {
    return null;
  }
  const main = path.resolve(root, bin);
  return existsSync(main) ? { main, version: pkg.version, source } : null;
}

/** The folders where npm keeps global packages, next to the folders on PATH. */
export function globalModules(context: CliContext): string[] {
  return pathFolders(context).map((folder) =>
    context.platform === "win32"
      ? path.join(folder, "node_modules")
      : path.join(folder, "..", "lib", "node_modules"),
  );
}

/** Whether a version is at least another one. A prerelease comes before its release. */
export function isAtLeast(version: string, wanted: string): boolean {
  const [core = "", prerelease] = version.split("+")[0]?.split(/-(.*)/) ?? [];
  const have = core.split(".").map(Number);
  const need = wanted.split(".").map(Number);
  for (const [index, part] of need.entries()) {
    const own = have[index] ?? 0;
    if (own !== part) {
      return own > part;
    }
  }
  return !prerelease;
}

/** Finds vk: the copy the repo pins, or else the global one. */
export function findVk(root: string, context: CliContext): VkInstall {
  const pinned = readInstall(path.join(root, "node_modules"), "repo");
  // npm also puts a vk inside a global Barbarik, because it is a peer.
  const others = [...globalModules(context), context.ownModules]
    .map((modules) => readInstall(modules, "global"))
    .filter((found) => found !== null);
  const install =
    pinned ?? others.find(({ version }) => isAtLeast(version, MIN_VK)) ?? others.at(0);
  if (!install) {
    throw new CliError(
      `Barbarik needs vk ${MIN_VK} or newer. Install it with: npm install --global ${VK_PACKAGE}`,
    );
  }
  if (!isAtLeast(install.version, MIN_VK)) {
    const [where, flag] =
      install.source === "repo"
        ? ["This repo pins", "--save-dev"]
        : ["This machine has", "--global"];
    throw new CliError(
      `${where} vk ${install.version}, but Barbarik needs ${MIN_VK} or newer. Update it with: npm install ${flag} ${VK_PACKAGE}@latest`,
    );
  }
  return install;
}
