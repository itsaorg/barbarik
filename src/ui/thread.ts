// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { Worker } from "node:worker_threads";
import type { CommandInfo, PageThread } from "../types/index.js";

/**
 * Serves the page from a thread of its own. `brk run` waits for Git and GitHub many times an hour,
 * and the page would stand still meanwhile. An error there does not stop the agents.
 */
export function startPage(
  commands: CommandInfo[],
  progress: (text: string) => void,
  file = new URL("worker.js", import.meta.url),
): PageThread {
  const worker = new Worker(file, { workerData: commands });
  const ended = new Promise<void>((resolve) => {
    worker.once("exit", () => {
      resolve();
    });
  });
  worker.on("message", (text: string) => {
    progress(text);
  });
  worker.on("error", (error) => {
    const why = error instanceof Error ? error.message : String(error);
    progress(`The dashboard does not run. The agents go on. ${why}`);
  });
  return {
    end: async (isUpdate) => {
      worker.postMessage(isUpdate);
      await ended;
    },
  };
}
