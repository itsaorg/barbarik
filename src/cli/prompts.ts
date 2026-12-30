// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { confirm, select } from "@inquirer/prompts";

// Prompts draw on stderr, so stdout only ever holds the result.
const target = { output: process.stderr };

/** Asks a yes or no question. */
export function askConfirm(message: string): Promise<boolean> {
  return confirm({ message, default: true }, target);
}

/** Lets a person pick a command when `brk` runs without one. */
export function pickCommand(): Promise<string[]> {
  return select(
    {
      message: "What do you want to do?",
      choices: [
        { name: "Show this repo, its config and its vk", value: ["info"] },
        { name: "Show the cards that are ready", value: ["next"] },
        { name: "Set up the subagents and skills", value: ["init"] },
        { name: "Show the local models for this machine", value: ["models:list"] },
        { name: "Create .barbarik/brk.json", value: ["config", "init"] },
        { name: "Check .barbarik/brk.json", value: ["config", "validate"] },
        { name: "Show the help", value: ["--help"] },
      ],
    },
    target,
  );
}
