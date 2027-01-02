// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { startPage } from "../../src/ui/thread.js";
import { tempTree } from "../helpers.js";

const thread = (script: string, said: string[]) =>
  startPage(
    [],
    (text) => said.push(text),
    pathToFileURL(path.join(tempTree({ "worker.mjs": script }), "worker.mjs")),
  );

describe("the thread of the page", () => {
  it("tells what it says, and ends when it is asked", async () => {
    const said: string[] = [];
    const page = thread(
      `import { parentPort } from "node:worker_threads";
      parentPort.postMessage("runs");
      parentPort.once("message", (isUpdate) => {
        parentPort.postMessage("ends " + isUpdate);
        parentPort.close();
      });`,
      said,
    );
    await expect.poll(() => said).toEqual(["runs"]);
    await page.end(true);
    expect(said).toEqual(["runs", "ends true"]);
  });

  it("does not take the agents with it when it fails", async () => {
    const said: string[] = [];
    const page = thread(`throw new Error("no port");`, said);
    await expect.poll(() => said.join()).toMatch(/The agents go on.*no port/);
    await page.end(false);
  });
});
