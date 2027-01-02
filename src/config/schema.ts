// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";

/** Public address of the JSON Schema that editors use. */
export const SCHEMA_URL =
  "https://raw.githubusercontent.com/itsaorg/barbarik/main/schema/brk.schema.json";

const model = z.enum(["local", "haiku", "sonnet", "opus", "grok-build", "grok-bot"], {
  error: "Use local, haiku, sonnet, opus, grok-build or grok-bot.",
});

/** The settings of one subagent, with the models it uses when the repo names none. */
function subagent(job: string, models: z.infer<typeof model>[]) {
  return z
    .strictObject({
      models: z
        .array(model)
        .min(1, "Name at least one model.")
        .default(models)
        .describe("Models in order. The first one that fits the machine and the task is used."),
    })
    .prefault({})
    .describe(job);
}

const limit = (min: number, max: number, text: string) =>
  z.number().int().min(min).max(max).optional().describe(text);

const personPath = z
  .string()
  .min(1)
  .regex(
    /^(?![/!])(?!(?:.*\/)?\.\.(?:\/|$))[^\\]+$/,
    "Use a path from the root, as in db/ or **/*.sql.",
  );

const rules = z
  .strictObject({
    agents: z
      .array(
        z.enum(["claude", "antigravity", "grok"], { error: "Use claude, antigravity or grok." }),
      )
      .default(["claude", "antigravity", "grok"])
      .describe("The agents that may work here. An empty list means none."),
    runsPerDay: limit(1, 500, "The most runs a day for each agent."),
    minutesPerRun: limit(5, 720, "The longest a run may take."),
    turnsPerRun: limit(5, 2000, "The most turns in a run."),
    atOnce: limit(1, 8, "The most runs at the same time."),
    personPaths: z
      .array(personPath)
      .default([])
      .describe("Paths that need a person. Workflows, vk.json and brk.json always do."),
  })
  .prefault({})
  .describe("What agents may do here. The stricter of repo and person wins.");

/** The shape of `.barbarik/brk.json`. */
export const brkConfigSchema = z
  .strictObject({
    $schema: z.string().optional(),
    minVersion: z
      .string()
      .regex(/^\d+\.\d+\.\d+$/, "Use a version such as 0.6.2.")
      .optional()
      .describe("The oldest version of brk that this repo works with."),
    subagents: z
      .strictObject({
        chari: subagent("The scout: fast, read-only search.", ["local", "haiku"]),
        shilpi: subagent("The artisan: builds and writes tests.", [
          "sonnet",
          "grok-build",
          "local",
        ]),
        parikshak: subagent("The examiner: read-only review.", ["sonnet", "grok-bot", "local"]),
        sutradhar: subagent("The architect: planning and system design.", ["opus"]),
      })
      .prefault({})
      .describe("The four subagents and their models."),
    rules,
  })
  .meta({ title: "brk.json", description: "Repo config for @itsaorg/barbarik." });

/** Builds the JSON Schema for editors. Fields with a default are optional in it. */
export function buildJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(brkConfigSchema, { io: "input", target: "draft-7" });
  return { $id: SCHEMA_URL, ...schema };
}
