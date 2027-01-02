// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { ExitCode } from "../cli/exit-code.js";
import type { CliContext, GlobalOptions } from "../types/index.js";
import { ownVersion } from "../util/own-package.js";
import { redact } from "./redact.js";

const LINE_CHARS = 110;
const OUTPUT_LINES = 40;

/** What a person sees around a command. All of it goes to stderr. */
export interface Reporter {
  /** The context for the command. It shows each program that runs. */
  context: CliContext;
  /** The box above the first step. */
  start: (command: string) => void;
  /** The box below the last step. */
  finish: (exitCode: number) => void;
}

/** A box with one line. An emoji takes two columns in a terminal. */
function box(corners: string, sides: [string, string], line: string): string {
  const [topLeft = "", topRight = "", bottomLeft = "", bottomRight = ""] = corners;
  const width = Array.from(line.replaceAll("\uFE0F", "")).reduce(
    (sum, char) => sum + (/\p{Extended_Pictographic}/u.test(char) ? 2 : 1),
    4,
  );
  const [side, edge] = sides;
  const flat = edge.repeat(width);
  return `${topLeft}${flat}${topRight}\n${side}  ${line}  ${side}\n${bottomLeft}${flat}${bottomRight}\n`;
}

/** Questions whose answer can name an account. */
function isPrivate(program: string, args: string[]): boolean {
  const [first, second] = args;
  return (
    (program === "gh" && (first === "auth" || (first === "api" && second === "user"))) ||
    (program === "vk" && first === "machine" && ["signin", "ssh"].includes(second ?? "")) ||
    (["claude", "agy", "grok"].includes(program) && ["auth", "login"].includes(first ?? ""))
  );
}

/** What a person would have typed: `vk info` instead of Node.js with the path of vk. */
function asTyped(file: string, args: string[]): { program: string; args: string[] } {
  if (/[\\/]vishwakarma[\\/]/.test(args[0] ?? "")) {
    return { program: "vk", args: args.slice(1).filter((arg) => arg !== "--json") };
  }
  return { program: path.basename(file).replace(/\.(?:exe|cmd|bat)$/i, ""), args };
}

const seconds = (since: number): string => `${((Date.now() - since) / 1000).toFixed(1)} s`;

/**
 * Shows what a command does. A person at a terminal gets a box, each step and a closing box.
 * `--verbose` also works without a terminal, and adds every program with its output. `--quiet`
 * and `--json` leave the boxes and steps out.
 */
export function createReporter(base: CliContext, options: () => GlobalOptions): Reporter {
  let command = "";
  let started = Date.now();
  const isQuiet = (): boolean => options().quiet === true;
  const isPretty = (): boolean => base.terminal === true && !options().json && !isQuiet();
  const isVerbose = (): boolean => options().verbose && !isQuiet();

  const line = (program: string, args: string[]): string => {
    const text = redact([program, ...args].join(" ")).replace(/\s+/g, " ");
    return !isVerbose() && text.length > LINE_CHARS ? `${text.slice(0, LINE_CHARS)}…` : text;
  };
  const result = (text: string, code: number | null, since: number, isStopped = false): void => {
    if (isStopped) {
      base.stderr(`✋ ${text} (stopped, ${seconds(since)})\n`);
      return;
    }
    const end = code === null ? "did not start" : `exit code ${String(code)}`;
    base.stderr(`${code === 0 ? "✅" : "❌"} ${text} (${end}, ${seconds(since)})\n`);
  };
  /** Runs a program whose own output a person sees. */
  const watched = (text: string, work: () => number | null): number | null => {
    if (!isPretty() && !isVerbose()) {
      return work();
    }
    base.stderr(`▶️  ${text}\n`);
    const since = Date.now();
    const code = work();
    result(text, code, since);
    return code;
  };

  const context: CliContext = {
    ...base,
    exec: (file, list, cwd, given) => {
      const { program, args } = asTyped(file, list);
      const text = line(program, args);
      // The quick questions to Git would hide the steps that matter.
      if (isPretty() && !isVerbose() && program === "vk") {
        base.stderr(`▶️  ${text}\n`);
      }
      const since = Date.now();
      const answer = base.exec(file, list, cwd, given);
      if (isVerbose()) {
        const end = answer.code === null ? "did not start" : `exit code ${String(answer.code)}`;
        // Many questions are allowed to fail, so a failure is no error here.
        base.stderr(`🔎 ${text} (${end}, ${seconds(since)})\n`);
        // Both can be null when the program did not start.
        const output = [answer.stdout, answer.stderr].filter(Boolean).join("\n").trim();
        const lines = isPrivate(program, args)
          ? ["(not shown, because it can name an account)"]
          : redact(output).split(/\r?\n/);
        const shown = lines.slice(0, OUTPUT_LINES);
        const rest = lines.length - shown.length;
        if (output) {
          const more = rest > 0 ? [`… and ${String(rest)} more lines`] : [];
          base.stderr([...shown, ...more].map((item) => `   ${item}\n`).join(""));
        }
      }
      return answer;
    },
    run: (list, cwd) => {
      const { program, args } = asTyped(list[0], list.slice(1));
      return watched(line(program, args), () => base.run(list, cwd));
    },
    launch: async (file, list, cwd, given) => {
      const { program, args } = asTyped(file, list);
      const text = line(program, args);
      if (!isPretty() && !isVerbose()) {
        return base.launch(file, list, cwd, given);
      }
      base.stderr(`▶️  ${text}\n`);
      const since = Date.now();
      const answer = await base.launch(file, list, cwd, given);
      result(text, answer.code, since, answer.stopped !== null);
      return answer;
    },
    progress: (text) => {
      if (!isQuiet()) {
        base.stderr(`${isPretty() ? "ℹ️  " : ""}${text}\n`);
      }
    },
  };

  return {
    context,
    start: (name) => {
      command = name;
      started = Date.now();
      if (isPretty()) {
        base.stderr(box("╔╗╚╝", ["║", "═"], `▶️  ${name} — brk ${ownVersion()}`));
      }
      if (isVerbose()) {
        base.stderr(`ℹ️  brk ${ownVersion()} in ${base.cwd}\n`);
      }
    },
    finish: (exitCode) => {
      if (command && isPretty()) {
        const mark =
          exitCode === ExitCode.success ? "✅" : exitCode === ExitCode.blocked ? "✋" : "❌";
        base.stderr(box("┌┐└┘", ["│", "─"], `${mark} ${command} (${seconds(started)})`));
      }
    },
  };
}
