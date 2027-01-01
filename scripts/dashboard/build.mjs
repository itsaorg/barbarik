// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

// Builds the pages of `brk ui` with Next.js, into dashboard/out/.
//
//   npm run dashboard:build

import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const { status } = spawnSync(process.execPath, [next, "build", "dashboard"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
});
// Old pages must not look like the result of a build that failed.
if (status !== 0) {
  rmSync(path.join(root, "dashboard", "out"), { recursive: true, force: true });
}
process.exitCode = status ?? 1;
