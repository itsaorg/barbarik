// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { BRK_FOLDER } from "../config/files.js";
import { AGENTS } from "../device/agents.js";
import type { AgentResult, AgentTask, CliContext, LaunchResult, RunnerId } from "../types/index.js";
import { antigravitySettings, CLAUDE_SETTINGS } from "./guard.js";
import { readPause } from "./limits.js";
import { eventWindows } from "./usage.js";

export const RUNNER_IDS: RunnerId[] = ["claude", "antigravity"];

const answerSchema = z.object({
  outcome: z.enum(["done", "blocked"]),
  title: z.string(),
  body: z.string(),
});

/** What both programs are asked to answer with. They check it themselves. */
const ANSWER = JSON.stringify({
  type: "object",
  properties: {
    outcome: { type: "string", enum: ["done", "blocked"] },
    title: { type: "string" },
    body: { type: "string" },
  },
  required: ["outcome", "title", "body"],
});

const claudeSchema = z.looseObject({
  is_error: z.boolean().default(false),
  terminal_reason: z.string().nullish(),
  credential_expires_at: z.string().nullish(),
  result: z.string().nullish(),
  structured_output: z.unknown().optional(),
});
const antigravitySchema = z.looseObject({
  status: z.string(),
  error: z.string().nullish(),
  structured_output: z.unknown().optional(),
});

/** Endings that no formatter or linter of a repo knows. They may not read the `.gitignore` here. */
type TempName = `${string}.${"txt" | "log" | "diff"}`;

/** Puts a file where Git does not see it, and returns its path seen from the folder. */
export function writeTemp(folder: string, name: TempName, text: string): string {
  const temp = path.join(folder, BRK_FOLDER, "tmp");
  mkdirSync(temp, { recursive: true });
  writeFileSync(path.join(temp, ".gitignore"), "*\n");
  writeFileSync(path.join(temp, name), text);
  return `${BRK_FOLDER}/tmp/${name}`;
}

/** The arguments of each program. Both run their own safety checks, and nobody is asked. */
function commandOf(id: RunnerId, task: AgentTask): { args: string[]; input?: string } {
  if (id === "claude") {
    return {
      args: [
        "--print",
        ...["--permission-mode", "auto", "--permission-prompts", "none"],
        // Only the settings of the repo count, so every device works the same way.
        ...["--setting-sources", "project", "--strict-mcp-config"],
        ...["--settings", CLAUDE_SETTINGS],
        // Otherwise every card leaves a folder in the home of the person.
        "--no-session-persistence",
        ...["--max-turns", String(task.turns)],
        ...(task.model === null ? [] : ["--model", task.model]),
        // Only this format carries the limits of the plan. It needs `--verbose`.
        ...["--verbose", "--output-format", "stream-json", "--json-schema", ANSWER],
      ],
      input: task.prompt,
    };
  }
  // Antigravity does not read a prompt from stdin, and Windows limits the length of a command.
  const prompt = writeTemp(task.folder, "task.txt", task.prompt);
  const schema = writeTemp(task.folder, "answer.txt", ANSWER);
  const settings = writeTemp(task.folder, "settings.txt", antigravitySettings(task.folder));
  return {
    args: [
      ...["--print", `Read ${prompt} in this folder and do what it says.`],
      ...["--mode", "auto", "--sandbox"],
      // Without the Git data of the repo, no Git command works in a worktree.
      ...["--add-dir", task.gitFolder],
      ...["--settings", path.join(task.folder, settings)],
      ...["--output-format", "json", "--json-schema", path.join(task.folder, schema)],
    ],
  };
}

/** The JSON object at the end of the output, or null. */
function lastJson(text: string): unknown {
  try {
    return JSON.parse(text.trim().split(/\r?\n/).at(-1) ?? "");
  } catch {
    return null;
  }
}

/** The lines of a stream that are JSON. */
const events = (text: string): unknown[] =>
  text.split(/\r?\n/).flatMap((line) => {
    const event = lastJson(line);
    return event === null ? [] : [event];
  });

const isStep = (event: unknown): boolean => {
  const { success, data } = z.looseObject({ type: z.string() }).safeParse(event);
  return success && data.type !== "result";
};

/** The last words of a program that gave no answer. The steps of a stream are none. */
const lastWords = ({ stdout, stderr }: LaunchResult): string => {
  const said = stdout.split(/\r?\n/).filter((line) => !isStep(lastJson(line)));
  return (stderr.trim() || said.join("\n").trim()).split(/\r?\n/).slice(-3).join(" ").slice(0, 500);
};

/** Reads what a program printed. The exit code alone says too little. */
export function readResult(id: RunnerId, result: LaunchResult, now = new Date()): AgentResult {
  let signInEnds: string | undefined;
  const stream = id === "claude" ? events(result.stdout) : [];
  const windows = eventWindows(stream);
  const limits = windows.length > 0 ? { windows } : {};
  const failed = (reason: string, isAboutCard = false): AgentResult => {
    const pause = isAboutCard ? null : readPause(reason, now);
    return {
      answer: null,
      reason,
      ...(pause ? { pause } : {}),
      ...(signInEnds ? { signInEnds } : {}),
      ...limits,
    };
  };
  const { title } = AGENTS[id];
  if (result.stopped === "time") {
    return failed("it took too long", true);
  }
  const json =
    id === "claude" ? stream.filter((event) => !isStep(event)).at(-1) : lastJson(result.stdout);
  let output: unknown;
  let problem: string | null = null;
  if (id === "claude") {
    const reply = claudeSchema.safeParse(json);
    if (!reply.success) {
      return failed(`${title} gave no answer. ${lastWords(result)}`.trim());
    }
    output = reply.data.structured_output;
    signInEnds = reply.data.credential_expires_at ?? undefined;
    if (reply.data.terminal_reason === "max_turns") {
      problem = "it used all its turns";
    } else if (reply.data.is_error) {
      problem = reply.data.result ?? "it stopped with an error";
    }
  } else {
    const reply = antigravitySchema.safeParse(json);
    if (!reply.success) {
      return failed(`${title} gave no answer. ${lastWords(result)}`.trim());
    }
    output = reply.data.structured_output;
    if (reply.data.status !== "SUCCESS") {
      problem = reply.data.error ?? `it ended with ${reply.data.status}`;
    }
  }
  if (problem !== null) {
    return failed(problem.slice(0, 500));
  }
  const answer = answerSchema.safeParse(output);
  return answer.success
    ? { answer: answer.data, reason: "", ...(signInEnds ? { signInEnds } : {}), ...limits }
    : failed(`${title} ended without saying what it did`, true);
}

/** Starts the program of this person, with their own sign-in, and waits until it ends. */
export async function startAgent(
  id: RunnerId,
  task: AgentTask,
  context: CliContext,
  signal: AbortSignal,
): Promise<AgentResult> {
  const { args, input } = commandOf(id, task);
  const result = await context.launch(AGENTS[id].command, args, task.folder, {
    ...(input === undefined ? {} : { input }),
    env: task.env,
    ...(task.onStart ? { onStart: task.onStart } : {}),
    timeoutMs: task.minutes * 60_000,
    signal,
  });
  return readResult(id, result);
}
