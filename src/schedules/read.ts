// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { readGit, splitNames } from "../git/run.js";
import { trustedCommit } from "../rules/trusted-config.js";
import type { CliContext, Schedule } from "../types/index.js";
import { SCHEDULE_NAME, scheduleSchema } from "./schema.js";

/** Where the schedules of a repo are. No agent reads this folder by itself. */
export const SCHEDULE_FOLDER = ".barbarik/schedules";

/** Reads one schedule, or says what is wrong with it. */
function parse(file: string, text: string): [string, Schedule] {
  const name = path.posix.basename(file, ".json");
  if (!SCHEDULE_NAME.test(name)) {
    throw new CliError(`${file} needs a name of small letters, digits and hyphens.`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new CliError(`${file} is not valid JSON.`);
  }
  const found = scheduleSchema.safeParse(raw);
  if (!found.success) {
    const [issue] = found.error.issues;
    throw new CliError(
      `${file} is not valid, at "${issue?.path.map(String).join(".") ?? ""}". ${issue?.message ?? ""}`,
    );
  }
  return [name, found.data];
}

const isSchedule = (file: string): boolean => file.endsWith(".json");

/** The schedules in this checkout, which may not be merged yet. */
export function localSchedules(root: string): Map<string, Schedule> {
  const folder = path.join(root, SCHEDULE_FOLDER);
  const files = existsSync(folder) ? readdirSync(folder).filter(isSchedule) : [];
  return new Map(
    files.map((file) =>
      parse(`${SCHEDULE_FOLDER}/${file}`, readFileSync(path.join(folder, file), "utf8")),
    ),
  );
}

/** The schedules on the default branch on origin. A pull request cannot change those. */
export function trustedSchedules(root: string, context: CliContext): Map<string, Schedule> {
  const trusted = trustedCommit(root, context);
  if (trusted === null) {
    return localSchedules(root);
  }
  const place = ["--", `${SCHEDULE_FOLDER}/`];
  const list = ["ls-tree", "--full-tree", "--name-only", "-z", trusted.commit, ...place];
  const files = splitNames(readGit(root, list, context)).filter(isSchedule);
  return new Map(
    files.map((file) => parse(file, readGit(root, ["show", `${trusted.commit}:${file}`], context))),
  );
}
