// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { runTask, useTaskOf } from "@/lib/tasks";
import type { PanelState } from "@/lib/types";
import { Setting, Switch } from "./setting";

const TIMES = [
  ["day", "Every day"],
  ["week", "Every week"],
  ["month", "Every month"],
  ["off", "Never"],
] as const;

/** Changes one answer of `brk device`, at once. */
export const setDevice = (title: string, setting: string, value: string): void => {
  void runTask({
    ...{ title, ids: [`set:${setting}`], tool: "brk", name: "device set" },
    values: { setting: [setting], value: [value] },
  });
};

/** Whether Barbarik starts with the computer, and how often it looks for updates. */
export function ScheduleChoice({ state: { status, device } }: { state: PanelState }) {
  const isBusy = useTaskOf("set:service") !== undefined;
  return (
    <div className="settings">
      <Setting
        title="Start at the login"
        about="Barbarik then runs in the background, without a window. It serves this page, looks for updates, and your agents work if you allowed some. When you turn it off, this page ends too. Get it back with: brk ui"
      >
        <Switch
          label="Start at the login"
          isOn={status.atLogin}
          isBusy={isBusy}
          onChange={(isOn) => {
            void runTask({
              title: isOn ? "Start at every login" : "No longer start at the login",
              ...{ ids: ["set:service"], tool: "brk" },
              name: isOn ? "service on" : "service off",
            });
          }}
        />
      </Setting>
      <Setting
        title="Look for updates"
        about="Also at every login. You get a message of the system, and choose here what to install."
      >
        <select
          aria-label="Look for updates"
          value={device.updates}
          onChange={({ currentTarget }) => {
            setDevice("Change when to look", "updates", currentTarget.value);
          }}
        >
          {TIMES.map(([value, title]) => (
            <option key={value} value={value}>
              {title}
            </option>
          ))}
        </select>
      </Setting>
    </div>
  );
}
