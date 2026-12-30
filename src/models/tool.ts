// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/** Describes a tool with one text argument, in the way that Ollama expects. */
export const describeTool = (name: string, description: string, argument: string): object => ({
  type: "function",
  function: {
    name,
    description,
    parameters: {
      type: "object",
      properties: { [argument]: { type: "string" } },
      required: [argument],
    },
  },
});
