// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { approve } from "../cli/approve.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { benchModel } from "../models/bench.js";
import { CATALOG } from "../models/catalog.js";
import { candidates, chooseLocal, runsOn } from "../models/choose.js";
import { readHardware } from "../models/hardware.js";
import { readMemory, updateMemory } from "../models/memory.js";
import { deleteModel, listInstalled, pullModel } from "../models/ollama.js";
import type {
  CliContext,
  CommandResult,
  Confirm,
  GlobalOptions,
  Hardware,
  InstalledModel,
  LocalJob,
  ModelMemory,
} from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

const JOBS: LocalJob[] = ["chari", "shilpi", "parikshak"];
/** A download must leave this much of the disk free. */
const KEEP_FREE = 5e9;

const gb = (bytes: number): string => `${(bytes / 1e9).toFixed(1)} GB`;
const tierName = (tier: number): string =>
  tier === 0 ? "no usable GPU" : `${String(tier)} GB of video memory`;

/** The installed model of each job, or null. */
function defaults(hardware: Hardware, installed: InstalledModel[], memory: ModelMemory) {
  return Object.fromEntries(
    JOBS.map((job) => [job, chooseLocal(job, hardware, installed, memory)]),
  ) as Record<LocalJob, string | null>;
}

/** `brk models:list`: what fits this machine, what is installed, and who uses it. */
export async function modelsList(context: CliContext): Promise<CommandResult> {
  const hardware = readHardware(findRepoRoot(context.cwd), context);
  const memory = readMemory(context.home);
  const warnings: string[] = [];
  let installed: InstalledModel[] = [];
  try {
    installed = await listInstalled(context);
  } catch (error) {
    // The list is also useful before Ollama is there.
    warnings.push(error instanceof Error ? error.message : String(error));
  }
  const used = defaults(hardware, installed, memory);
  const models = CATALOG.map((model) => {
    const digest = installed.find(({ name }) => name === model.name)?.digest;
    const bench = memory.bench[model.name];
    return {
      ...model,
      fits: runsOn(model, hardware),
      installed: digest !== undefined,
      used: used[model.job] === model.name,
      bench: bench && bench.digest === digest ? bench : null,
    };
  });
  return {
    data: { hardware, defaults: used, models },
    text: [
      `This machine has ${tierName(hardware.tier)}.`,
      ...models.map(({ name, job, bytes, fits, bench, ...model }) => {
        const state = model.used
          ? "in use"
          : model.installed
            ? "installed"
            : fits
              ? "fits"
              : "too large";
        const speed = bench
          ? `  ${String(bench.tokensPerSecond)} tokens/s, tools ${String(bench.passed)}/${String(bench.tasks)}`
          : "";
        return `${name.padEnd(21)} ${job.padEnd(10)} ${gb(bytes).padStart(7)}  ${state}${speed}`;
      }),
    ],
    warnings,
  };
}

/** `brk models:pull`: downloads a model that fits this machine. */
export async function modelsPull(
  wanted: string | undefined,
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const hardware = readHardware(findRepoRoot(context.cwd), context);
  const name = wanted ?? candidates("chari", hardware)[0]?.name;
  const model = CATALOG.find((item) => item.name === name);
  if (!model) {
    throw new CliError(
      name === undefined
        ? "No local model fits this machine."
        : `Barbarik does not know ${name}. See what it knows with: brk models:list`,
    );
  }
  if (!runsOn(model, hardware)) {
    throw new CliError(
      `${model.name} needs ${tierName(model.tier)}, and this machine has ${tierName(hardware.tier)}.`,
      ExitCode.blocked,
    );
  }
  const installed = await listInstalled(context);
  const data = { model: model.name, bytes: model.bytes, dryRun: options.dryRun };
  if (installed.some((item) => item.name === model.name)) {
    return {
      data: { ...data, pulled: false },
      text: [`${model.name} is already here. Nothing was changed.`],
    };
  }
  const left = hardware.freeBytes === null ? null : hardware.freeBytes - model.bytes;
  if (left !== null && left < KEEP_FREE) {
    throw new CliError(
      `${model.name} takes ${gb(model.bytes)} and would leave ${gb(Math.max(left, 0))} free. Barbarik keeps ${gb(KEEP_FREE)} free. Make room, or set OLLAMA_MODELS to a folder on another drive.`,
      ExitCode.blocked,
    );
  }
  const what = `${model.name} (${gb(model.bytes)})`;
  if (options.dryRun) {
    return { data: { ...data, pulled: false }, text: [`Would download ${what}.`] };
  }
  if (!(await approve(context, options, confirm, `Download ${what}?`))) {
    return { data: { ...data, pulled: false }, text: ["Nothing was changed."] };
  }
  await pullModel(model.name, context);
  updateMemory(context.home, (memory) => {
    memory.pulled = [...new Set([...memory.pulled, model.name])];
  });
  return {
    data: { ...data, pulled: true },
    text: [`Downloaded ${what}. Measure it with: brk models:bench`],
  };
}

