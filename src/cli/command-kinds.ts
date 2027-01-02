// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/** Commands that only read, whatever options they get. */
const LOOKS = new Set([
  "info",
  "tools",
  "commands",
  "rules",
  "next",
  "route",
  "scout",
  "models:list",
  "ws:status",
  "device show",
  "device limits",
  "log",
  "service status",
  "updates list",
  "watch list",
  "schedule list",
  "config validate",
  "config schema",
]);

/** Commands that ask a person several things, or that run until somebody stops them. */
const TERMINAL = new Set(["setup", "device setup", "run", "ui"]);

/** What a command does. Everything that is not listed counts as a change, which is the safe side. */
export const kindOf = (name: string): "look" | "change" | "terminal" =>
  LOOKS.has(name) ? "look" : TERMINAL.has(name) ? "terminal" : "change";

/** The names above, for the test that each of them exists. */
export const NAMED_KINDS: readonly string[] = [...LOOKS, ...TERMINAL];
