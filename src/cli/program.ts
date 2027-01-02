// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { Command, CommanderError } from "commander";
import { hostSkills } from "../commands/host-skills.js";
import { hostSetup } from "../commands/host.js";
import { workspaceBootstrap, workspaceStatus } from "../commands/workspace.js";
import { initConfig, validateConfig } from "../commands/config.js";
import { claim } from "../commands/claim.js";
import { diff } from "../commands/diff.js";
import { dispatch } from "../commands/dispatch.js";
import { info } from "../commands/info.js";
import { init } from "../commands/init.js";
import { modelsBench, modelsList, modelsPrune, modelsPull } from "../commands/models.js";
import { next } from "../commands/next.js";
import { proAdd, proRemove, proUpdate } from "../commands/pro.js";
import { route, scout } from "../commands/route.js";
import { rules } from "../commands/rules.js";
import { tools } from "../commands/tools.js";
import { buildJsonSchema } from "../config/schema.js";
import type { CliContext, CommandResult, GlobalOptions, Runner, Who } from "../types/index.js";
import { createReporter } from "../output/reporter.js";
import { ownVersion } from "../util/own-package.js";
import { CliError } from "./cli-error.js";
import { addDeviceCommands } from "./device-commands.js";
import { ExitCode } from "./exit-code.js";
import { listCommands } from "./list-commands.js";
import { askConfirm, pickCommand } from "./prompts.js";

/** Prints a result: one JSON object on stdout with `--json`, plain lines otherwise. */
function print(context: CliContext, options: GlobalOptions, result: CommandResult): void {
  const warnings = result.warnings ?? [];
  for (const warning of warnings) {
    context.stderr(`Warning: ${warning}\n`);
  }
  context.stdout(
    options.json
      ? `${JSON.stringify({ ok: !result.exitCode, ...result.data, warnings })}\n`
      : `${result.text.join("\n")}\n`,
  );
}

