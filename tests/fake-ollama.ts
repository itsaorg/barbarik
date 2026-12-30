// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll } from "vitest";
import type { InstalledModel } from "../src/types/index.js";

type Call = { name: string; arguments: object };
type Message = { role: string; content: string };

const closing: (() => void)[] = [];
afterAll(() => {
  for (const close of closing.splice(0)) {
    close();
  }
});

/** What a good model answers to the questions of the benchmark. */
export function goodAnswer(question: string): Call[] {
  if (question.includes("src/index.ts")) {
    return [{ name: "read_file", arguments: { path: "src/index.ts" } }];
  }
  const [text] = /parseConfig|OLLAMA_HOST/.exec(question) ?? [];
  return text ? [{ name: "search_text", arguments: { text } }] : [];
}

/** A small server that answers like Ollama. It downloads nothing, and stops after the tests. */
export async function fakeOllama(
  models: InstalledModel[],
  {
    answer = goodAnswer,
    speed = () => 10,
    converse,
    pull = ['{"status":"pulling"}', '{"status":"success"}'],
  }: {
    answer?: (question: string, model: string) => Call[];
    speed?: (model: string) => number;
    /** Answers a whole conversation instead of one question. */
    converse?: (messages: Message[]) => { calls?: Call[]; content?: string };
    pull?: string[];
  } = {},
): Promise<{ host: string; asked: string[] }> {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    let text = "";
    request.on("data", (chunk: Buffer) => {
      text += chunk.toString();
    });
    request.on("end", () => {
      const body = JSON.parse(text || "{}") as {
        model: string;
        messages?: Message[];
        think?: boolean;
        options?: { num_predict: number };
      };
      asked.push(`${request.method ?? ""} ${request.url ?? ""} ${body.model}`.trim());
      if (request.url === "/api/tags") {
        response.end(
          JSON.stringify({
            models: models.map(({ name, bytes, digest }) => ({ name, size: bytes, digest })),
          }),
        );
      } else if (request.url === "/api/pull") {
        // Cuts the lines in two, because a network does not keep them whole.
        const stream = pull.join("\n");
        response.write(stream.slice(0, 9));
        setTimeout(() => response.end(stream.slice(9)), 20);
      } else if (request.url === "/api/chat") {
        const messages = body.messages ?? [];
        // The real qwen3 needs up to about 300 tokens to think. Without them it never gets to a tool.
        const stopped = body.think === false || (body.options?.num_predict ?? 0) < 1000;
        const { calls = [], content = "" } = stopped
          ? { content: "Okay, let me see. The user is asking" }
          : converse
            ? converse(messages)
            : { calls: answer(messages[0]?.content ?? "", body.model) };
        response.end(
          JSON.stringify({
            message: {
              content,
              ...(calls.length > 0
                ? { tool_calls: calls.map((call) => ({ function: call })) }
                : {}),
            },
            eval_count: 10 * speed(body.model),
            eval_duration: 10e9,
          }),
        );
      } else {
        models.splice(
          models.findIndex(({ name }) => name === body.model),
          1,
        );
        response.end();
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  closing.push(() => {
    server.closeAllConnections();
    server.close();
  });
  return { host: `127.0.0.1:${String((server.address() as AddressInfo).port)}`, asked };
}
