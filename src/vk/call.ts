// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import process from "node:process";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { CliContext, ExecResult } from "../types/index.js";
import { findVk } from "./find.js";

const replySchema = z.looseObject({
  ok: z.boolean(),
  warnings: z.array(z.string()).default([]),
  error: z.object({ message: z.string() }).optional(),
});

interface VkAnswer<T> {
  data: T;
  warnings: string[];
  ok: boolean;
}

/** Reads the JSON object vk prints as its last line. */
function parseReply(stdout: string): z.infer<typeof replySchema> | null {
  try {
    const reply = replySchema.safeParse(JSON.parse(stdout.trim().split("\n").at(-1) ?? ""));
    return reply.success ? reply.data : null;
  } catch {
    return null;
  }
}

/** Checks what a vk command gave back. Its message and its exit code are kept, so 2 stays 2. */
function readAnswer<T>(
  args: string[],
  { code, stdout, stderr }: ExecResult,
  shape: z.ZodType<T>,
  allowPartial: boolean,
): VkAnswer<T> {
  const name = `vk ${args.join(" ")}`;
  const reply = parseReply(stdout);
  const partial = allowPartial && reply !== null && !reply.error;
  if (!reply || (!partial && (code !== 0 || !reply.ok))) {
    const why = reply?.error?.message ?? (stderr.trim() || "vk gave no reason.");
    throw new CliError(
      `${name} failed: ${why}`,
      code === ExitCode.blocked ? ExitCode.blocked : ExitCode.error,
    );
  }
  const data = shape.safeParse(reply);
  if (!data.success) {
    const field = data.error.issues[0]?.path.map(String).join(".") ?? "";
    throw new CliError(`${name} gave an answer Barbarik does not understand, at "${field}".`);
  }
  return { data: data.data, warnings: reply.warnings, ok: reply.ok };
}

/**
 * Runs one vk command in a repo and returns its JSON. Every short call to vk goes through here.
 * With `allowPartial`, a command that did some of its work returns what it did, and `ok` is false.
 */
export function callVk<T>(
  root: string,
  args: string[],
  shape: z.ZodType<T>,
  context: CliContext,
  {
    timeoutMs,
    allowPartial = false,
    env,
  }: { timeoutMs?: number; allowPartial?: boolean; env?: Record<string, string> } = {},
): VkAnswer<T> {
  const answer = context.exec(
    process.execPath,
    [findVk(root, context).main, ...args, "--json"],
    root,
    { ...(timeoutMs === undefined ? {} : { timeoutMs }), ...(env ? { env } : {}) },
  );
  return readAnswer(args, answer, shape, allowPartial);
}

/** Like `callVk`, for a command that may take minutes. A claim can be renewed meanwhile. */
export async function launchVk<T>(
  root: string,
  args: string[],
  shape: z.ZodType<T>,
  context: CliContext,
  {
    allowPartial = false,
    ...options
  }: {
    timeoutMs?: number;
    signal?: AbortSignal;
    allowPartial?: boolean;
    onOutput?: (text: string, from: "stdout" | "stderr") => void;
  } = {},
): Promise<VkAnswer<T>> {
  const command = [findVk(root, context).main, ...args, "--json"];
  const answer = await context.launch(process.execPath, command, root, options);
  if (answer.stopped === "time") {
    const minutes = String(Math.round((options.timeoutMs ?? 0) / 60_000));
    throw new CliError(`vk ${args.join(" ")} took longer than ${minutes} minutes.`);
  }
  return readAnswer(args, answer, shape, allowPartial);
}
