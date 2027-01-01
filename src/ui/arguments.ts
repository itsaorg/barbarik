// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import type { CommandInfo, PageRequest } from "../types/index.js";

/**
 * Turns the form of a command into its arguments. Only what the command knows gets through, and no
 * value can pass for an option. `saveText` keeps the text for an option that takes a file.
 */
export function buildArguments(
  command: CommandInfo,
  { values, mode, steps }: Pick<PageRequest, "values" | "mode" | "steps">,
  saveText: (text: string) => string,
): string[] {
  const known = [
    ...command.arguments.map(({ name }) => name),
    ...command.options.map(({ flag }) => flag),
  ];
  const wrong = Object.keys(values).find((name) => !known.includes(name));
  if (wrong !== undefined) {
    throw new CliError(`${command.name} does not take ${wrong}.`);
  }
  const given = (name: string, { isRequired = false, isRepeatable = false }): string[] => {
    const all = (values[name] ?? []).filter((value) => value.trim() !== "");
    if (isRequired && all.length === 0) {
      throw new CliError(`${name} is missing.`);
    }
    if (!isRepeatable && all.length > 1) {
      throw new CliError(`${name} takes only one value.`);
    }
    return all;
  };
  const words = command.arguments.flatMap((argument) => given(argument.name, argument));
  const option = words.find((word) => word.startsWith("-"));
  if (option !== undefined) {
    throw new CliError(`${option} looks like an option. Use a terminal for that.`);
  }
  const options = command.options.flatMap((item) => {
    if (!item.takesValue) {
      return values[item.flag] ? [item.flag] : [];
    }
    return given(item.flag, item).map(
      (value) => `${item.flag}=${item.flag.endsWith("-file") ? saveText(value) : value}`,
    );
  });
  if (mode === "run" && command.kind === "terminal") {
    throw new CliError(`${command.name} needs a terminal.`);
  }
  const modes = {
    preview: ["--dry-run"],
    run: command.kind === "change" ? ["--yes"] : [],
    data: ["--json"],
  };
  return [
    ...command.name.split(" "),
    ...words,
    ...options,
    ...modes[mode],
    ...(steps && mode !== "data" ? ["--verbose"] : []),
  ];
}
