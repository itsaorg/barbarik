// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readdirSync, readFileSync } from "node:fs";
import type { PackagedSkill } from "../types/index.js";
import { HEADER, headerFor } from "../subagents/render.js";

/** Reads the skills in a folder of this package. */
function readSkills(folder: string, header: string): PackagedSkill[] {
  const place = new URL(`../../${folder}/`, import.meta.url);
  return readdirSync(place).map((name) => {
    const text = readFileSync(new URL(`${name}/SKILL.md`, place), "utf8").replaceAll("\r\n", "\n");
    // The header has to go inside the block at the top, because that must start in line 1.
    return { name, content: text.replace(/^---\n/, `---\n${header}\n`) };
  });
}

/** The skills for a repo. */
export const packagedSkills = (): PackagedSkill[] => readSkills("skills", HEADER);

/** The skills for a device. Their names start with `brk-`, so they never hide one of a repo. */
export const deviceSkills = (): PackagedSkill[] =>
  readSkills("device-skills", headerFor("brk host skills"));
