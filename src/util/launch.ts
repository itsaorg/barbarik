// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import process from "node:process";
import type { Launch } from "../types/index.js";

/** Keeps the end, because that is where programs say what went wrong. */
const MAX_CHARS = 32 * 1024 * 1024;

/** Ends a program together with everything it started. */
function endTree(child: ChildProcess): void {
  if (child.pid === undefined) {
    return;
  }
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
    return;
  }
  try {
    // A negative number means the whole group, which starts with the program.
    process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

/** Runs a program without a shell, and captures its output while other things happen. */
export const launch: Launch = (file, args, cwd, { input, env, timeoutMs, signal } = {}) =>
  new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({ code: null, stdout: "", stderr: "", stopped: "signal" });
      return;
    }
    const child = spawn(file, args, {
      cwd,
      env: { ...process.env, ...env },
      windowsHide: true,
      detached: process.platform !== "win32",
      stdio: "pipe",
    });
    const output = { stdout: "", stderr: "" };
    for (const name of ["stdout", "stderr"] as const) {
      child[name].setEncoding("utf8").on("data", (text: string) => {
        output[name] = (output[name] + text).slice(-MAX_CHARS);
      });
    }
    let stopped: "time" | "signal" | null = null;
    const stop = (why: "time" | "signal"): void => {
      stopped ??= why;
      endTree(child);
    };
    const onAbort = (): void => {
      stop("signal");
    };
    const timer =
      timeoutMs === undefined
        ? undefined
        : setTimeout(() => {
            stop("time");
          }, timeoutMs);
    signal?.addEventListener("abort", onAbort, { once: true });
    const end = (code: number | null, reason = ""): void => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve({ code, stdout: output.stdout, stderr: output.stderr || reason, stopped });
    };
    child.on("error", (error) => {
      end(null, error.message);
    });
    child.on("close", (code) => {
      end(code);
    });
    // A program that does not read its input closes it early, which is no error.
    child.stdin.on("error", () => undefined);
    child.stdin.end(input ?? "");
  });
