// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import type { CliContext, SetupStep } from "../types/index.js";
import { callVk } from "../vk/call.js";
import { runVk } from "../vk/run.js";

const shape = z.object({
  results: z.array(z.object({ id: z.string(), title: z.string(), status: z.string() })),
});

/** Asks each tool whether it is signed in. vk never shows what the tool answers. */
export const askSignIns = (root: string, ids: string[], context: CliContext) =>
  callVk(root, ["machine", "signin", ...ids, "--check"], shape, context, {
    timeoutMs: 300_000,
    allowPartial: true,
  }).data.results;

/**
 * Opens the sign-in of each tool that is not signed in. Some tools cannot tell, so those are
 * opened only when they are new here. Otherwise every setup would open them again.
 */
export function signIn(
  root: string,
  ids: string[],
  isNew: boolean,
  isPerson: boolean,
  context: CliContext,
): Omit<SetupStep, "id"> {
  const before = askSignIns(root, ids, context);
  const open = before.filter(
    ({ status }) => status === "signed-out" || (status === "unknown" && isNew),
  );
  if (open.length > 0 && isPerson) {
    runVk(root, ["machine", "signin", ...open.map(({ id }) => id)], context);
  }
  const after = open.length > 0 && isPerson ? askSignIns(root, ids, context) : before;
  const titles = (status: string) => after.filter((tool) => tool.status === status);
  const signedOut = titles("signed-out");
  const parts = [
    ...titles("signed-in").map(({ title }) => `${title}: signed in`),
    ...titles("unknown").map(({ title }) => `${title}: cannot tell`),
    ...titles("missing").map(({ title }) => `${title}: not installed`),
    ...signedOut.map(({ title }) => `${title}: not signed in`),
  ];
  if (signedOut.length > 0) {
    const command = `vk machine signin ${signedOut.map(({ id }) => id).join(" ")}`;
    return { status: "skipped", detail: `${parts.join(", ")}. Sign in with: ${command}` };
  }
  return { status: open.length > 0 ? "done" : "ready", detail: `${parts.join(", ")}.` };
}
