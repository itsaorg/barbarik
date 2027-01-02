// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import type { CliContext } from "../types/index.js";

const SHOW_MS = 20_000;

/** The texts come as variables, so that nothing in them can be a command. */
const TOAST = [
  "$m = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]",
  "$x = $m::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)",
  "$t = $x.GetElementsByTagName('text')",
  "$null = $t.Item(0).AppendChild($x.CreateTextNode($env:BRK_TITLE))",
  "$null = $t.Item(1).AppendChild($x.CreateTextNode($env:BRK_TEXT))",
  // Windows only shows messages of an app that it knows, and PowerShell is one.
  "$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'",
  "$m::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($x))",
].join("; ");

/** Shows a message of the system. Without a desktop nothing happens, and that is no problem. */
export function notify(title: string, text: string, context: CliContext): void {
  const { platform, home } = context;
  const name = `Barbarik: ${title}`;
  context.progress(`${title}. ${text}`);
  const env = { BRK_TITLE: name, BRK_TEXT: text };
  if (platform === "win32") {
    const root = context.env.SystemRoot ?? "C:\\Windows";
    const program = path.win32.join(
      ...([root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"] as const),
    );
    const args = ["-NoProfile", "-NonInteractive", "-Command", TOAST];
    context.exec(program, args, home, { timeoutMs: SHOW_MS, env });
  } else if (platform === "darwin") {
    const script =
      'display notification (system attribute "BRK_TEXT") with title (system attribute "BRK_TITLE")';
    context.exec("osascript", ["-e", script], home, { timeoutMs: SHOW_MS, env });
  } else {
    context.exec("notify-send", ["--", name, text], home, { timeoutMs: SHOW_MS });
  }
}
