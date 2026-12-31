// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import type { BrkConfig, InitChange, InitPlan, SubagentName } from "../types/index.js";
import { readPacks } from "../packs/state.js";
import { deviceSkills, packagedSkills } from "../skills/packaged.js";
import { HEADER, MARKER, renderSubagent } from "./render.js";
import { IMPORT, RULES, withSection } from "./sections.js";

export const FOLDERS = { claude: ".claude/agents", antigravity: ".agents/agents" } as const;
export const SKILLS = ".agents/skills";
export const LINKS = ".claude/skills";
const IGNORE = `${LINKS}/.gitignore`;

/** Reads a text file with the line endings that Barbarik writes, or null when there is none. */
export function readText(file: string): string | null {
  return existsSync(file) ? readFileSync(file, "utf8").replaceAll("\r\n", "\n") : null;
}

/** Whether Barbarik made a file: the marker is in one of its first lines. */
export function isOurs(text: string): boolean {
  return text.split("\n", 3).join("\n").includes(MARKER);
}

/** The real place of a path, or null when it does not exist or a link in it is broken. */
function realPlace(file: string): string | null {
  return existsSync(file) ? realpathSync.native(file) : null;
}

/** Whether `brk init` linked skills in this repo before. */
export function hasLinks(root: string): boolean {
  return isOurs(readText(path.join(root, IGNORE)) ?? "");
}

/** Plans one file: write it, leave it, or keep the version of the repo. */
function planFile(root: string, file: string, content: string, plan: InitPlan): void {
  const current = readText(path.join(root, file));
  if (current !== null && !isOurs(current)) {
    plan.kept.push(`${file} is the repo's own, so it stays as it is.`);
  } else if (current !== content) {
    plan.changes.push({ kind: "write", path: file, content });
  }
}

/** Whether a repo links the whole folder. Then every skill is already in both places. */
export function sharesSkills(root: string): boolean {
  const place = realPlace(path.join(root, LINKS));
  return place !== null && place === realPlace(path.join(root, SKILLS));
}

/** Plans the links that let Claude Code find the skills in `.agents/skills`. */
function planLinks(root: string, packaged: string[], plan: InitPlan): void {
  const skills = path.join(root, SKILLS);
  const links = path.join(root, LINKS);
  if (sharesSkills(root)) {
    return;
  }
  const found = existsSync(skills)
    ? readdirSync(skills).filter((name) => existsSync(path.join(skills, name, "SKILL.md")))
    : [];
  const names = [...new Set([...found, ...packaged])].sort();
  const ignore = readText(path.join(root, IGNORE));
  const before: string[] =
    ignore !== null && isOurs(ignore) ? (ignore.match(/(?<=^\/).+$/gm) ?? []) : [];
  const linked: string[] = [];
  for (const name of names) {
    const link = `${LINKS}/${name}`;
    const file = path.join(root, link);
    const stats = lstatSync(file, { throwIfNoEntry: false });
    if (stats && !stats.isSymbolicLink()) {
      plan.kept.push(`${link} is the repo's own, so it is not linked to ${SKILLS}/${name}.`);
      continue;
    }
    linked.push(name);
    const real = realPlace(file);
    if (real === null || real !== realPlace(path.join(skills, name))) {
      plan.changes.push({ kind: "link", path: link, target: `${SKILLS}/${name}` });
    }
  }
  for (const name of existsSync(links) ? readdirSync(links) : []) {
    const file = path.join(links, name);
    if (names.includes(name) || !lstatSync(file).isSymbolicLink() || existsSync(file)) {
      continue;
    }
    if (before.includes(name)) {
      plan.changes.push({ kind: "unlink", path: `${LINKS}/${name}` });
    } else {
      plan.problems.push(`${LINKS}/${name} is a broken link that Barbarik did not make.`);
    }
  }
  // This file is committed, so it must not tell the names of private skills.
  const hidden = readPacks(root).flatMap((pack) => pack.skills);
  const named = linked.filter((name) => !hidden.includes(name));
  if (named.length > 0 || before.length > 0) {
    const lines = [HEADER, "# Git on Windows would store the linked skills twice."];
    const content = [...lines, ...named.map((name) => `/${name}`), ""].join("\n");
    planFile(root, IGNORE, content, plan);
  }
}

/** Plans the part of a shared file that belongs to Barbarik. The rest is the repo's own. */
function planSection(root: string, file: string, part: string, plan: InitPlan): void {
  const full = path.join(root, file);
  const raw = existsSync(full) ? readFileSync(full, "utf8") : "";
  const text = raw.replaceAll("\r\n", "\n");
  const content = withSection(text, part);
  if (content === null) {
    plan.problems.push(`${file} has only one of the two comments around the part of Barbarik.`);
  } else if (content !== text) {
    const lines = raw.includes("\r\n") ? content.replaceAll("\n", "\r\n") : content;
    plan.changes.push({ kind: "write", path: file, content: lines });
  }
}

/** Plans the rules in `AGENTS.md`, and the line in `CLAUDE.md` that points there. */
function planRules(root: string, plan: InitPlan): void {
  planSection(root, "AGENTS.md", RULES, plan);
  const claude = path.join(root, "CLAUDE.md");
  const place = realPlace(claude);
  // A repo may link the two files, or already point from one to the other.
  const same = place !== null && place === realPlace(path.join(root, "AGENTS.md"));
  const text = readText(claude) ?? "";
  if (!same && (text.includes(MARKER) || !new RegExp(`^\\s*${IMPORT}\\s*$`, "m").test(text))) {
    planSection(root, "CLAUDE.md", IMPORT, plan);
  }
}

/** Compares a repo with what Barbarik wants in it. It changes nothing. */
export function planInit(root: string, config: BrkConfig): InitPlan {
  const plan: InitPlan = { changes: [], kept: [], problems: [] };
  for (const [name, { models }] of Object.entries(config.subagents)) {
    for (const tool of ["claude", "antigravity"] as const) {
      const content = renderSubagent(tool, name as SubagentName, models);
      planFile(root, `${FOLDERS[tool]}/${name}.md`, content, plan);
    }
  }
  const skills = packagedSkills();
  for (const { name, content } of skills) {
    planFile(root, `${SKILLS}/${name}/SKILL.md`, content, plan);
  }
  for (const { name } of deviceSkills()) {
    if (existsSync(path.join(root, SKILLS, name)) || existsSync(path.join(root, LINKS, name))) {
      plan.kept.push(`The skill ${name} of this repo has the name of a skill for the device.`);
    }
  }
  planRules(root, plan);
  planLinks(
    root,
    skills.map(({ name }) => name),
    plan,
  );
  return plan;
}

/** Says what a change does, in one line. */
export function describeChange(change: InitChange): string {
  switch (change.kind) {
    case "write":
      return `Write ${change.path}`;
    case "link":
      return `Link ${change.path} to ${change.target}`;
    case "unlink":
      return `Remove the link ${change.path}, because its skill is gone`;
  }
}
