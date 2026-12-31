// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { realpathSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { loadConfig } from "../config/load.js";
import type { CliContext, CommandResult } from "../types/index.js";
import { ownRoot, ownVersion } from "../util/own-package.js";
import { findRepoRoot } from "../util/repo-root.js";
import { callVk } from "../vk/call.js";
import { findVk } from "../vk/find.js";

const infoSchema = z.object({
  mode: z.string(),
  owner: z.string().nullable(),
  repo: z.string().nullable(),
});

/** `brk info`: the repo, the config and the vk that Barbarik uses here. */
export function info(context: CliContext): CommandResult {
  const root = findRepoRoot(context.cwd);
  const { config, file } = loadConfig(root);
  const vk = findVk(root, context);
  const { data, warnings } = callVk(root, ["info"], infoSchema, context);
  const version = ownVersion();
  const { mode, owner, repo } = data;
  const inRepo = ownRoot.startsWith(path.join(realpathSync(root), "node_modules") + path.sep);
  const brk = { root: ownRoot, source: inRepo ? "repo" : "global" };
  return {
    data: { version, brk, root, config: { file, value: config }, vk, mode, owner, repo },
    text: [
      `Barbarik  ${version} (${inRepo ? "pinned by this repo" : `global, in ${ownRoot}`})`,
      `Repo      ${root}`,
      `GitHub    ${owner && repo ? `${owner}/${repo} (${mode})` : mode}`,
      `Config    ${file ?? "defaults, because there is no .barbarik/brk.json"}`,
      `vk        ${vk.version} (${vk.source === "repo" ? "pinned by this repo" : "global"})`,
      ...Object.entries(config.subagents).map(
        ([name, { models }]) => `${name.padEnd(9)} ${models.join(", then ")}`,
      ),
    ],
    warnings,
  };
}
