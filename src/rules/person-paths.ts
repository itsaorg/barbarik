// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/** Files that decide what agents may do, or that run on the device of a person. */
const ALWAYS = [
  ".github/workflows/",
  ".github/actions/",
  ".vishwakarma/vk.json",
  ".barbarik/brk.json",
  ".barbarik/schedules/",
  ".claude/settings.json",
  ".claude/hooks/",
  ".claude/agents/",
  ".claude/skills/",
  ".agents/hooks.json",
  ".agents/agents/",
  ".agents/skills/",
  "AGENTS.md",
  "CLAUDE.md",
  ".husky/",
];

/** Every path that needs a person here. */
export const personPaths = (own: string[]): string[] => [...new Set([...ALWAYS, ...own])];

/** Turns a pattern into a test. A path without a star also covers everything inside it. */
function toTest(pattern: string): RegExp {
  const body = pattern
    .replace(/\/$/, "")
    .split(/(\*\*\/|\*\*|\*|\?)/)
    .map((part) => {
      switch (part) {
        case "**/":
          return "(?:.*/)?";
        case "**":
          return ".*";
        case "*":
          return "[^/]*";
        case "?":
          return "[^/]";
        default:
          return part.replace(/[\\^$.|+()[\]{}]/g, "\\$&");
      }
    })
    .join("");
  // Windows and macOS take WORKFLOWS and workflows for the same folder.
  return new RegExp(`^${body}(?:/.*)?$`, "is");
}

/** The changed files that a person has to look at. */
export function needPerson(files: string[], own: string[]): string[] {
  const tests = personPaths(own).map(toTest);
  return files.filter((file) => {
    const name = file.replaceAll("\\", "/").replace(/^(?:\.\/)+/, "");
    return tests.some((test) => test.test(name));
  });
}
