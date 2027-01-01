// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import process from "node:process";

/**
 * Turns Ctrl+C and a polite request to end into a signal, so that a command can tidy up. A second
 * Ctrl+C ends the program at once.
 */
export function whenStopped(): AbortSignal {
  const controller = new AbortController();
  const stop = (): void => {
    controller.abort();
  };
  for (const name of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.once(name, stop);
  }
  return controller.signal;
}
