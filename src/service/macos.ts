// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import process from "node:process";
import type { CliContext, LoginService } from "../types/index.js";
import { pathFolders } from "../util/on-path.js";
import { escapeXml } from "./escape-xml.js";

const LABEL = "com.itsaorg.barbarik";

/** A launch agent of one person. Nobody has tried this on a Mac yet. */
export function macosService(command: string[], context: CliContext): LoginService {
  const file = path.join(context.home, "Library", "LaunchAgents", `${LABEL}.plist`);
  const domain = `gui/${String(process.getuid?.() ?? 0)}`;
  const text = (value: string): string => `<string>${escapeXml(value)}</string>`;
  return {
    ...{ title: `the launch agent ${LABEL}`, file, encoding: "utf8" },
    text: [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0">',
      "<dict>",
      `  <key>Label</key>${text(LABEL)}`,
      "  <key>ProgramArguments</key>",
      `  <array>${command.map(text).join("")}</array>`,
      `  <key>WorkingDirectory</key>${text(context.home)}`,
      "  <key>EnvironmentVariables</key>",
      `  <dict><key>PATH</key>${text(pathFolders(context).join(":"))}</dict>`,
      "  <key>RunAtLoad</key><true/>",
      "  <key>KeepAlive</key><true/>",
      "  <key>ThrottleInterval</key><integer>60</integer>",
      "  <key>ExitTimeOut</key><integer>60</integer>",
      "</dict>",
      "</plist>",
      "",
    ].join("\n"),
    on: [["launchctl", "bootstrap", domain, file]],
    start: null,
    off: [["launchctl", "bootout", `${domain}/${LABEL}`]],
    ask: ["launchctl", "print", `${domain}/${LABEL}`],
  };
}
