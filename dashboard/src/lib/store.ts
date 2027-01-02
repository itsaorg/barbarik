// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from "react";
import { ask, setKey } from "./api";
import type { Commands, JobDetail, PanelState, SystemState, ToolName } from "./types";

const EVERY_MS = 4000;
const SAMPLES = 60;

/** How busy the computer was at one moment, in percent. */
export interface Sample {
  at: number;
  cpu: number;
  memory: number;
}

/** The form that is open: one command, or a run that started before. */
export type Sheet =
  | { kind: "form"; tool: ToolName; name: string; values: Record<string, string> }
  | { kind: "job"; job: Pick<JobDetail, "id" | "line" | "folder"> };

interface Panel {
  state: PanelState | null;
  /** Why the numbers may be old. */
  problem: string;
  folder: string;
  commands: Commands;
  samples: Sample[];
  sheet: Sheet | null;
  /** Grows when a command changed something, so that the answers are asked for again. */
  round: number;
}

const START: Panel = {
  state: null,
  problem: "",
  folder: "",
  commands: { vk: [], brk: [], problem: null },
  samples: [],
  sheet: null,
  round: 0,
};

let panel = START;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function update(change: Partial<Panel>): void {
  panel = { ...panel, ...change };
  for (const listener of listeners) {
    listener();
  }
}

/** One part of what the pages know. `select` has to return a part, not a new object. */
export function usePanel<T>(select: (panel: Panel) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => select(panel),
    () => select(START),
  );
}

/** The commands of the chosen folder, because a repo can pin its own version of vk. */
async function loadCommands(folder: string): Promise<void> {
  let commands: Commands;
  try {
    commands = await ask<Commands>("/api/commands", "POST", { body: { folder } });
  } catch (error) {
    commands = { vk: [], brk: [], problem: error instanceof Error ? error.message : "" };
  }
  if (folder === panel.folder) {
    update({ commands });
  }
}

export function chooseFolder(folder: string): void {
  update({ folder });
  void loadCommands(folder);
}

export const openCommand = (
  tool: ToolName,
  name: string,
  values: Record<string, string> = {},
): void => {
  update({ sheet: { kind: "form", tool, name, values } });
};

export const openJob = (job: Pick<JobDetail, "id" | "line" | "folder">): void => {
  update({ sheet: { kind: "job", job } });
};

export const closeSheet = (): void => {
  update({ sheet: null });
};

/** Where commands run that are about the whole computer. */
export const homeFolder = (): string => panel.state?.home ?? "";

/** Asks everything again, for example after a command changed something. */
export const askAgain = (): void => {
  update({ round: panel.round + 1 });
  void refresh();
};

let before: SystemState["cpu"] | null = null;

function addSample({ cpu, memory }: SystemState): Sample[] {
  const last = before;
  before = cpu;
  const busy = cpu.busy - (last?.busy ?? 0);
  const all = busy + cpu.idle - (last?.idle ?? 0);
  // The first look has nothing to compare with.
  if (last === null || all <= 0) {
    return panel.samples;
  }
  const sample = {
    at: Date.now(),
    cpu: (busy / all) * 100,
    memory: (1 - memory.free / memory.total) * 100,
  };
  return [...panel.samples, sample].slice(-SAMPLES);
}

export async function refresh(): Promise<void> {
  try {
    const state = await ask<PanelState>("/api/state");
    update({ state, problem: "", samples: addSample(state.system) });
    if (!state.folders.includes(panel.folder)) {
      chooseFolder(state.folders[0] ?? "");
    }
  } catch (error) {
    update({
      problem:
        error instanceof TypeError
          ? "brk ui has ended, so these numbers are old. The agents go on. Start it again with: brk ui"
          : error instanceof Error
            ? error.message
            : String(error),
    });
  }
}

export async function setPaused(isPaused: boolean): Promise<void> {
  await ask(isPaused ? "/api/pause" : "/api/resume", "POST").catch(() => undefined);
  // The next look says what is wrong.
  await refresh();
}

/** The address holds the key only until here, so it stays out of the history and of screenshots. */
async function readKey(): Promise<void> {
  const [kind, secret] = location.hash.slice(1).split("=");
  if (!secret || (kind !== "key" && kind !== "ticket")) {
    return;
  }
  history.replaceState(null, "", location.pathname);
  if (kind === "key") {
    setKey(secret);
    return;
  }
  await ask<{ key: string }>("/api/enter", "POST", { secret }).then(
    ({ key }) => {
      setKey(key);
    },
    () => undefined,
  );
}

let isStarted = false;

/** Starts to ask brk for its state, once for all pages. */
export async function start(): Promise<void> {
  if (isStarted) {
    return;
  }
  isStarted = true;
  await readKey();
  for (;;) {
    await refresh();
    await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
  }
}
