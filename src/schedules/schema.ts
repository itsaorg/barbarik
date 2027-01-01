// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";

/** Public address of the JSON Schema that editors use. */
export const SCHEDULE_SCHEMA_URL =
  "https://raw.githubusercontent.com/itsaorg/barbarik/main/schema/schedule.schema.json";

/** The name of a schedule is the name of its file, and a part of a Git ref. */
export const SCHEDULE_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** The shape of `.barbarik/schedules/<name>.json`. */
export const scheduleSchema = z
  .strictObject({
    $schema: z.string().optional(),
    title: z.string().min(1).max(80).describe("What it is for, in a few words."),
    every: z
      .enum(["day", "week", "month"], { error: "Use day, week or month." })
      .describe("How often it runs. Days, weeks and months start at midnight UTC."),
    looksAt: z
      .enum(["new-issues", "develop", "dependabot", "branches", "code"], {
        error: "Use new-issues, develop, dependabot, branches or code.",
      })
      .describe("What Barbarik collects first. Without something new, no agent starts."),
    task: z.string().min(1).max(4000).describe("What the agent writes down about it."),
  })
  .meta({ title: "Schedule", description: "Regular work for @itsaorg/barbarik." });

/** Builds the JSON Schema for editors. */
export function buildScheduleSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(scheduleSchema, { io: "input", target: "draft-7" });
  return { $id: SCHEDULE_SCHEMA_URL, ...schema };
}