/** Builds the command tree. `exitCode` gives the code of the command that ran. */
export function createProgram(base: CliContext): {
  program: Command;
  exitCode: () => number;
  finish: (exitCode: number) => void;
} {
  const program = new Command("brk");
  let exitCode: number = ExitCode.success;
  let name = "";
  const { context, start, finish } = createReporter(base, () => program.opts<GlobalOptions>());
  program.hook("preAction", (_program, command) => {
    const names: string[] = [];
    for (let at = command; at.parent; at = at.parent) {
      names.unshift(at.name());
    }
    name = names.join(" ");
  });
  const run: Runner = async (action) => {
    const options = program.opts<GlobalOptions>();
    start(name);
    const result = await action(options);
    print(context, options, result);
    exitCode = result.exitCode ?? ExitCode.success;
  };

  program
    .description("Run coding agents on the cards of a GitHub Project, with vk doing the DevOps.")
    .version(ownVersion(), "-v, --version", "Show the version")
    .option("-y, --yes", "Take every default and ask nothing", false)
    .option("--json", "Print one JSON object on stdout and send logs to stderr", false)
    .option("--dry-run", "Show what would change and change nothing", false)
    .option("--verbose", "Show every program that runs, with its time and output", false)
    .option("--quiet", "Show only the result, without steps", false)
    .exitOverride()
    .configureOutput({ writeOut: context.stdout, writeErr: context.stderr });

  program
    .command("info")
    .description("Show the repo, its config and the vk it uses")
    .action(() => run(() => info(context)));

  program
    .command("tools")
    .description("Show every tool, its version and whether it is signed in")
    .action(() => run(() => tools(context)));

  program
    .command("commands")
    .description("List every command. With --json also its arguments and options, for programs")
    .action(() => run(() => listCommands(program)));

  program
    .command("rules")
    .description("Show what agents may do here, and which files need a person")
    .argument("[files...]", "Files to look up")
    .action((files: string[]) => run(() => rules(files, context)));

  program
    .command("init")
    .description("Write the subagents and skills for Claude Code and Antigravity")
    .option("--check", "Change nothing, and fail when something is missing or old")
    .action((local: { check?: boolean }) =>
      run((options) => init(context, { ...options, ...local }, askConfirm)),
    );

  program
    .command("diff")
    .description("Write the changes of this branch to a file for parikshak")
    .option("--base <ref>", "Compare with this branch or commit instead of develop")
    .action((local: { base?: string }) =>
      run((options) => diff(context, { ...options, ...local })),
    );

  program
    .command("next")
    .description("Show the ready cards that an agent can take")
    .option("--agent <id>", "Leave out the cards of other agents, for example claude")
    .option("--role <role>", "Leave out the cards of other roles, for example shilpi")
    .option("--all", "Show the cards of every repo on the board")
    .option("--watch", "Wait until there is a card")
    .option("--timeout <minutes>", "Stop waiting after this time")
    .action((local: Parameters<typeof next>[0]) => run(() => next(local, context)));

  program
    .command("claim")
    .description("Claim a card, so that no other agent works on it")
    .argument("<number>", "The number of the card")
    .requiredOption("--agent <id>", "Who claims it, for example claude")
    .option("--role <role>", "The subagent that does it. Without it: the role on the card")
    .action((card: string, who: Who & { agent: string }) =>
      run((options) => claim(card, who, options, context)),
    );

  program
    .command("dispatch")
    .description("Claim a card and open its worktree")
    .argument("[number]", "The number of the card. Without it: the first one that fits")
    .requiredOption("--agent <id>", "Who claims it, for example claude")
    .option("--role <role>", "The subagent that does it. Without it: the role on the card")
    .action((card: string | undefined, who: Who & { agent: string }) =>
      run((options) => dispatch(card, who, options, context)),
    );

  program
    .command("route")
    .description("Say which model a subagent uses for a task on this machine, and why")
    .argument("<subagent>", "chari, shilpi, parikshak or sutradhar")
    .option("--file <path...>", "The files that the task needs")
    .option("--base <ref>", "For parikshak: compare with this branch instead of develop")
    .action((subagent: string, local: { file?: string[]; base?: string }) =>
      run(() => route(subagent, local, context)),
    );

  program
    .command("scout")
    .description("Let a local model answer a question about this repo, without the cloud")
    .argument("<question>", "What you want to find, in quotes")
    .action((question: string) => run(() => scout(question, context)));

  program
    .command("models:list")
    .description("Show the local models that fit this machine, and the ones in use")
    .action(() => run(() => modelsList(context)));

  program
    .command("models:pull")
    .description("Download a local model that fits this machine")
    .argument("[model]", "Such as qwen3:4b. Without it: the best one for chari")
    .action((model?: string) => run((options) => modelsPull(model, context, options, askConfirm)));

  program
    .command("models:bench")
    .description("Measure the speed and tool calling of installed models, and pick one for chari")
    .argument("[model]", "Only this model. Without it: every installed one for chari")
    .action((model?: string) => run((options) => modelsBench(model, context, options)));

  program
    .command("models:prune")
    .description("Delete the local models that Barbarik downloaded and nobody uses")
    .argument("[models...]", "Delete these instead, whoever downloaded them")
    .action((models: string[]) =>
      run((options) => modelsPrune(models, context, options, askConfirm)),
    );

  program
    .command("ws:bootstrap")
    .description("Clone the repos of a list that are missing in this folder")
    .option("--from <list>", "A file or an https address. Needed the first time")
    .action((local: { from?: string }) =>
      run((options) => workspaceBootstrap(context, { ...options, ...local }, askConfirm)),
    );

  program
    .command("ws:status")
    .description("Show the branch, uncommitted work and distance from GitHub of each repo")
    .option("--fetch", "Ask GitHub first. Branches and files stay as they are")
    .action((local: { fetch?: boolean }) =>
      run((options) => workspaceStatus(context, { ...options, ...local })),
    );

  const pro = program.command("pro").description("Add packs of skills and subagents from GitHub");
  pro
    .command("add")
    .description("Install a pack from a repo that your GitHub sign-in can read")
    .argument("<repo>", "Such as acme/brk-pack")
    .action((repo: string) => run((options) => proAdd(repo, context, options, askConfirm)));
  pro
    .command("update")
    .description("Get the newest version of a pack")
    .argument("[repo]", "Without it: every pack here")
    .action((repo?: string) => run((options) => proUpdate(repo, context, options, askConfirm)));
  pro
    .command("remove")
    .description("Delete the files of a pack")
    .argument("<repo>", "Such as acme/brk-pack")
    .action((repo: string) => run((options) => proRemove(repo, context, options, askConfirm)));

  const host = program.command("host").description("Set up this machine");
  host
    .command("setup")
    .description("Let vk install the tools of this machine")
    .argument("[tools...]", "Tool ids of vk. Without any: its base set")
    .option("--profile <name>", "base, or full for every tool")
    .action((tools: string[], local: { profile?: string }) =>
      run((options) => hostSetup(tools, context, { ...options, ...local }, askConfirm)),
    );

  host
    .command("skills")
    .description("Install /brk-new, /brk-add and /brk-status for every folder")
    .action(() => run((options) => hostSkills(context, options, askConfirm)));

  addDeviceCommands(program, context, run);

  const config = program.command("config").description("Create or check brk.json");
  config
    .command("init")
    .description("Write a first .barbarik/brk.json")
    .action(() => run((options) => initConfig(context, options, askConfirm)));
  config
    .command("validate")
    .description("Check the config of this repo")
    .action(() => run(() => validateConfig(context)));
  config
    .command("schema")
    .description("Print the JSON Schema of brk.json")
    .action(() => {
      context.stdout(`${JSON.stringify(buildJsonSchema(), null, 2)}\n`);
    });
  return { program, exitCode: () => exitCode, finish };
}

/** Reports a failure and returns its exit code. */
function fail(context: CliContext, json: boolean, error: unknown): number {
  const exitCode = error instanceof CliError ? error.exitCode : ExitCode.error;
  const message = error instanceof Error ? error.message : String(error);
  // Commander has already written its own message to stderr.
  if (!(error instanceof CommanderError)) {
    context.stderr(`Error: ${message}\n`);
  }
  if (json) {
    context.stdout(`${JSON.stringify({ ok: false, error: { message, exitCode } })}\n`);
  }
  return exitCode;
}

/** Runs the CLI with the arguments after `brk` and returns the exit code. */
export async function runCli(args: string[], context: CliContext): Promise<number> {
  const { program, exitCode, finish } = createProgram(context);
  try {
    let argv = args;
    if (argv.length === 0) {
      if (!context.interactive) {
        program.outputHelp();
        return ExitCode.success;
      }
      argv = await pickCommand();
    }
    // -V is how it was called before.
    await program.parseAsync(argv[0] === "-V" ? ["--version"] : argv, { from: "user" });
    finish(exitCode());
    return exitCode();
  } catch (error) {
    if (error instanceof CommanderError && error.exitCode === 0) {
      return ExitCode.success;
    }
    const code = fail(context, args.includes("--json"), error);
    finish(code);
    return code;
  }
}
