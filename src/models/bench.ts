// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { BenchResult, CliContext, InstalledModel } from "../types/index.js";
import { askModel } from "./ollama.js";

/** Describes one tool with one text argument, in the way that Ollama expects. */
const tool = (name: string, description: string, argument: string) => ({
  type: "function",
  function: {
    name,
    description,
    parameters: {
      type: "object",
      properties: { [argument]: { type: "string" } },
      required: [argument],
    },
  },
});

const TOOLS = [
  tool("read_file", "Read one file. Use it when the path is known.", "path"),
  tool("search_text", "Search all files for a text. Use it when the path is not known.", "text"),
];

/** Small versions of what chari does. A null tool means that the right answer needs none. */
const TASKS: { question: string; tool: string | null; argument: string }[] = [
  {
    question: "Where is the function parseConfig defined? Use a tool to find out.",
    tool: "search_text",
    argument: "parseConfig",
  },
  {
    question: "What does the file src/index.ts export? Use a tool to find out.",
    tool: "read_file",
    argument: "src/index.ts",
  },
  {
    question: "Which files mention OLLAMA_HOST? Use a tool to find out.",
    tool: "search_text",
    argument: "OLLAMA_HOST",
  },
  { question: "Say hello in three words. You need no tool for this.", tool: null, argument: "" },
];

/** Measures how fast a model writes, and how often it calls the right tool. */
export async function benchModel(
  { name, digest }: InstalledModel,
  context: CliContext,
): Promise<BenchResult> {
  let passed = 0;
  let tokens = 0;
  let seconds = 0;
  for (const task of TASKS) {
    const answer = await askModel(name, task.question, TOOLS, context);
    tokens += answer.tokens;
    seconds += answer.seconds;
    const [first] = answer.calls;
    const right =
      task.tool === null
        ? !first
        : first?.name === task.tool && JSON.stringify(first.arguments).includes(task.argument);
    passed += right ? 1 : 0;
  }
  const tokensPerSecond = seconds > 0 ? Math.round((tokens / seconds) * 10) / 10 : 0;
  return { digest, tokensPerSecond, passed, tasks: TASKS.length };
}
