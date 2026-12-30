// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import type { CliContext, Hardware } from "../types/index.js";
import { callVk } from "../vk/call.js";

const shape = z.object({
  hardware: z.object({
    ramBytes: z.number(),
    modelTier: z.number(),
    modelStores: z.array(z.object({ id: z.string(), freeBytes: z.number().nullable() })),
  }),
});

/** Asks vk what this machine has. */
export function readHardware(root: string, context: CliContext): Hardware {
  const { hardware } = callVk(root, ["machine", "profile"], shape, context).data;
  return {
    tier: hardware.modelTier,
    ramBytes: hardware.ramBytes,
    freeBytes: hardware.modelStores.find(({ id }) => id === "ollama")?.freeBytes ?? null,
  };
}
