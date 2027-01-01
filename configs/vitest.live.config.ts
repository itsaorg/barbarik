/** ==============================================================
 * 🧪 Vitest config for the tests with real agents
 * ---------------------------------------------------------------
 * They use your plan, so they are not a part of `npm run check`.
 *
 * HOW TO RUN:
 *   npm run agents:try
 *
 * ---------------------------------------------------------------
 * Copyright 2026 © Astitv Singh <https://github.com/astitvsingh>.
 * Author: Astitv Singh <https://github.com/astitvsingh>
 * SPDX-License-Identifier: Apache-2.0
 * ============================================================== */

import { defineConfig } from "vitest/config";
import base from "./vitest.config.js";

export default defineConfig({
  ...base,
  test: { ...base.test, include: ["tests/live/**/*.live.ts"], coverage: { enabled: false } },
});
