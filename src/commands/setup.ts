// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { BRK_FOLDER } from "../config/files.js";
import { loadConfig } from "../config/load.js";
import { AGENT_IDS, AGENTS } from "../device/agents.js";
import { readDevice, updateDevice } from "../device/profile.js";
import { isServiceOn } from "../service/find.js";
import { installTools } from "../setup/tools.js";
import { signIn } from "../setup/sign-in.js";
import type {
  CliContext,
  CommandResult,
  GlobalOptions,
  Questions,
  SetupStep,
} from "../types/index.js";
import { isRecord, readJson } from "../util/read-json.js";
import { findRepoRoot } from "../util/repo-root.js";
import { deviceSetup } from "./device.js";
import { hostSkills } from "./host-skills.js";
import { init } from "./init.js";
import { modelsPull } from "./models.js";
import { serviceOn } from "./service-login.js";
import { watchAdd } from "./watch.js";

const MARKS: Record<SetupStep["status"], string> = {
  ready: "✅",
  done: "✅",
  planned: "➡️ ",
  skipped: "➖",
  failed: "❌",
};

type Outcome = Omit<SetupStep, "id">;
const LATER = { status: "skipped", detail: "Run `brk setup` in a terminal for this." } as const;

/** Whether a repo uses Barbarik: it has a config, or its package.json names the package. */
function usesBarbarik(root: string): boolean {
  if (existsSync(path.join(root, BRK_FOLDER, "brk.json"))) {
    return true;
  }
  const manifest = readJson(path.join(root, "package.json"));
  return (
    isRecord(manifest) &&
    [
      manifest.name,
      ...["dependencies", "devDependencies"].flatMap((key) => {
        const list = manifest[key];
        return isRecord(list) ? Object.keys(list) : [];
      }),
    ].includes("@itsaorg/barbarik")
  );
}

/** What a command that changes something did, in the words of a step. */
function outcome({ data, text }: CommandResult, key: string): Outcome {
  const [first = ""] = text;
  const detail = text.at(-1) ?? "";
  if (data[key] === true) {
    return { status: "done", detail };
  }
  if (first.startsWith("Would")) {
    const more = `Would make ${String(text.length - 1)} changes.`;
    return { status: "planned", detail: text.length > 2 ? more : text.join(" ") };
  }
  return { status: first === "Nothing was changed." ? "skipped" : "ready", detail };
}

/**
 * `brk setup`: gets a device and a repo ready. Without a person it only writes the files of the
 * repo. A no, or a step that fails, never stops the ones after it.
 */
