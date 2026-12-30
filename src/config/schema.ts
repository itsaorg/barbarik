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

/** The shape of `.barbarik/brk.json`. */
export const brkConfigSchema = z
  .strictObject({
    $schema: z.string().optional(),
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
  })
  .meta({ title: "brk.json", description: "Repo config for @itsaorg/barbarik." });

/** Builds the JSON Schema for editors. Fields with a default are optional in it. */
export function buildJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(brkConfigSchema, { io: "input", target: "draft-7" });
  return { $id: SCHEMA_URL, ...schema };
}
