// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readdirSync, readFileSync } from "node:fs";
import { HEADER } from "../subagents/render.js";

const FOLDER = new URL("../../skills/", import.meta.url);

/** The skills in this package, each with the text for a repo. */
export function packagedSkills(): { name: string; content: string }[] {
  return readdirSync(FOLDER).map((name) => {
    const text = readFileSync(new URL(`${name}/SKILL.md`, FOLDER), "utf8").replaceAll("\r\n", "\n");
    // The header has to go inside the block at the top, because that must start in line 1.
    return { name, content: text.replace(/^---\n/, `---\n${HEADER}\n`) };
  });
}
