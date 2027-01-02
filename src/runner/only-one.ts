// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";

/** What only one program of a device does at a time. */
type Work = "run" | "update";

/** One address for each home folder and work. The name of the person is not in it. */
export function addressOf(home: string, work: Work = "run"): string {
  // macOS allows only 103 characters for the whole path, and its temporary folder is long.
  const short = work === "update" ? "up" : work;
  const name = `brk-${short}-${createHash("sha256").update(path.resolve(home)).digest("hex").slice(0, 16)}`;
  return process.platform === "win32" ? `\\\\.\\pipe\\${name}` : path.join(tmpdir(), name, "lock");
}

const answers = (address: string): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = net.connect(address);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => {
      resolve(false);
    });
  });

const STOP = "stop";
const LONGEST_STOP_MS = 60_000;

const listen = (
  address: string,
  clients: Set<net.Socket>,
  onStop: () => void,
): Promise<net.Server | null> =>
  new Promise((resolve, reject) => {
    const server = net.createServer((socket) => {
      clients.add(socket);
      socket.unref();
      socket.setEncoding("utf8").on("data", (text) => {
        if (String(text).startsWith(STOP)) {
          onStop();
        }
      });
      socket.on("error", () => undefined);
      socket.on("close", () => clients.delete(socket));
    });
    server.once("error", (error: NodeJS.ErrnoException) => {
      // Windows says EACCES when the pipe belongs to another program.
      if (error.code === "EADDRINUSE" || error.code === "EACCES") {
        resolve(null);
      } else {
        reject(error);
      }
    });
    server.listen(address, () => {
      resolve(server);
    });
  });

/**
 * Makes sure that one `brk run`, or one update, works on this device. The system ends the lock together with the
 * program, also after a crash, so no old lock can stay. Returns how to give it back. Another `brk`
 * can ask it to stop, because Windows has no polite way to end a program without a window.
 */
export async function beTheOnlyOne(
  home: string,
  onStop: () => void = () => undefined,
  work: Work = "run",
): Promise<() => Promise<void>> {
  const address = addressOf(home, work);
  const isFile = process.platform !== "win32";
  if (isFile) {
    mkdirSync(path.dirname(address), { recursive: true, mode: 0o700 });
  }
  const clients = new Set<net.Socket>();
  let server = await listen(address, clients, onStop);
  if (!server && isFile && !(await answers(address))) {
    rmSync(address, { force: true });
    server = await listen(address, clients, onStop);
  }
  if (!server) {
    throw new CliError(
      work === "run"
        ? "Another brk run works on this device already. See: brk service status"
        : "Another update runs on this device already.",
      ExitCode.blocked,
    );
  }
  const held = server;
  // The lock alone does not keep the program open.
  held.unref();
  return () =>
    new Promise((resolve) => {
      held.close(() => {
        if (isFile) {
          rmSync(path.dirname(address), { recursive: true, force: true });
        }
        resolve();
      });
      for (const client of clients) {
        client.destroy();
      }
    });
}

/** Asks the `brk run` of this device to stop, and waits for its end. False when it takes longer. */
export const askToStop = (home: string, longest = LONGEST_STOP_MS): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = net.connect(addressOf(home), () => socket.write(STOP));
    socket.setTimeout(longest, () => {
      resolve(false);
      socket.destroy();
    });
    socket.on("error", () => undefined);
    // The other side hangs up when it ends.
    socket.on("close", () => {
      resolve(true);
    });
  });
