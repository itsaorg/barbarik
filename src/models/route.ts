// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { readChange } from "../git/change.js";
import { isClosed, openFiles } from "../privacy/open-files.js";
import { whySensitive } from "../privacy/sensitive.js";
import type { BrkConfig, CliContext, ModelName, Route, SubagentName } from "../types/index.js";
import { isOnPath } from "../util/on-path.js";
import { callVk } from "../vk/call.js";
import { candidates, chooseLocal } from "./choose.js";
import { readHardware } from "./hardware.js";
import { readMemory } from "./memory.js";
import { listInstalled } from "./ollama.js";

const installSchema = z.object({ results: z.array(z.object({ status: z.string() })) });

/** Asks vk whether the `grok` on PATH is the one from xAI, because others use the name too. */
function isRealGrok(root: string, context: CliContext): boolean {
  const args = ["machine", "install", "grok-build", "--dry-run"];
  return callVk(root, args, installSchema, context).data.results[0]?.status === "present";
}

/** Says why a local model may not do a task, or null when it may. */
function whyNotAllowed(
  root: string,
  subagent: SubagentName,
  files: string[],
  base: string | undefined,
  context: CliContext,
): string | null {
  if (files.length > 0) {
    const open = openFiles(root, context);
    const closed = files.find((file) => !open.has(file));
    if (closed !== undefined) {
      return `${closed} is not open to local models`;
    }
  }
  if (subagent !== "parikshak") {
    return null;
  }
  const change = readChange(root, base, context);
  // The diff would show a local reviewer what is in these files.
  const hidden = change.files.find(isClosed);
  if (hidden !== undefined) {
    return `the change has lines of ${hidden}, which is not open to local models`;
  }
  const why = whySensitive(change);
  return why && `${why}, so a cloud model reviews it`;
}

/** Finds the local model for a subagent, or says why there is none. */
async function pickLocal(
  root: string,
  subagent: SubagentName,
  context: CliContext,
): Promise<{ name: string } | { reason: string }> {
  if (subagent === "sutradhar") {
    return { reason: "sutradhar needs a stronger model" };
  }
  const hardware = readHardware(root, context);
  const [best] = candidates(subagent, hardware);
  if (!best) {
    return { reason: `no local model for ${subagent} fits this machine` };
  }
  try {
    const installed = await listInstalled(context);
    const name = chooseLocal(subagent, hardware, installed, readMemory(context.home));
    return name
      ? { name }
      : { reason: `none is ready, get one with: brk models:pull ${best.name}` };
  } catch (error) {
    return { reason: error instanceof Error ? error.message : String(error) };
  }
}

/** Says why a cloud model cannot be used here, or null when it can. */
function whyNoCloud(
  root: string,
  model: Exclude<ModelName, "local">,
  context: CliContext,
): string | null {
  switch (model) {
    case "grok-bot":
      return "only a person can start it, in the Grok Bot app";
    case "grok-build":
      return isOnPath("grok", context) && isRealGrok(root, context)
        ? null
        : "Grok Build CLI is not installed";
    default:
      return isOnPath("claude", context) ? null : "Claude Code is not installed";
  }
}

/** Takes the first model on a subagent's list that this machine has and the task allows. */
export async function routeTask(
  root: string,
  config: BrkConfig,
  { subagent, files, base }: { subagent: SubagentName; files: string[]; base?: string | undefined },
  context: CliContext,
): Promise<Route> {
  const skipped: Route["skipped"] = [];
  for (const model of config.subagents[subagent].models) {
    let reason: string | null;
    if (model === "local") {
      reason = whyNotAllowed(root, subagent, files, base, context);
      if (reason === null) {
        const local = await pickLocal(root, subagent, context);
        if ("name" in local) {
          return { subagent, model, local: local.name, skipped };
        }
        ({ reason } = local);
      }
    } else {
      reason = whyNoCloud(root, model, context);
      if (reason === null) {
        return { subagent, model, local: null, skipped };
      }
    }
    skipped.push({ model, reason });
  }
  return { subagent, model: null, local: null, skipped };
}
