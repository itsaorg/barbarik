// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { brkConfigSchema } from "../config/schema.js";
import { NO_QUESTIONS } from "../git/github.js";
import { readGit } from "../git/run.js";
import { deviceSkills, packagedSkills } from "../skills/packaged.js";
import { SUBAGENTS } from "../subagents/catalog.js";
import { FOLDERS, SKILLS } from "../subagents/plan.js";
import { MARKER, renderAgentFile } from "../subagents/render.js";
import type { CliContext, Pack } from "../types/index.js";
import { readJson } from "../util/read-json.js";

const HEADER = `# ${MARKER} with \`brk pro\`. Change it in its pack, not here.`;
const NAME = /^[a-z0-9][a-z0-9-]*$/;

const packSchema = z.strictObject({
  $schema: z.string().optional(),
  name: z.string().min(1),
  subagents: z
    .record(
      z.string().regex(NAME, "Use small letters, digits and dashes."),
      z.strictObject({
        description: z.string().min(1),
        access: z.enum(["read", "write"]).default("read"),
        models: brkConfigSchema.shape.subagents.unwrap().shape.shilpi.unwrap().shape.models,
      }),
    )
    .default({}),
});

/** Lists the files below a folder. */
const filesIn = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)));

/** Turns the folder of a pack into the files that go into a repo. */
function readFolder(folder: string, repo: string, commit: string): Pack {
  const value = readJson(path.join(folder, "pack.json"));
  const manifest = packSchema.safeParse(value);
  if (!manifest.success) {
    const [issue] = manifest.error.issues;
    throw new CliError(
      value === undefined
        ? `${repo} has no pack.json, so it is not a pack.`
        : `pack.json of ${repo} is wrong at "${issue?.path.map(String).join(".") ?? ""}": ${issue?.message ?? ""}`,
    );
  }
  const files: Pack["files"] = new Map();
  const skillsOfBarbarik = [...packagedSkills(), ...deviceSkills()].map(({ name }) => name);
  const taken = [...Object.keys(SUBAGENTS), ...skillsOfBarbarik];
  const check = (name: string) => {
    if (!NAME.test(name) || taken.includes(name)) {
      throw new CliError(`${repo} cannot use the name ${name}. It is wrong or Barbarik has it.`);
    }
  };

  const source = path.join(folder, "skills");
  const skills = (existsSync(source) ? readdirSync(source) : []).filter((name) =>
    existsSync(path.join(source, name, "SKILL.md")),
  );
  for (const name of skills) {
    check(name);
    for (const file of filesIn(path.join(source, name))) {
      const target = `${SKILLS}/${name}/${file.replaceAll("\\", "/")}`;
      files.set(target, readFileSync(path.join(source, name, file)));
    }
  }
  for (const [name, { access, ...rest }] of Object.entries(manifest.data.subagents)) {
    check(name);
    const file = path.join(folder, "subagents", `${name}.md`);
    if (!existsSync(file)) {
      throw new CliError(`${repo} has no subagents/${name}.md.`);
    }
    // The same tools as the scout or the artisan, so a pack cannot ask for anything else.
    const { claudeTools, antigravityTools } = SUBAGENTS[access === "read" ? "chari" : "shilpi"];
    const agent = {
      ...rest,
      name,
      claudeTools,
      antigravityTools,
      text: readFileSync(file, "utf8"),
    };
    for (const tool of ["claude", "antigravity"] as const) {
      const content = renderAgentFile(tool, HEADER, agent);
      files.set(`${FOLDERS[tool]}/${name}.md`, Buffer.from(content));
    }
  }
  if (files.size === 0) {
    throw new CliError(`${repo} has no skill and no subagent.`);
  }
  return { repo, commit, skills, subagents: Object.keys(manifest.data.subagents), files };
}

/** Reads a pack from GitHub with the sign-in that Git or `gh` already has. It runs none of it. */
export function fetchPack(repo: string, context: CliContext): Pack {
  const folder = mkdtempSync(path.join(tmpdir(), "brk-pack-"));
  try {
    const { code, stderr } = context.exec(
      "git",
      [
        // Asks `gh` too when Git has no sign-in of its own. Barbarik never sees the token.
        ...["-c", "credential.https://github.com.helper=!gh auth git-credential"],
        // A link in the pack could point anywhere on this machine, so it stays plain text.
        ...["-c", "core.symlinks=false", "-c", "core.autocrlf=false"],
        ...["clone", "--quiet", "--depth", "1", "--", `https://github.com/${repo}.git`, "pack"],
      ],
      folder,
      { timeoutMs: 300_000, env: NO_QUESTIONS },
    );
    if (code !== 0) {
      throw new CliError(
        `Could not read ${repo}. It does not exist, or your GitHub sign-in may not open it. Check with: gh auth status\n${stderr.trim()}`,
      );
    }
    const pack = path.join(folder, "pack");
    return readFolder(pack, repo, readGit(pack, ["rev-parse", "HEAD"], context).trim());
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
