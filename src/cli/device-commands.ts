// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describeCommands } from "./list-commands.js";
import { Option, type Command } from "commander";
import { deviceLimits, deviceSet, deviceSetup, deviceShow } from "../commands/device.js";
import { runCards } from "../commands/run.js";
import { log, pause, resume, serviceStatus } from "../commands/service.js";
import { scheduleAdd, scheduleList, scheduleTurn } from "../commands/schedule.js";
import { serviceOff, serviceOn } from "../commands/service-login.js";
import { setup } from "../commands/setup.js";
import { ui } from "../commands/ui.js";
import {
  updatesCheck,
  updatesInstall,
  updatesLater,
  updatesList,
  updatesSkip,
} from "../commands/updates.js";
import { watchAdd, watchList, watchRemove } from "../commands/watch.js";
import { SETTINGS } from "../device/settings.js";
import { startPage } from "../ui/thread.js";
import { withLog } from "../service/log-file.js";
import { TEMPLATES } from "../schedules/templates.js";
import type { CliContext, Runner } from "../types/index.js";
import { openAddress } from "../util/open-address.js";
import { askConfirm, questions } from "./prompts.js";

/** Adds the commands for what a person allows on this device. */
export function addDeviceCommands(program: Command, context: CliContext, run: Runner): void {
  program
    .command("setup")
    .description("Get this device and repo ready: agents, sign-ins, subagents and skills")
    .action(() => run((options) => setup(context, options, questions)));
  const device = program.command("device").description("What agents may use on this device");
  device
    .command("setup")
    .description("Ask which agents you use, and how much of them Barbarik may use")
    .option("--again", "Ask again, although there are answers")
    .action((local: { again?: boolean }) =>
      run((options) => deviceSetup(context, { ...options, ...local }, questions)),
    );
  device
    .command("show")
    .description("Show the answers")
    .action(() => run(() => deviceShow(context)));
  device
    .command("limits")
    .description("Show how much of each plan is used, and when it resets")
    .action(() => run(() => deviceLimits(context)));
  device
    .command("set")
    .description("Change one answer")
    .argument("<setting>", SETTINGS.join(", "))
    .argument("<value>", "Such as subscription, 12, 09:00-18:00, week, or off")
    .action((name: string, value: string) =>
      run((options) => deviceSet(name, value, context, options)),
    );

  program
    .command("run")
    .description("Let your agents work on the cards that are assigned to you")
    .option("--once", "Do one card, then end")
    .addOption(new Option("--background", "For brk service: write a log file").hideHelp())
    .action((local: { once?: boolean; background?: boolean }) =>
      run(async (options) => {
        const place = local.background ? withLog(context) : context;
        try {
          return await runCards({ ...options, ...local }, place, (progress) =>
            startPage(describeCommands(program), progress),
          );
        } catch (error) {
          if (local.background) {
            place.progress(`Error: ${error instanceof Error ? error.message : String(error)}`);
          }
          throw error;
        }
      }),
    );

  program
    .command("pause")
    .description("Start nothing new. The current card finishes")
    .action(() => run((options) => pause(context, options)));
  program
    .command("resume")
    .description("Let agents start again")
    .action(() => run((options) => resume(context, options)));
  program
    .command("log")
    .description("Show each run: card, agent, time and result")
    .option("--last <number>", "How many. Without it: 20")
    .action((local: { last?: string }) => run(() => log(local, context)));
  program
    .command("ui")
    .description("Open the dashboard for vk and brk in your browser")
    .option("--no-open", "Only say the address, which works once")
    .action((local: { open: boolean }) =>
      run((options) => ui(context, { ...options, ...local }, openAddress, askConfirm)),
    );
  const updates = program.command("updates").description("Newer versions of your tools and apps");
  updates
    .command("list")
    .description("Show what the last look found")
    .action(() => run(() => updatesList(context)));
  updates
    .command("check")
    .description("Look for newer versions now. It installs nothing")
    .action(() => run((options) => updatesCheck(context, options)));
  updates
    .command("install")
    .description("Install the updates that you name")
    .argument("[ids...]", "Such as git vlc")
    .option("--all", "Everything that is not skipped")
    .action((ids: string[], local: { all?: boolean }) =>
      run((options) => updatesInstall(ids, local, context, options, askConfirm)),
    );
  updates
    .command("skip")
    .description("Say nothing more about this version of a tool or app")
    .argument("<ids...>", "Such as git vlc")
    .option("--undo", "Count it again")
    .action((ids: string[], local: { undo?: boolean }) =>
      run((options) => updatesSkip(ids, local, context, options)),
    );
  updates
    .command("later")
    .description("Show no message about updates for some days")
    .option("--days <number>", "How many. Without it: 1")
    .action((local: { days?: string }) => run((options) => updatesLater(local, context, options)));

  const service = program.command("service").description("Barbarik in the background");
  service
    .command("on")
    .description("Start Barbarik at every login, and now")
    .action(() => run((options) => serviceOn(context, options, askConfirm)));
  service
    .command("off")
    .description("No longer start it, and stop it")
    .action(() => run((options) => serviceOff(context, options)));
  service
    .command("status")
    .description("Show what Barbarik does, and why something waits")
    .action(() => run(() => serviceStatus(context)));

  const watch = program.command("watch").description("Choose the repos Barbarik may work in");
  watch
    .command("add")
    .description("Let Barbarik work on your cards in a repo")
    .argument("[folder]", "Without it: the repo that you are in")
    .option("--unprotected", "Also work when main and develop take direct pushes")
    .action((folder: string | undefined, local: { unprotected?: boolean }) =>
      run((options) => watchAdd(folder, context, { ...options, ...local }, askConfirm)),
    );
  watch
    .command("remove")
    .description("Take a repo off the list")
    .argument("[repo]", "Such as acme/app. Without it: the repo that you are in")
    .action((repo?: string) => run((options) => watchRemove(repo, context, options)));
  watch
    .command("list")
    .description("Show the repos on the list")
    .action(() => run(() => watchList(context)));

  const schedule = program.command("schedule").description("Regular work of this device and repo");
  schedule
    .command("list")
    .description("Show what runs regularly, and when it ran last")
    .action(() => run(() => scheduleList(context)));
  schedule
    .command("add")
    .description("Write a schedule into .barbarik/schedules/")
    .argument("<name>", Object.keys(TEMPLATES).join(", "))
    .action((name: string) => run((options) => scheduleAdd(name, context, options)));
  for (const state of ["on", "off"]) {
    schedule
      .command(state)
      .description(`Turn schedules of this repo ${state} on this device`)
      .argument("<names...>")
      .action((names: string[]) =>
        run((options) => scheduleTurn(state === "on", names, context, options, askConfirm)),
      );
  }
}
