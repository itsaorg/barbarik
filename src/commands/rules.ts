// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { AGENTS, AGENT_IDS } from "../device/agents.js";
import { readDevice } from "../device/profile.js";
import { allowance } from "../rules/allowance.js";
import { needPerson, personPaths } from "../rules/person-paths.js";
import { trustedConfig } from "../rules/trusted-config.js";
import type { CliContext, CommandResult } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

/** `brk rules`: what agents may do here, and which of the given files need a person. */
export function rules(files: string[], context: CliContext): CommandResult {
  const root = findRepoRoot(context.cwd);
  const { config, from } = trustedConfig(root, context);
  const device = readDevice(context.home);
  const { agents, limits, hours } = allowance(config.rules, device);
  const paths = personPaths(config.rules.personPaths);
  const names = files.map((file) => path.relative(root, path.resolve(context.cwd, file)));
  const flagged = new Set(needPerson(names, config.rules.personPaths));
  const person = files.filter((_, index) => flagged.has(names[index] ?? ""));
  const lines = AGENT_IDS.flatMap((id) => {
    const agent = agents[id];
    return agent ? [`${AGENTS[id].title.padEnd(12)} ${String(agent.runsPerDay)} runs a day`] : [];
  });
  return {
    data: {
      from,
      rules: config.rules,
      agents,
      limits,
      hours,
      personPaths: paths,
      needPerson: person,
    },
    text: [
      `Rules        from ${from}`,
      ...(lines.length > 0 ? lines : ["Agents       none"]),
      ...(limits
        ? [
            `Each run     ${String(limits.minutesPerRun)} minutes, ${String(limits.turnsPerRun)} turns, ${String(limits.atOnce)} at once`,
          ]
        : []),
      `Hours        ${hours ?? "any time"}`,
      `Need a person: ${paths.join(", ")}`,
      ...person.map((file) => `👤 ${file} needs a person`),
    ],
    warnings: device ? [] : ["Nobody said yet what agents may use here. Run: brk device setup"],
  };
}
