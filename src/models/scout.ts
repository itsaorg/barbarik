// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync, statSync } from "node:fs";
import { CliError } from "../cli/cli-error.js";
import { openFiles, resolveOpen } from "../privacy/open-files.js";
import type { ChatMessage, CliContext } from "../types/index.js";
import { chat } from "./ollama.js";
import { describeTool } from "./tool.js";

const MAX_TURNS = 12;
const MAX_LINES = 150;
const MAX_HITS = 40;
const MAX_FILE_BYTES = 1024 * 1024;

const TOOLS = [
  describeTool("list_files", "List the files whose path contains a text.", "text"),
  describeTool("search_text", "Search all files for a text. Gives path:line for each hit.", "text"),
  describeTool("read_file", "Read one file. Add :120 to the path to start at line 120.", "path"),
];

const SYSTEM = `You are chari, a scout. You find things in a code repo with your tools and never change anything.
Search first, then read only what you need. Stop as soon as the question is answered.
Answer in a few sentences and name each place as path:line. Say so when you did not find it.`;

/** Cuts a long list and says how much is missing. */
function cut(lines: string[], limit: number): string {
  const rest = lines.length - limit;
  return [...lines.slice(0, limit), ...(rest > 0 ? [`(${String(rest)} more)`] : [])].join("\n");
}

/** The three things a local scout can do. All of them only see files that are open to it. */
function runTool(root: string, open: Set<string>, name: string, input: string): string {
  const read = (file: string) => {
    const real = resolveOpen(root, file, open);
    const text = statSync(real).size > MAX_FILE_BYTES ? "" : readFileSync(real, "utf8");
    // A zero byte shows that a file is not text.
    return text.includes("\0") ? [] : text.split("\n");
  };
  const wanted = input.toLowerCase();
  if (name === "list_files") {
    const files = [...open].filter((file) => file.toLowerCase().includes(wanted));
    return cut(files, MAX_LINES) || "No file matches.";
  }
  if (name === "search_text") {
    if (wanted.length < 2) {
      return "Search for at least two letters.";
    }
    const hits: string[] = [];
    for (const file of open) {
      let lines: string[] = [];
      try {
        lines = read(file);
      } catch {
        // Deleted since the last commit, or a link to a closed file.
      }
      lines.forEach((line, index) => {
        if (line.toLowerCase().includes(wanted)) {
          hits.push(`${file}:${String(index + 1)}: ${line.trim().slice(0, 200)}`);
        }
      });
    }
    return cut(hits, MAX_HITS) || "Nothing found.";
  }
  if (name === "read_file") {
    const [, file = input, start = "1"] = /^(.*?):(\d+)$/.exec(input) ?? [];
    const lines = read(file).slice(Math.max(Number(start) - 1, 0));
    return cut(lines, MAX_LINES);
  }
  return `There is no tool ${name}.`;
}

/** Lets a local model answer a question about a repo with read-only tools. */
export async function scoutRepo(
  root: string,
  model: string,
  question: string,
  context: CliContext,
): Promise<{ answer: string; opened: string[] }> {
  const open = openFiles(root, context);
  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM },
    { role: "user", content: question },
  ];
  const opened = new Set<string>();
  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    const { message, calls } = await chat(model, messages, TOOLS, 2000, context);
    if (calls.length === 0) {
      return { answer: message.content.trim(), opened: [...opened] };
    }
    messages.push(message);
    for (const { name, arguments: input } of calls) {
      const [first] = Object.values(input);
      const text = typeof first === "string" ? first : "";
      let content: string;
      try {
        content = runTool(root, open, name, text);
        if (name === "read_file") {
          opened.add(text);
        }
      } catch (error) {
        content = error instanceof Error ? error.message : String(error);
      }
      context.stderr(`${name} ${text}\n`);
      messages.push({ role: "tool", tool_name: name, content });
    }
  }
  throw new CliError(`${model} found no answer in ${String(MAX_TURNS)} steps.`);
}
