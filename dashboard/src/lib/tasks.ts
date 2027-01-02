// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from "react";
import { ask, follow } from "./api";
import { askAgain, homeFolder } from "./store";
import type { ToolName } from "./types";

/** Something that a button does at once, without the form of a command. */
export interface Task {
  key: number;
  title: string;
  /** What it is about, such as the id of an app, so that its card can show it. */
  ids: string[];
  /** With `manual`, it ended well, but something is left for the person to do. */
  state: "waiting" | "running" | "good" | "manual" | "bad";
  job: number | null;
  line: string;
  /** The last line that it printed. */
  last: string;
}

interface Wanted {
  title: string;
  tool: ToolName;
  name: string;
  values?: Record<string, string[]>;
  ids?: string[];
}

const DONE_MS = 6000;
const NONE: readonly Task[] = [];
let tasks: readonly Task[] = NONE;
let last = 0;
/** One after the other, because two installers at once get in each other's way. */
let queue: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

function keep(next: readonly Task[]): void {
  tasks = next;
  for (const listener of listeners) {
    listener();
  }
}

const change = (key: number, more: Partial<Task>): void => {
  keep(tasks.map((task) => (task.key === key ? { ...task, ...more } : task)));
};

const lastLine = (text: string): string =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /[\p{L}\p{N}]/u.test(line))
    .at(-1) ?? "";

/** What `vk` says when a removal ends well and the program is still there. */
export const manualOf = (output: string): string | null =>
  /^👉 [^:\n]+: manual, (.+)$/mu.exec(output)?.[1]?.trim() ?? null;

async function work(key: number, { tool, name, values = {} }: Wanted): Promise<void> {
  if (!tasks.some((task) => task.key === key)) {
    return;
  }
  try {
    const folder = homeFolder();
    const body = { tool, command: name, folder, values, mode: "run", steps: false };
    const { id } = await ask<{ id: number }>("/api/run", "POST", { body });
    change(key, { state: "running", job: id });
    const { code, output } = await follow(id, ({ output, line }) => {
      change(key, { last: lastLine(output), line });
      return true;
    });
    const manual = name === "machine uninstall" && code === 0 ? manualOf(output) : null;
    if (manual !== null) {
      change(key, { state: "manual", last: manual });
    } else {
      change(key, { state: code === 0 ? "good" : "bad" });
    }
    if (code === 0 && manual === null) {
      // What did not work stays until the person has read it.
      setTimeout(() => {
        forgetTask(key);
      }, DONE_MS);
    }
  } catch (error) {
    change(key, { state: "bad", last: error instanceof Error ? error.message : String(error) });
  }
  askAgain();
}

/** Starts it, or lets it wait for the one before. */
export function runTask(wanted: Wanted): Promise<void> {
  const key = ++last;
  const { title, ids = [] } = wanted;
  const fresh = { key, title, ids, state: "waiting", job: null, line: "", last: "" } as const;
  keep([...tasks, fresh]);
  queue = queue.then(() => work(key, wanted));
  return queue;
}

/** Takes an entry away. One that waits never starts then. */
export const forgetTask = (key: number): void => {
  keep(tasks.filter((task) => task.key !== key));
};

export const useTasks = (): readonly Task[] =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => tasks,
    () => NONE,
  );

/** The task that is about one app or setting right now. */
export const useTaskOf = (id: string): Task | undefined =>
  useTasks().find(({ ids, state }) => ids.includes(id) && /waiting|running/.test(state));
