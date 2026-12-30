// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { LocalModel } from "../types/index.js";

/**
 * The local models that Barbarik offers, the best one for each job first. All of them can call
 * tools. The sizes come from the registry of Ollama on 30 December 2026.
 */
export const CATALOG: readonly LocalModel[] = [
  { job: "chari", name: "qwen3:4b", bytes: 2_497_293_444, tier: 4 },
  { job: "chari", name: "granite4.1:3b", bytes: 2_099_519_864, tier: 4 },
  { job: "chari", name: "qwen3.5:2b", bytes: 2_683_396_637, tier: 4 },
  { job: "chari", name: "lfm3:1.7b", bytes: 1_099_638_463, tier: 4 },
  { job: "shilpi", name: "qwen3.8:27b", bytes: 17_741_871_939, tier: 24 },
  { job: "shilpi", name: "qwen3-coder:30b", bytes: 18_556_700_222, tier: 24 },
  { job: "shilpi", name: "devstral-small-2:24b", bytes: 15_177_373_679, tier: 16 },
  { job: "shilpi", name: "gpt-oss:20b", bytes: 13_793_441_427, tier: 16 },
  { job: "parikshak", name: "deepseek-r1:32b", bytes: 19_851_337_321, tier: 24 },
  { job: "parikshak", name: "deepseek-r1:14b", bytes: 8_988_111_721, tier: 12 },
  { job: "parikshak", name: "deepseek-r1:8b", bytes: 5_225_375_560, tier: 8 },
];
