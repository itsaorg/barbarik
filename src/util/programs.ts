// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from "node:child_process";
import process from "node:process";

/** Two clocks that read the start of a program never agree exactly. */
const SLACK_MS = 15_000;

/** When a program started, or null when it does not run. */
export function startOf(pid: number): Date | null {
  const isWindows = process.platform === "win32";
  const id = String(pid);
  const { stdout, status } = isWindows
    ? spawnSync(
        "powershell",
        [
          ...["-NoProfile", "-NonInteractive", "-Command"],
          `(Get-Process -Id ${id} -ErrorAction Stop).StartTime.ToUniversalTime().ToString("o")`,
        ],
        { encoding: "utf8", windowsHide: true },
      )
    : spawnSync("ps", ["-o", "lstart=", "-p", id], {
        encoding: "utf8",
        env: { ...process.env, LC_ALL: "C" },
      });
  const time = new Date(stdout.trim());
  return status === 0 && !Number.isNaN(time.getTime()) ? time : null;
}

/** Ends a program together with everything it started. */
export function endTree(pid: number): void {
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true });
    return;
  }
  try {
    // A negative number means the whole group, which starts with the program.
    process.kill(-pid, "SIGKILL");
  } catch {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // It has ended by itself.
    }
  }
}

/**
 * Ends a program that an earlier `brk run` started. Numbers are used again, so the start has to
 * fit as well. Returns whether it ran.
 */
export function endLeftover(pid: number, startedAt: string): boolean {
  const start = startOf(pid);
  if (!start || Math.abs(start.getTime() - new Date(startedAt).getTime()) > SLACK_MS) {
    return false;
  }
  endTree(pid);
  return true;
}
