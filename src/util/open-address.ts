// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawn } from "node:child_process";
import process from "node:process";

const OPENERS: Partial<Record<NodeJS.Platform, [string, ...string[]]>> = {
  win32: ["rundll32.exe", "url.dll,FileProtocolHandler"],
  darwin: ["open"],
};

/** Opens an address in the browser of the person, which stays open after this program. */
export const openAddress = (address: string): Promise<boolean> =>
  new Promise((resolve) => {
    const [program, ...args] = OPENERS[process.platform] ?? ["xdg-open"];
    const child = spawn(program, [...args, address], { detached: true, stdio: "ignore" });
    child.once("error", () => {
      resolve(false);
    });
    child.once("spawn", () => {
      child.unref();
      resolve(true);
    });
  });
