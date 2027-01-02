// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/** A frame of the spinner, a progress bar, or nothing at all. */
const isNoise = (line: string): boolean => /^\s*[-\\|/]?\s*$/.test(line) || /[█▒]/.test(line);

/**
 * Passes on whole lines of a program, without the animations of winget. They are made for a
 * terminal, where each frame replaces the one before.
 */
export function plainLines(show: (line: string) => void): {
  add: (text: string) => void;
  end: () => void;
} {
  let rest = "";
  const pass = (line: string): void => {
    if (!isNoise(line)) {
      show(line.trimEnd());
    }
  };
  return {
    add: (text) => {
      const lines = (rest + text).split(/[\r\n]+/);
      rest = lines.pop() ?? "";
      lines.forEach(pass);
    },
    end: () => {
      pass(rest);
      rest = "";
    },
  };
}
