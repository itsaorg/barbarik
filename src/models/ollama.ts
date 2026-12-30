// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type { ChatMessage, CliContext, InstalledModel } from "../types/index.js";

const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];
const MINUTE = 60_000;

/** The address of Ollama. Another machine is refused, because its models are not local. */
function address({ env }: CliContext): string {
  // Ollama also takes a port alone, such as ":11500".
  const text = (env.OLLAMA_HOST?.trim() ?? "").replace(/^:/, "127.0.0.1:");
  const url = URL.parse(/^https?:\/\//.test(text) ? text : `http://${text || "127.0.0.1"}`);
  if (url && url.hostname === "0.0.0.0") {
    url.hostname = "127.0.0.1";
  }
  if (!url || !LOOPBACK.includes(url.hostname)) {
    throw new CliError(
      `OLLAMA_HOST is "${text}". Barbarik only uses an Ollama on this machine, so that your files stay here.`,
    );
  }
  return `${url.protocol}//${url.hostname}:${url.port || "11434"}`;
}

/** Sends one request to Ollama and explains the common failures. */
async function ask(
  context: CliContext,
  method: string,
  path: string,
  body: object | undefined,
  timeoutMs: number,
): Promise<Response> {
  const base = address(context);
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new CliError(`Ollama took longer than ${String(timeoutMs / 1000)} seconds.`);
    }
    throw new CliError(
      `Ollama does not answer at ${base}. Start it, or install it with: vk machine install local-llm`,
    );
  }
  if (!response.ok) {
    throw new CliError(`Ollama refused ${path}: ${(await response.text()).slice(0, 300)}`);
  }
  return response;
}

const tagsSchema = z.object({
  models: z.array(z.object({ name: z.string(), size: z.number(), digest: z.string() })),
});

/** The models that Ollama has. */
export async function listInstalled(context: CliContext): Promise<InstalledModel[]> {
  const response = await ask(context, "GET", "/api/tags", undefined, 5_000);
  const { models } = tagsSchema.parse(await response.json());
  return models.map(({ name, size, digest }) => ({ name, bytes: size, digest }));
}

const progressSchema = z.object({
  status: z.string().optional(),
  error: z.string().optional(),
  total: z.number().optional(),
  completed: z.number().optional(),
});

/** Downloads a model and shows the progress on stderr, one line for every ten percent. */
export async function pullModel(name: string, context: CliContext): Promise<void> {
  const response = await ask(context, "POST", "/api/pull", { model: name }, 6 * 60 * MINUTE);
  let rest = "";
  let shown = 0;
  let last = "";
  const read = (line: string): void => {
    if (!line.trim()) {
      return;
    }
    const { status, error, total, completed } = progressSchema.parse(JSON.parse(line));
    if (error) {
      throw new CliError(`Ollama could not download ${name}: ${error}`);
    }
    last = status ?? last;
    // Small parts such as the licence would only add noise.
    const percent = total && total > 1e8 ? Math.floor(((completed ?? 0) / total) * 10) * 10 : 0;
    if (percent > shown) {
      shown = percent;
      context.stderr(`${name}: ${String(percent)}%\n`);
    }
  };
  const decoder = new TextDecoder();
  for await (const chunk of response.body ?? []) {
    const lines = (rest + decoder.decode(chunk as Uint8Array, { stream: true })).split("\n");
    rest = lines.pop() ?? "";
    lines.forEach(read);
  }
  read(rest);
  if (last !== "success") {
    throw new CliError(`The download of ${name} stopped early. Run the command again to go on.`);
  }
}

/** Deletes a model. */
export async function deleteModel(name: string, context: CliContext): Promise<void> {
  await ask(context, "DELETE", "/api/delete", { model: name }, MINUTE);
}

const chatSchema = z.object({
  message: z.looseObject({
    role: z.string().default("assistant"),
    content: z.string().default(""),
    tool_calls: z
      .array(
        z.looseObject({
          function: z.looseObject({
            name: z.string(),
            arguments: z.record(z.string(), z.unknown()).default({}),
          }),
        }),
      )
      .nullish(),
  }),
  eval_count: z.number().default(0),
  eval_duration: z.number().default(0),
});

/** Sends a conversation to a model, and returns its message, its tool calls and its speed. */
export async function chat(
  model: string,
  messages: ChatMessage[],
  tools: object[],
  maxTokens: number,
  context: CliContext,
): Promise<{
  message: ChatMessage;
  calls: { name: string; arguments: Record<string, unknown> }[];
  tokens: number;
  seconds: number;
}> {
  const body = {
    model,
    messages,
    tools,
    stream: false,
    think: false,
    options: { temperature: 0, seed: 1, num_predict: maxTokens, num_ctx: 8192 },
  };
  // The first question also loads the model, which takes a while from a slow disk.
  const response = await ask(context, "POST", "/api/chat", body, 5 * MINUTE);
  const answer = chatSchema.parse(await response.json());
  return {
    message: answer.message,
    calls: (answer.message.tool_calls ?? []).map((call) => call.function),
    tokens: answer.eval_count,
    seconds: answer.eval_duration / 1e9,
  };
}
