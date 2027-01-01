// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

/** Static pages, as in @itsaorg/nextjs-blueprint. `brk ui` serves them, so no Next.js runs there. */
const config: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  trailingSlash: true,
  turbopack: { root: path.join(path.dirname(fileURLToPath(import.meta.url)), "..") },
};

export default config;
