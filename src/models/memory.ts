// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { z } from "zod";
import { BRK_FOLDER } from "../config/files.js";
import type { ModelMemory } from "../types/index.js";
import { readJson } from "../util/read-json.js";
import { writeJson } from "../util/write-json.js";

const shape = z.object({
  pulled: z.array(z.string()).default([]),
  bench: z
    .record(
      z.string(),
      z.object({
        digest: z.string(),
        tokensPerSecond: z.number(),
        passed: z.number(),
        tasks: z.number(),
      }),
    )
    .default({}),
});

const fileIn = (home: string) => path.join(home, BRK_FOLDER, "models.json");

/** Reads what Barbarik remembers about the models of this machine. */
export function readMemory(home: string): ModelMemory {
  return shape.parse(readJson(fileIn(home)) ?? {});
}

/** Changes that memory. It is read again first, so a long download overwrites nothing. */
export function updateMemory(home: string, change: (memory: ModelMemory) => void): void {
  const memory = readMemory(home);
  change(memory);
  writeJson(fileIn(home), memory);
}
