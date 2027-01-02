// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { githubRepo } from "../git/github.js";

const count = (min: number, max: number) => z.number().int().min(min).max(max);

/** How a person pays for an agent. */
export const planSchema = z.enum(["subscription", "api", "free"], {
  error: "Use subscription, api or free.",
});

/** The times of day when agents may start, such as 09:00-18:00. It may go past midnight. */
export const hoursSchema = z
  .string()
  .regex(
    /^(?:[01]\d|2[0-3]):[0-5]\d-(?:[01]\d|2[0-3]):[0-5]\d$/,
    "Use two times, as in 09:00-18:00.",
  );

const agent = z.looseObject({
  plan: planSchema.default("subscription"),
  runsPerDay: count(1, 500).default(4),
});

// Loose objects keep the fields of a newer Barbarik, because each repo can pin another version.
/** The shape of `~/.barbarik/device.json`: what one person allows on one device. */
export const deviceSchema = z.looseObject({
  agents: z
    .looseObject({
      claude: agent.optional(),
      antigravity: agent.optional(),
      grok: agent.optional(),
    })
    .prefault({}),
  limits: z
    .looseObject({
      minutesPerRun: count(5, 720).default(60),
      turnsPerRun: count(5, 2000).default(100),
      atOnce: count(1, 8).default(1),
      // The percent of the weekly limit of a plan that agents leave for the person.
      keepWeek: count(0, 100).default(30),
    })
    .prefault({}),
  // A no to starting at the login, so that setup does not ask again.
  atLogin: z.enum(["no"]).nullable().default(null),
  hours: hoursSchema.nullable().default(null),
  // How often to look for newer versions, besides the login. Installing one stays with the person.
  updates: z.enum(["day", "week", "month", "off"]).default("day"),
  watched: z
    .array(
      z.looseObject({
        repo: githubRepo,
        folder: z.string().min(1),
        account: z
          .string()
          .regex(/^[A-Za-z0-9][\w-]*$/, "Use a login of GitHub.")
          .nullable()
          .default(null),
        // The person took the risk of a repo without branch rules.
        unprotected: z.boolean().default(false),
        // Without write access, branches go to the fork of the person.
        fork: z
          .looseObject({ repo: githubRepo, url: z.string().min(1) })
          .nullable()
          .default(null),
        // The schedules of the repo that this device runs.
        schedules: z.array(z.string()).default([]),
      }),
    )
    .default([]),
});
