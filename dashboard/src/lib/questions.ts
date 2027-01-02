// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useSyncExternalStore } from "react";
import { ask, follow } from "./api";
import { usePanel } from "./store";
import type { ToolName } from "./types";

/** brk runs four commands at once. One place stays free for what the person starts. */
const AT_ONCE = 3;

interface Answer {
  data: unknown;
  problem: string;
  isLoading: boolean;
  round: number;
}

const NONE: Answer = { data: null, problem: "", isLoading: true, round: -1 };
const answers = new Map<string, Answer>();
const listeners = new Set<() => void>();
const waiting: (() => void)[] = [];
let running = 0;

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function keep(key: string, answer: Answer): void {
  answers.set(key, answer);
  for (const listener of listeners) {
    listener();
  }
}

/** Waits for a free place, and gives it on afterwards. */
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else {
    running++;
  }
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) {
      next();
    } else {
      running--;
    }
  }
}

/** Runs a command that only looks, and gives its JSON. */
async function question(tool: ToolName, command: string, folder: string): Promise<unknown> {
  const body = { tool, command, folder, values: {}, mode: "data", steps: false };
  const { id } = await ask<{ id: number }>("/api/run", "POST", { body });
  const job = await follow(id);
  const data = job.data as { error?: { message: string } } | null;
  if (data === null || data.error) {
    throw new Error(data?.error?.message ?? (job.output || "No answer came."));
  }
  return data;
}

async function load(key: string, round: number, ...asked: Parameters<typeof question>) {
  const old = answers.get(key) ?? NONE;
  if (old.round >= round) {
    return;
  }
  // The old answer stays on the page until the new one is there.
  keep(key, { ...old, isLoading: true, round });
  const next = await inTurn(() => question(...asked)).then(
    (data) => ({ data, problem: "" }),
    (error: unknown) => ({
      ...{ data: null, problem: error instanceof Error ? error.message : String(error) },
    }),
  );
  if (answers.get(key)?.round === round) {
    keep(key, { ...next, isLoading: false, round });
  }
}

/**
 * The JSON of a command that only looks. It is asked once for each folder, and after a change.
 * With `ofDevice` it is about the computer, whatever repo is chosen.
 */
export function useAnswer<T>(
  tool: ToolName,
  command: string,
  { ofDevice = false } = {},
): { data: T | null; problem: string; isLoading: boolean } {
  const folder = usePanel((panel) => (ofDevice ? (panel.state?.home ?? "") : panel.folder));
  const round = usePanel((panel) => panel.round);
  const key = `${tool} ${command} ${folder}`;
  const answer = useSyncExternalStore(
    subscribe,
    () => answers.get(key) ?? NONE,
    () => NONE,
  );
  useEffect(() => {
    if (folder !== "") {
      void load(key, round, tool, command, folder);
    }
  }, [key, round, tool, command, folder]);
  return { ...answer, data: answer.data as T | null };
}
