// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import type { CliContext, LoginService } from "../types/index.js";
import { pathFolders } from "../util/on-path.js";

const UNIT = "barbarik.service";

/** Quotes a word for systemd, where `%` and `$` mean something. */
const quote = (text: string): string =>
  `"${text.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("%", "%%")}"`;

/** A unit of systemd for one person. It needs no root. */
export function linuxService(command: string[], context: CliContext): LoginService {
  const config = context.env.XDG_CONFIG_HOME ?? path.join(context.home, ".config");
  const systemctl = (...args: string[]): string[] => ["systemctl", "--user", ...args];
  const words = command.map((word) => quote(word).replaceAll("$", "$$$$"));
  return {
    title: `the unit ${UNIT} of systemd`,
    file: path.join(config, "systemd", "user", UNIT),
    encoding: "utf8",
    text: [
      "[Unit]",
      "Description=Runs brk, which lets your agents work on your cards",
      "StartLimitIntervalSec=0",
      "",
      "[Service]",
      `ExecStart=${words.join(" ")}`,
      "WorkingDirectory=%h",
      // systemd does not read the profile of the shell, so it would not find the agents.
      `Environment=${quote(`PATH=${pathFolders(context).join(":")}`)}`,
      "Restart=always",
      "RestartSec=60",
      // Another brk run works already.
      "RestartPreventExitStatus=2",
      // Only brk hears the end. It stops its agent and tidies up.
      "KillMode=mixed",
      "TimeoutStopSec=60",
      "",
      "[Install]",
      "WantedBy=default.target",
      "",
    ].join("\n"),
    on: [systemctl("daemon-reload"), systemctl("enable", UNIT)],
    start: systemctl("restart", UNIT),
    off: [systemctl("disable", "--now", UNIT)],
    after: systemctl("daemon-reload"),
    ask: systemctl("is-enabled", "--quiet", UNIT),
  };
}
