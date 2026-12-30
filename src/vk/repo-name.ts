// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import type { CliContext } from "../types/index.js";
import { callVk } from "./call.js";

const shape = z.object({ owner: z.string().nullable(), repo: z.string().nullable() });

/** The name of a repo on GitHub, such as `acme/app`, or null when it is not there. */
export function repoName(root: string, context: CliContext): string | null {
  const { owner, repo } = callVk(root, ["info"], shape, context).data;
  return owner && repo ? `${owner}/${repo}` : null;
}