export async function setup(
  context: CliContext,
  options: GlobalOptions,
  questions: Questions,
): Promise<CommandResult> {
  const root = findRepoRoot(context.cwd);
  const isRepo = existsSync(path.join(root, ".git"));
  const isPerson = context.interactive && !options.json && !context.env.CI;
  const { dryRun } = options;
  const quiet = { ...options, yes: true };
  const { confirm } = questions;
  const yes = () => Promise.resolve(true);
  const steps: SetupStep[] = [];
  const warnings: string[] = [];
  const from = (result: CommandResult, key: string): Outcome => {
    warnings.push(...(result.warnings ?? []));
    return outcome(result, key);
  };
  const step = async (id: string, act: () => Outcome | Promise<Outcome>) => {
    if (isPerson) {
      context.progress(id.charAt(0).toUpperCase() + id.slice(1));
    }
    let result: Outcome;
    try {
      result = await act();
    } catch (error) {
      result = { status: "failed", detail: error instanceof Error ? error.message : String(error) };
    }
    steps.push({ id, ...result });
  };

  const { rules, subagents } = loadConfig(root).config;
  let isNew = false;
  await step("answers", async () => {
    if (!isPerson) {
      return LATER;
    }
    const result = await deviceSetup(context, options, questions);
    isNew = result.data.saved === true;
    return from(result, "saved");
  });

  const device = isPerson ? readDevice(context.home) : null;
  const agents = AGENT_IDS.filter((id) => device?.agents[id] && rules.agents.includes(id));
  const ids = ["git", "gh", ...agents.map((id) => AGENTS[id].vkTool)];
  await step("tools", async () => {
    if (!isPerson) {
      return LATER;
    }
    if (dryRun) {
      return { status: "planned", detail: `Would install what is missing of ${ids.join(", ")}.` };
    }
    const result = await installTools(root, ids, context, options.yes ? yes : confirm);
    isNew ||= result.status === "done";
    return result;
  });
  await step("sign-ins", () => {
    if (!isPerson) {
      return LATER;
    }
    if (dryRun) {
      return { status: "planned", detail: "Would open the sign-in of each tool that needs one." };
    }
    const signIns = ids.filter((id) => id !== "git");
    // With --yes nobody has to be there, so no sign-in opens.
    return signIn(root, signIns, isNew, !options.yes, context);
  });

  const usesLocal = Object.values(subagents).some(({ models }) => models.includes("local"));
  await step("local model", async () => {
    if (!isPerson || !usesLocal) {
      return usesLocal ? LATER : { status: "ready", detail: "This repo uses no local model." };
    }
    try {
      const plan = await modelsPull(undefined, context, { ...options, dryRun: true }, confirm);
      if (!plan.text[0]?.startsWith("Would") || dryRun) {
        return from(plan, "pulled");
      }
      if (options.yes) {
        return { status: "skipped", detail: "Download one with: brk models:pull" };
      }
      return from(await modelsPull(undefined, context, options, confirm), "pulled");
    } catch (error) {
      // It is an extra. The message has the space it needs, or how to get Ollama.
      return { status: "skipped", detail: error instanceof Error ? error.message : String(error) };
    }
  });
  await step("skills", async () =>
    isPerson ? from(await hostSkills(context, options, confirm), "applied") : LATER,
  );

  await step("files", async () => {
    if (!isRepo) {
      return { status: "skipped", detail: "This folder is not a repo." };
    }
    const isKnown = usesBarbarik(root);
    if (!isKnown && !isPerson) {
      return {
        status: "skipped",
        detail: "This repo does not use Barbarik. Add it with: brk init",
      };
    }
    // Every clone needs these files, so a repo that uses Barbarik gets them without a question.
    return from(await init(context, isKnown ? quiet : options, confirm), "applied");
  });
  await step("watch", async () => {
    if (!isPerson || !isRepo) {
      return isRepo ? LATER : { status: "skipped", detail: "This folder is not a repo." };
    }
    if (options.yes && !dryRun) {
      return { status: "skipped", detail: "Only you can choose this. Run: brk watch add" };
    }
    return from(await watchAdd(undefined, context, options, confirm), "added");
  });

  await step("at login", async () => {
    const answers = isPerson ? readDevice(context.home) : null;
    if (!answers) {
      return LATER;
    }
    if (answers.watched.length === 0) {
      return { status: "skipped", detail: "No repo is watched, so there is nothing to start." };
    }
    if (isServiceOn(context)) {
      return { status: "ready", detail: "Barbarik starts at every login." };
    }
    const how = "Turn it on with: brk service on";
    if (answers.atLogin === "no") {
      return { status: "skipped", detail: `You said no before. ${how}` };
    }
    if (options.yes && !dryRun) {
      return { status: "skipped", detail: `Only you can choose this. ${how}` };
    }
    let result: CommandResult;
    try {
      result = await serviceOn(context, options, confirm);
    } catch (error) {
      // It is an extra. The message says what is missing.
      return { status: "skipped", detail: error instanceof Error ? error.message : String(error) };
    }
    if (dryRun) {
      return { status: "planned", detail: "Would start Barbarik at every login." };
    }
    if (result.data.on !== true) {
      updateDevice(context.home, (old) => ({ ...old, atLogin: "no" }));
    }
    return from(result, "on");
  });

  const files = steps.find(({ id }) => id === "files");
  const isReady = steps.every(({ status }) => status === "ready" || status === "done");
  const width = Math.max(...steps.map(({ id }) => id.length));
  return {
    data: { root, dryRun, isPerson, steps, ready: isReady },
    text: [
      ...steps.map(({ id, status, detail }) => `${MARKS[status]} ${id.padEnd(width)}  ${detail}`),
      isReady
        ? "Everything is ready."
        : "Run `brk setup` again at any time. Finished steps are skipped.",
    ],
    warnings,
    // The files are the one part that every clone needs, also in CI.
    exitCode: files?.status === "failed" ? 1 : 0,
  };
}
