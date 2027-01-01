// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import process from "node:process";
import { z } from "zod";
import { AGENT_IDS } from "../device/agents.js";
import { readDevice } from "../device/profile.js";
import { TOOLS } from "../device/tools.js";
import { listInstalled } from "../models/ollama.js";
import type { CliContext, CommandResult, ToolInfo, ToolState } from "../types/index.js";
import { isOnPath } from "../util/on-path.js";
import { ownVersion } from "../util/own-package.js";
import { findRepoRoot } from "../util/repo-root.js";
import { launchVk } from "../vk/call.js";
import { findVk } from "../vk/find.js";

const VERSION_MS = 20_000;
const SIGN_IN_MS = 60_000;
const MARKS = { good: "✅", problem: "❌", missing: "➖" };

const signInSchema = z.object({
  results: z.array(z.object({ id: z.string(), status: z.string() })),
});

/** Who is signed in, by the name that vk has for the tool. vk never shows what a tool answers. */
async function readSignIns(root: string, context: CliContext): Promise<Map<string, string>> {
  const ids = TOOLS.filter(({ hasSignIn }) => hasSignIn).map(({ vkTool }) => vkTool);
  const args = ["machine", "signin", ...ids, "--check"];
  const { data } = await launchVk(root, args, signInSchema, context, {
    ...{ timeoutMs: SIGN_IN_MS, allowPartial: true },
  });
  return new Map(data.results.map(({ id, status }) => [id, status]));
}

/** What a tool says about its own version, or null. */
async function readVersion({ command }: ToolInfo, context: CliContext): Promise<string | null> {
  const { stdout } = await context.launch(command, ["--version"], context.home, {
    timeoutMs: VERSION_MS,
  });
  return /\d+(?:\.\d+)+/.exec(stdout)?.[0] ?? null;
}

const isAnswering = (context: CliContext): Promise<boolean> =>
  listInstalled(context).then(
    () => true,
    () => false,
  );

/** Looks at one tool. Only what is needed, or what the person allowed, can be a problem. */
async function lookAt(
  tool: ToolInfo,
  isUsed: boolean,
  signIns: Promise<Map<string, string> | null>,
  context: CliContext,
): Promise<ToolState> {
  const { id, title, about, vkTool, hasSignIn } = tool;
  const version = await readVersion(tool, context);
  const isInstalled = version !== null || isOnPath(tool.command, context);
  const install = `vk machine install ${vkTool}`;
  const common = { id, title, about, vkTool, version, isInstalled, isUsed };
  if (!isInstalled) {
    return {
      ...{ ...common, signedIn: null, fix: install },
      state: isUsed ? "problem" : "missing",
      detail: isUsed ? "Not installed" : "Not installed, and nothing needs it",
    };
  }
  const answer = hasSignIn ? (await signIns)?.get(vkTool) : undefined;
  const signedIn = answer === "signed-in" ? true : answer === "signed-out" ? false : null;
  const problem = (detail: string, fix: string): ToolState => ({
    ...{ ...common, signedIn, state: "problem", detail, fix },
  });
  if (version === null) {
    return problem("It does not say its version", install);
  }
  if (signedIn === false) {
    return problem("Not signed in", `vk machine signin ${vkTool}`);
  }
  if (id === "ollama" && !(await isAnswering(context))) {
    return problem("Installed, but it does not run", "ollama serve");
  }
  const detail = signedIn ? "Signed in" : hasSignIn ? "Cannot tell if it is signed in" : "Ready";
  return { ...common, signedIn, state: "good", detail, fix: null };
}

/** `brk tools`: every tool of vk and brk, its version and its sign-in. It changes nothing. */
export async function tools(context: CliContext): Promise<CommandResult> {
  const root = findRepoRoot(context.cwd);
  const allowed = readDevice(context.home)?.agents ?? {};
  const warnings: string[] = [];
  const signIns = readSignIns(root, context).catch((error: unknown) => {
    warnings.push(error instanceof Error ? error.message : String(error));
    return null;
  });
  const isUsed = ({ id, isNeeded }: ToolInfo): boolean =>
    isNeeded || AGENT_IDS.some((agent) => agent === id && allowed[agent] !== undefined);
  const others = await Promise.all(
    TOOLS.map((tool) => lookAt(tool, isUsed(tool), signIns, context)),
  );
  const own = (id: string, title: string, about: string, vkTool: string | null, version: string) =>
    ({
      ...{ id, title, about, vkTool, version, isInstalled: true, isUsed: true },
      ...{ signedIn: null, state: "good", detail: "Ready", fix: null },
    }) satisfies ToolState;
  const all: ToolState[] = [
    own("vk", "Vishwakarma", "Git, GitHub and releases", null, findVk(root, context).version),
    own("brk", "Barbarik", "Decides which agent does which card", "barbarik", ownVersion()),
    own("node", "Node.js", "Runs vk and brk", "node", process.versions.node),
    ...others,
  ];
  const width = Math.max(...all.map(({ title }) => title.length));
  return {
    data: { tools: all },
    text: all.map(
      ({ title, version, state, detail, fix }) =>
        `${MARKS[state]} ${title.padEnd(width)}  ${(version ?? "").padEnd(10)}  ${detail}${state === "problem" && fix ? `. Run: ${fix}` : ""}`,
    ),
    warnings,
  };
}
