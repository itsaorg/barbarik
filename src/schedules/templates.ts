// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Schedule } from "../types/index.js";

/** The schedules that `brk schedule add` can write. */
export const TEMPLATES: Record<string, Schedule> = {
  "sort-issues": {
    title: "Sort new issues",
    every: "day",
    looksAt: "new-issues",
    task: "Suggest for each issue one type, one priority, an area and a role from .github/labels.json, and say why in half a sentence. Name an open issue that says the same. Check in the code whether the problem is real. List what is missing before somebody can start. Do not say how to use a hole in security: only write that a person has to look at that issue.",
  },
  "check-develop": {
    title: "Check develop",
    every: "day",
    looksAt: "develop",
    task: "Say for each failed workflow what broke, since which commit, and how to repair it, with file and line. Say when it looks like a problem of GitHub or the network, and not of the code.",
  },
  dependencies: {
    title: "Check dependency updates",
    every: "week",
    looksAt: "dependabot",
    task: "Sort the updates into: can be merged, needs a repair, and needs a plan because it is a major version. Name the places in this code that a breaking change touches. Warn about a new owner, a new install script or a new license.",
  },
  "old-work": {
    title: "List old claims and branches",
    every: "week",
    looksAt: "branches",
    task: "List what can be removed, what somebody has to finish, and whom to ask. Put merged branches first. Nothing is removed by you, so write the list for a person to confirm.",
  },
  "docs-check": {
    title: "Compare docs and code",
    every: "month",
    looksAt: "code",
    task: "Find places where the README and docs/ say something that the code does not do: commands, options, defaults, file names and versions. Name file and line on both sides. Leave out style.",
  },
};
