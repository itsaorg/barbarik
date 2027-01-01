// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import type { CliContext, Confirm, SetupStep } from "../types/index.js";
import { callVk } from "../vk/call.js";
import { runVk } from "../vk/run.js";

/** A dry run asks each package manager, which can take a while on Windows. */
const LOOK = { timeoutMs: 300_000, allowPartial: true };

const plan = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      status: z.string(),
      parts: z.array(z.object({ status: z.string(), detail: z.string() })),
    }),
  ),
});

/** The tools that are not there yet. */
function findMissing(root: string, ids: string[], context: CliContext) {
  const args = ["machine", "install", ...ids, "--dry-run"];
  return callVk(root, args, plan, context, LOOK).data.results.filter(
    ({ status }) => !["present", "skipped"].includes(status),
  );
}

/** Installs what is missing, after one yes. One tool that fails does not stop the others. */
export async function installTools(
  root: string,
  ids: string[],
  context: CliContext,
  confirm: Confirm,
): Promise<Omit<SetupStep, "id">> {
  const missing = findMissing(root, ids, context).map(({ id }) => id);
  if (missing.length === 0) {
    return { status: "ready", detail: `${ids.join(", ")} are installed.` };
  }
  const names = missing.join(", ");
  const command = `vk machine install ${missing.join(" ")}`;
  if (!(await confirm(`Install ${names}?`))) {
    return { status: "skipped", detail: `Install ${names} later with: ${command}` };
  }
  runVk(root, ["machine", "install", ...missing, "--yes"], context);
  const left = findMissing(root, missing, context);
  if (left.length === 0) {
    return { status: "done", detail: `Installed ${names}.` };
  }
  const why = left.map(({ id, parts }) => {
    const manual = parts.find(({ status }) => status === "manual");
    return manual ? `${id} (${manual.detail})` : id;
  });
  return {
    status: "failed",
    detail: `Not installed: ${why.join(", ")}. Try again with: ${command}`,
  };
}
