// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { once } from "node:events";
import { homedir } from "node:os";
import { parentPort, workerData } from "node:worker_threads";
import { systemContext } from "../cli/context.js";
import type { CommandInfo } from "../types/index.js";
import { openPanel } from "./panel.js";

// Starts the page in a thread of its own. See thread.ts.
if (parentPort) {
  const port = parentPort;
  const say = (text: string): void => {
    port.postMessage(text);
  };
  const asked = once(port, "message") as Promise<[isUpdate: boolean]>;
  const panel = await openPanel(
    { ...systemContext(), cwd: homedir(), interactive: false, terminal: false, progress: say },
    workerData as CommandInfo[],
  );
  say(`The dashboard runs at http://127.0.0.1:${String(panel.port)}. Open it with: brk ui`);
  const [isUpdate] = await asked;
  await panel.end(isUpdate);
  port.close();
}
