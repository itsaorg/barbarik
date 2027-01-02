// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { X } from "lucide-react";
import { openJob } from "@/lib/store";
import { forgetTask, useTasks, type Task } from "@/lib/tasks";
import { Badge, type Tone } from "./ui";

const STATES: Record<Task["state"], [tone: Tone, text: string]> = {
  waiting: ["plain", "Waits"],
  running: ["busy", "Running"],
  good: ["good", "Done"],
  manual: ["warn", "Not finished"],
  bad: ["bad", "Did not work"],
};

/** What the buttons started, on every page, until the person closes it. */
export function Dock() {
  const tasks = useTasks();
  return (
    <section className="dock" aria-label="What runs" aria-live="polite">
      {tasks.map(({ key, title, state, last, line, job }) => {
        const [tone, text] = STATES[state];
        return (
          <div key={key} className="dock-item">
            <Badge tone={tone}>{text}</Badge>
            <div>
              <strong>{title}</strong>
              {last !== "" && state !== "good" && <p className="quiet">{last}</p>}
            </div>
            {job !== null && state !== "good" && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  openJob({ id: job, line, folder: "This computer" });
                }}
              >
                Details
              </button>
            )}
            {state !== "running" && (
              <button
                type="button"
                className="link"
                aria-label={`Close ${title}`}
                onClick={() => {
                  forgetTask(key);
                }}
              >
                <X aria-hidden />
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}
