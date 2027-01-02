// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { approve } from "../cli/approve.js";
import { CliError } from "../cli/cli-error.js";
import { readDevice, updateDevice } from "../device/profile.js";
import { sameRepo, signedInAs } from "../git/github.js";
import { readJournal } from "../runner/journal.js";
import { showTime } from "../runner/limits.js";
import { CHORES } from "../schedules/chores.js";
import { readMarks } from "../schedules/marker.js";
import { localSchedules, SCHEDULE_FOLDER, trustedSchedules } from "../schedules/read.js";
import { SCHEDULE_SCHEMA_URL } from "../schedules/schema.js";
import { TEMPLATES } from "../schedules/templates.js";
import type { Chore, CliContext, CommandResult, Confirm, GlobalOptions } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";
import { writeJson } from "../util/write-json.js";
import { repoName } from "../vk/repo-name.js";

const showDay = (at: string | null): string => {
  const time = new Date(at ?? 0);
  return at === null ? "never" : `${time.toLocaleDateString("sv-SE")} ${showTime(time, time)}`;
};

/** The repo of this folder, and what the person allowed there. */
function findPlace(context: CliContext) {
  const root = findRepoRoot(context.cwd);
  const repo = repoName(root, context);
  const watched = readDevice(context.home)?.watched ?? [];
  return { root, repo, known: watched.find((item) => repo !== null && sameRepo(item.repo, repo)) };
}

/** `brk schedule list`: the regular work of this device and of this repo. */
export function scheduleList(context: CliContext): CommandResult {
  const { root, repo, known } = findPlace(context);
  const { chores } = readJournal(context.home);
  const updates = readDevice(context.home)?.updates ?? "day";
  const device = (Object.keys(CHORES) as Chore[])
    .filter((name) => name !== "updates" || updates !== "off")
    .map((name) => ({
      ...{ name, ...CHORES[name], lastRun: chores[name]?.at ?? null },
      ...(name === "updates" ? { every: updates } : {}),
    }));
  const merged = trustedSchedules(root, context);
  const marks = repo === null ? new Map<string, { at: string }>() : readMarks(root, context);
  const own = [...new Map([...localSchedules(root), ...merged])].map(([name, schedule]) => ({
    ...{ name, title: schedule.title, every: schedule.every },
    isMerged: merged.has(name),
    isOn: known?.schedules.includes(name) === true,
    lastRun: marks.get(name)?.at ?? null,
  }));
  return {
    data: { device, repo: own },
    text: [
      "This device, without an agent:",
      ...device.map(
        ({ title, every, lastRun }) => `  ${title}, every ${every}. Last: ${showDay(lastRun)}`,
      ),
      `${repo ?? "This repo"}:`,
      ...own.map(({ name, title, every, isMerged, isOn, lastRun }) => {
        const state = isMerged ? (isOn ? "on" : "off") : "not merged yet";
        return `  ${name.padEnd(14)} ${title}, every ${every}. Here: ${state}. Last on any device: ${showDay(lastRun)}`;
      }),
      ...(own.length === 0
        ? [`  No schedule. Add one: ${Object.keys(TEMPLATES).join(", ")}, with: brk schedule add`]
        : []),
    ],
  };
}

/** `brk schedule add`: writes the file of a schedule. Nothing runs before it is merged and on. */
export function scheduleAdd(
  name: string,
  context: CliContext,
  { dryRun }: GlobalOptions,
): CommandResult {
  const template = Object.hasOwn(TEMPLATES, name) ? TEMPLATES[name] : undefined;
  if (!template) {
    throw new CliError(`There is no schedule ${name}. Use ${Object.keys(TEMPLATES).join(", ")}.`);
  }
  const root = findRepoRoot(context.cwd);
  const file = `${SCHEDULE_FOLDER}/${name}.json`;
  if (localSchedules(root).has(name)) {
    throw new CliError(`${file} is already there.`);
  }
  if (!dryRun) {
    writeJson(path.join(root, file), { $schema: SCHEDULE_SCHEMA_URL, ...template });
  }
  return {
    data: { file, dryRun },
    text: [
      `${dryRun ? "Would write" : "Wrote"} ${file}. After it is merged, turn it on with: brk schedule on ${name}`,
    ],
  };
}

/** Whether somebody takes care of a repo, and does not only write in it. */
function isMaintainer(root: string, repo: string, login: string, context: CliContext): boolean {
  const address = `repos/${repo}/collaborators/${encodeURIComponent(login)}/permission`;
  const { code, stdout } = context.exec("gh", ["api", address, "--jq", ".role_name"], root);
  return code === 0 && ["admin", "maintain"].includes(stdout.trim());
}

/** `brk schedule on` and `off`: whether this device runs a schedule of the repo. */
export async function scheduleTurn(
  isOn: boolean,
  names: string[],
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const { root, repo, known } = findPlace(context);
  if (repo === null || !known) {
    throw new CliError("This repo is not watched. Run first: brk watch add");
  }
  const before = known.schedules;
  const after = isOn
    ? [...new Set([...before, ...names])]
    : before.filter((name) => !names.includes(name));
  const answer = (changed: boolean, text: string): CommandResult => ({
    data: { repo, schedules: changed ? after : before, dryRun: options.dryRun },
    text: [text],
  });
  if (isOn) {
    const merged = trustedSchedules(root, context);
    const missing = names.find((name) => !merged.has(name));
    if (missing !== undefined) {
      throw new CliError(
        `The default branch of ${repo} has no schedule ${missing}. Write one with: brk schedule add`,
      );
    }
    const login = signedInAs(root, context);
    if (login === null || !isMaintainer(root, repo, login, context)) {
      throw new CliError(`Only a maintainer of ${repo} can turn on its schedules.`);
    }
  }
  const what = names.join(", ");
  if (after.length === before.length) {
    return answer(false, `${what} ${isOn ? "already runs" : "does not run"} on this device.`);
  }
  if (options.dryRun) {
    return answer(false, `Would turn ${isOn ? "on" : "off"}: ${what}`);
  }
  const question = `Let this device run ${what} for ${repo}? It uses your plan and writes issues in your name.`;
  if (isOn && !(await approve(context, options, confirm, question))) {
    return answer(false, "Nothing was changed.");
  }
  updateDevice(context.home, (device) => ({
    ...device,
    watched: device.watched.map((item) =>
      sameRepo(item.repo, repo) ? { ...item, schedules: after } : item,
    ),
  }));
  return answer(true, `Turned ${isOn ? "on" : "off"}: ${what}`);
}
