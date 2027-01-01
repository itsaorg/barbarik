// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { statfsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { SystemState } from "../types/index.js";

/** The disk below a folder, or nothing when the system does not say. */
function readDisk(mount: string): SystemState["disks"] {
  try {
    const { blocks, bavail, bsize } = statfsSync(mount);
    return [{ mount, total: blocks * bsize, free: bavail * bsize }];
  } catch {
    return [];
  }
}

/** How full and how busy this device is. Each disk counts once. */
export function readSystem(folders: string[]): SystemState {
  const times = os.cpus().map(({ times: one }) => one);
  const idle = times.reduce((sum, one) => sum + one.idle, 0);
  const all = times.reduce(
    (sum, { user, nice, sys, irq, idle: rest }) => sum + user + nice + sys + irq + rest,
    0,
  );
  const mounts = [...new Set(folders.map((folder) => path.parse(path.resolve(folder)).root))];
  return {
    memory: { total: os.totalmem(), free: os.freemem() },
    cpu: { busy: all - idle, idle },
    disks: mounts.flatMap(readDisk),
  };
}
