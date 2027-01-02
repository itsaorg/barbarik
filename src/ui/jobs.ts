// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { hideTokens, redact } from "../output/redact.js";
import type { CliContext, CommandInfo, PageJob, PageJobs, PageRequest } from "../types/index.js";
import { ownRoot } from "../util/own-package.js";
import { launchVk } from "../vk/call.js";
import { findVk } from "../vk/find.js";
import { buildArguments } from "./arguments.js";

const AT_ONCE = 4;
const KEPT = 30;
/** The end of an output says how it went, so the start is what goes. */
const MAX_CHARS = 200_000;
/** Stopping one of these halfway can leave an app broken. */
const INSTALLS = ["updates install", "machine install", "machine update", "machine uninstall"];
const LIST_MS = 60_000;
/** An update of brk does not wait longer for a command that only looks or watches. */
const LONGEST_MS = 10 * 60_000;

const listSchema = z.object({
  commands: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      kind: z.enum(["look", "change", "terminal"]),
      arguments: z.array(
        z.object({
          name: z.string(),
          description: z.string(),
          isRequired: z.boolean(),
          isRepeatable: z.boolean(),
        }),
      ),
      options: z.array(
        z.object({
          flag: z.string(),
          flags: z.string(),
          description: z.string(),
          takesValue: z.boolean(),
          isRequired: z.boolean(),
          isRepeatable: z.boolean(),
          default: z.string().nullable(),
        }),
      ),
    }),
  ),
});

/** How a person would type it. */
const show = (words: string[]): string =>
  words.map((word) => (/^[\w@%+=:,./\\~^-]+$/.test(word) ? word : JSON.stringify(word))).join(" ");

/** Takes the tokens out of every text of an answer, and leaves its shape alone. */
const clean = (text: string): unknown =>
  JSON.parse(text, (_key, value: unknown) =>
    typeof value === "string" ? hideTokens(value) : value,
  );

/** Runs the commands of `vk` and `brk` for the page, in the folders that the person chose. */
export function createJobs(
  context: CliContext,
  folders: () => string[],
  ownCommands: CommandInfo[],
  brk = path.join(ownRoot, "dist", "cli", "main.js"),
): PageJobs {
  const jobs = new Map<number, { job: PageJob; stop: AbortController; isInstall: boolean }>();
  const vkCommands = new Map<string, Promise<CommandInfo[]>>();
  let last = 0;
  let isEnding = false;

  const checkFolder = (folder: string): void => {
    // What is about the whole computer runs in the home folder.
    if (folder !== context.home && !folders().includes(folder)) {
      throw new CliError(`${folder} is not on the watch list.`, ExitCode.blocked);
    }
  };
  const commandsOf = async (tool: "vk" | "brk", folder: string): Promise<CommandInfo[]> => {
    if (tool === "brk") {
      return ownCommands;
    }
    const { main } = findVk(folder, context);
    const known =
      vkCommands.get(main) ??
      launchVk(folder, ["commands"], listSchema, context, { timeoutMs: LIST_MS }).then(
        ({ data }) => data.commands,
      );
    vkCommands.set(main, known);
    // A failure is not the answer for the next time.
    known.catch(() => vkCommands.delete(main));
    return known;
  };

  return {
    commands: async (folder) => {
      checkFolder(folder);
      try {
        return { brk: ownCommands, vk: await commandsOf("vk", folder), problem: null };
      } catch (error) {
        // Without vk the page still has the commands of brk.
        const problem = error instanceof Error ? error.message : String(error);
        return { brk: ownCommands, vk: [], problem };
      }
    },
    start: async ({ tool, command: name, folder, ...form }: PageRequest) => {
      checkFolder(folder);
      if (isEnding) {
        throw new CliError("Barbarik is about to end, so it starts nothing new.", ExitCode.blocked);
      }
      const command = (await commandsOf(tool, folder)).find((item) => item.name === name);
      if (!command) {
        throw new CliError(`${tool} has no command ${name}.`);
      }
      if (form.mode === "data" && command.kind !== "look") {
        throw new CliError(`${name} changes something, so it is no question.`);
      }
      const running = [...jobs.values()].filter(({ job }) => job.isRunning);
      if (running.length >= AT_ONCE) {
        throw new CliError(
          `${String(AT_ONCE)} commands run already. Wait for one, or stop it.`,
          ExitCode.blocked,
        );
      }
      let texts: string | null = null;
      const removeTexts = (): void => {
        if (texts !== null) {
          rmSync(texts, { recursive: true, force: true });
        }
      };
      let args: string[];
      let files = 0;
      try {
        args = buildArguments(command, form, (text) => {
          texts ??= mkdtempSync(path.join(tmpdir(), "brk-ui-"));
          const file = path.join(texts, `text-${String(++files)}.md`);
          writeFileSync(file, text, { mode: 0o600 });
          return file;
        });
      } catch (error) {
        removeTexts();
        throw error;
      }
      const main = tool === "vk" ? findVk(folder, context).main : brk;
      const stop = new AbortController();
      const job: PageJob = {
        id: ++last,
        line: redact(show([tool, ...args])),
        folder,
        mode: form.mode,
        startedAt: new Date().toISOString(),
        isRunning: true,
        code: null,
        output: "",
        data: null,
      };
      const isInstall = form.mode === "run" && INSTALLS.includes(name);
      jobs.set(job.id, { job, stop, isInstall });
      for (const [id, { job: old }] of jobs) {
        if (jobs.size > KEPT && !old.isRunning) {
          jobs.delete(id);
        }
      }
      let raw = "";
      void context
        .launch(process.execPath, [main, ...args], folder, {
          signal: stop.signal,
          onOutput: (text) => {
            raw = (raw + text).slice(-MAX_CHARS);
            job.output = form.mode === "data" ? "" : redact(raw);
          },
        })
        .then(({ code, stdout, stderr, stopped }) => {
          job.code = stopped === null ? code : null;
          if (stopped !== null) {
            job.output += "\nStopped.";
          } else if (form.mode === "data") {
            try {
              job.data = clean(stdout.trim().split("\n").at(-1) ?? "");
            } catch {
              job.output = redact(stderr.trim());
            }
          } else if (raw === "") {
            job.output = redact(stderr.trim());
          }
        })
        .finally(() => {
          job.isRunning = false;
          removeTexts();
        });
      return job.id;
    },
    read: (id) => {
      const found = jobs.get(id);
      if (!found) {
        throw new CliError("This run is no longer there.");
      }
      return found.job;
    },
    list: () =>
      [...jobs.values()]
        .filter(({ job }) => job.mode !== "data")
        .map(({ job: { id, line, folder, mode, startedAt, isRunning, code } }) => ({
          ...{ id, line, folder, mode, startedAt, isRunning, code },
        }))
        .reverse(),
    stop: (id) => {
      jobs.get(id)?.stop.abort();
    },
    finish: async (isAll, onWait) => {
      isEnding = true;
      const until = Date.now() + LONGEST_MS;
      const runs = (): boolean =>
        [...jobs.values()].some(
          ({ job, isInstall }) => job.isRunning && (isInstall || (isAll && Date.now() < until)),
        );
      if (runs()) {
        onWait();
      }
      while (runs()) {
        await context.sleep(0.5);
      }
    },
    stopAll: async () => {
      for (const { stop } of jobs.values()) {
        stop.abort();
      }
      // The programs need a moment to end, and their texts go with them.
      for (let tries = 0; tries < 50; tries++) {
        if (![...jobs.values()].some(({ job }) => job.isRunning)) {
          return;
        }
        await context.sleep(0.1);
      }
    },
  };
}