/** `brk models:bench`: measures the installed models, which decides the one that chari uses. */
export async function modelsBench(
  wanted: string | undefined,
  context: CliContext,
  options: GlobalOptions,
): Promise<CommandResult> {
  const hardware = readHardware(findRepoRoot(context.cwd), context);
  const installed = await listInstalled(context);
  const chosen =
    wanted === undefined
      ? candidates("chari", hardware).flatMap(({ name }) =>
          installed.filter((item) => item.name === name),
        )
      : installed.filter(({ name }) => name === wanted);
  if (chosen.length === 0) {
    throw new CliError(
      wanted === undefined
        ? "No model for chari is installed. Get one with: brk models:pull"
        : `${wanted} is not installed.`,
    );
  }
  if (options.dryRun) {
    const names = chosen.map(({ name }) => name);
    return {
      data: { models: names, dryRun: true },
      text: [`Would measure ${names.join(", ")}, which takes a few minutes.`],
    };
  }
  const results = [];
  for (const model of chosen) {
    context.progress(`Measuring ${model.name}`);
    const result = await benchModel(model, context);
    updateMemory(context.home, (memory) => {
      memory.bench[model.name] = result;
    });
    results.push({ name: model.name, ...result });
  }
  const chari = chooseLocal("chari", hardware, installed, readMemory(context.home));
  return {
    data: { results, chari, dryRun: false },
    text: [
      ...results.map(
        ({ name, tokensPerSecond, passed, tasks }) =>
          `${name.padEnd(21)} ${String(tokensPerSecond)} tokens/s, ${String(passed)} of ${String(tasks)} tool tasks right`,
      ),
      chari ? `chari uses ${chari}.` : "No installed model is good enough for chari.",
    ],
  };
}

/** `brk models:prune`: deletes the models that Barbarik downloaded and nobody uses. */
export async function modelsPrune(
  names: string[],
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const hardware = readHardware(findRepoRoot(context.cwd), context);
  const installed = await listInstalled(context);
  const memory = readMemory(context.home);
  const missing = names.filter((name) => !installed.some((item) => item.name === name));
  if (missing.length > 0) {
    throw new CliError(`${missing.join(", ")} is not installed.`);
  }
  const used = Object.values(defaults(hardware, installed, memory));
  const old = installed.filter(({ name }) =>
    names.length > 0 ? names.includes(name) : memory.pulled.includes(name) && !used.includes(name),
  );
  const bytes = old.reduce((sum, model) => sum + model.bytes, 0);
  const lines = old.map((model) => `${model.name.padEnd(21)} ${gb(model.bytes)}`);
  const result = (deleted: boolean, text: string[]): CommandResult => ({
    data: { models: old.map(({ name }) => name), bytes, deleted, dryRun: options.dryRun },
    text,
  });
  if (old.length === 0) {
    return result(false, ["There is nothing to delete."]);
  }
  // Models can share parts, so this is the most that a delete can free.
  const total = `This frees up to ${gb(bytes)}.`;
  if (options.dryRun) {
    return result(false, ["Would delete:", ...lines, total]);
  }
  if (!options.yes && context.interactive && !options.json) {
    context.stderr(`${lines.join("\n")}\n${total}\n`);
  }
  if (!(await approve(context, options, confirm, "Delete them?"))) {
    return result(false, ["Nothing was changed."]);
  }
  for (const { name } of old) {
    await deleteModel(name, context);
    updateMemory(context.home, (now) => {
      now.pulled = now.pulled.filter((item) => item !== name);
      now.bench = Object.fromEntries(Object.entries(now.bench).filter(([item]) => item !== name));
    });
  }
  return result(true, ["Deleted:", ...lines, total]);
}
