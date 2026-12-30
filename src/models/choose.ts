// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type {
  Hardware,
  InstalledModel,
  LocalJob,
  LocalModel,
  ModelMemory,
} from "../types/index.js";
import { CATALOG } from "./catalog.js";

/**
 * Whether a model runs on a machine. Without a GPU only the small models of chari do, and only
 * when the memory is at least twice as large as the model.
 */
export function runsOn({ tier, bytes, job }: LocalModel, hardware: Hardware): boolean {
  return hardware.tier === 0
    ? job === "chari" && hardware.ramBytes >= 2 * bytes
    : tier <= hardware.tier;
}

/** The models for a job that run on a machine, the best one first. */
export function candidates(job: LocalJob, hardware: Hardware): LocalModel[] {
  return CATALOG.filter((model) => model.job === job && runsOn(model, hardware));
}

/**
 * The installed model that a job uses, or null. Measured models come first: the one that calls
 * tools best, then the fastest. Without a measurement, the order of the catalog decides.
 */
export function chooseLocal(
  job: LocalJob,
  hardware: Hardware,
  installed: InstalledModel[],
  memory: ModelMemory,
): string | null {
  const score = ({ name }: LocalModel): [number, number] => {
    const result = memory.bench[name];
    const current = installed.find((item) => item.name === name);
    return result && result.digest === current?.digest
      ? [result.passed / result.tasks, result.tokensPerSecond]
      : [-1, 0];
  };
  const [best] = candidates(job, hardware)
    .filter(({ name }) => installed.some((item) => item.name === name))
    .map((model) => ({ name: model.name, score: score(model) }))
    // Keeps the order of the catalog for a tie, because this sort is stable.
    .sort((a, b) => b.score[0] - a.score[0] || b.score[1] - a.score[1]);
  // A model that failed every tool task is of no use to a subagent.
  return best && best.score[0] !== 0 ? best.name : null;
}
