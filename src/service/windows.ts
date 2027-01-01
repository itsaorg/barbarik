// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from "node:crypto";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { BRK_FOLDER } from "../config/files.js";
import type { CliContext, LoginService } from "../types/index.js";
import { escapeXml } from "./escape-xml.js";

/** The user of the task. A name can be ambiguous, and its number is not. */
function userId(context: CliContext): string {
  const root = context.env.SystemRoot ?? "C:\\Windows";
  const program = path.win32.join(root, "System32", "whoami.exe");
  const { stdout } = context.exec(program, ["/user", "/fo", "csv", "/nh"], context.home);
  const id = /"(S-[\d-]+)"/.exec(stdout)?.[1];
  if (!id) {
    throw new CliError("Windows did not say who is signed in, so no task can be made.");
  }
  return id;
}

/**
 * A task of the Task Scheduler, which a person may make for themselves. It starts at the login,
 * and looks every ten minutes whether Barbarik still runs. `conhost --headless` opens no window.
 */
export function windowsService([node, ...args]: string[], context: CliContext): LoginService {
  // Everybody on the computer shares one list of tasks.
  const mark = createHash("sha256").update(context.home.toLowerCase()).digest("hex").slice(0, 8);
  const name = `Barbarik ${mark}`;
  const file = path.join(context.home, BRK_FOLDER, "service.xml");
  const user = userId(context);
  const quoted = [node ?? "", ...args].map((part) => `"${part}"`).join(" ");
  const write = (login: string): string =>
    `\uFEFF${[
      '<?xml version="1.0" encoding="UTF-16"?>',
      '<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">',
      "  <RegistrationInfo>",
      "    <Description>Runs brk, which lets your agents work on your cards. Remove it with: brk service off</Description>",
      "  </RegistrationInfo>",
      "  <Triggers>",
      ...(login ? [login] : []),
      "    <TimeTrigger>",
      "      <StartBoundary>2026-01-01T00:00:00</StartBoundary>",
      "      <Repetition><Interval>PT10M</Interval></Repetition>",
      "    </TimeTrigger>",
      "  </Triggers>",
      "  <Principals>",
      '    <Principal id="Author">',
      `      <UserId>${user}</UserId>`,
      "      <LogonType>InteractiveToken</LogonType>",
      "      <RunLevel>LeastPrivilege</RunLevel>",
      "    </Principal>",
      "  </Principals>",
      "  <Settings>",
      "    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>",
      "    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>",
      "    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>",
      "    <StartWhenAvailable>true</StartWhenAvailable>",
      "    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>",
      "  </Settings>",
      '  <Actions Context="Author">',
      "    <Exec>",
      "      <Command>conhost.exe</Command>",
      `      <Arguments>${escapeXml(`--headless ${quoted}`)}</Arguments>`,
      `      <WorkingDirectory>${escapeXml(context.home)}</WorkingDirectory>`,
      "    </Exec>",
      "  </Actions>",
      "</Task>",
      "",
    ].join("\r\n")}`;
  return {
    ...{ title: `the task "${name}" in the Task Scheduler`, file, encoding: "utf16le" },
    text: write(`    <LogonTrigger><UserId>${user}</UserId></LogonTrigger>`),
    // Some companies allow no task at the login. Then it starts up to ten minutes later.
    otherText: write(""),
    on: [["schtasks", "/create", "/tn", name, "/xml", file, "/f"]],
    start: ["schtasks", "/run", "/tn", name],
    off: [["schtasks", "/delete", "/tn", name, "/f"]],
    ask: ["schtasks", "/query", "/tn", name],
  };
}
