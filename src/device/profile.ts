// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { BRK_FOLDER } from "../config/files.js";
import type { Device } from "../types/index.js";
import { readJson } from "../util/read-json.js";
import { writeJson } from "../util/write-json.js";
import { deviceSchema } from "./schema.js";

export const deviceFile = (home: string): string => path.join(home, BRK_FOLDER, "device.json");

/** Checks the answers of a person, and names the field that is wrong. */
export function parseDevice(raw: unknown, label: string): Device {
  const device = deviceSchema.safeParse(raw);
  if (!device.success) {
    const lines = device.error.issues.map(
      (issue) => `  ${issue.path.map(String).join(".") || "(top level)"}: ${issue.message}`,
    );
    throw new CliError([`${label} is not valid:`, ...lines].join("\n"));
  }
  return device.data;
}

/** Reads what this person allows on this device, or null when nobody was asked yet. */
export function readDevice(home: string): Device | null {
  const raw = readJson(deviceFile(home));
  return raw === undefined ? null : parseDevice(raw, deviceFile(home));
}

/** Changes the answers. They are read again first, so another program's change is not lost. */
export function updateDevice(home: string, change: (device: Device) => Device): Device {
  const file = deviceFile(home);
  const device = parseDevice(change(readDevice(home) ?? parseDevice({}, file)), "The new value");
  writeJson(file, device);
  return device;
}
