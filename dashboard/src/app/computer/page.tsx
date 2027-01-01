// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { showBytes } from "@/lib/format";
import { useAnswer } from "@/lib/questions";
import { askAgain, openCommand, usePanel } from "@/lib/store";
import type { Check, Hardware } from "@/lib/types";
import { Checks } from "@/components/checks";
import { LoadChart } from "@/components/load-chart";
import { Meter, PageHead, Panel, Waiting } from "@/components/ui";

const ACTIONS = [
  { title: "Install tools", tool: "vk", name: "machine install", about: "Everything missing" },
  { title: "Update tools", tool: "vk", name: "machine update", about: "To the newest versions" },
  { title: "Sign in", tool: "vk", name: "machine signin", about: "To GitHub and your agents" },
  { title: "Create an SSH key", tool: "vk", name: "machine ssh", about: "And sign your commits" },
  { title: "Set up again", tool: "brk", name: "setup", about: "Every step, one by one" },
] as const;

export default function Computer() {
  const system = usePanel((panel) => panel.state?.system);
  const { data, problem } = useAnswer<{ checks: Check[]; hardware: Hardware }>("vk", "doctor");
  const hardware = data?.hardware;
  return (
    <>
      <PageHead title="This computer" about="Its parts, its space, and what needs a repair.">
        <button type="button" className="plain" onClick={askAgain}>
          Check again
        </button>
      </PageHead>
      <div className="action-grid">
        {ACTIONS.map(({ title, tool, name, about }) => (
          <button
            key={title}
            type="button"
            className="action"
            onClick={() => {
              openCommand(tool, name);
            }}
          >
            <strong>{title}</strong>
            <span>{about}</span>
          </button>
        ))}
      </div>
      <div className="grid">
        <Panel title="Right now" wide>
          <LoadChart />
        </Panel>
        <Panel title="Space">
          <div className="meters">
            {system?.disks.map(({ mount, total, free }) => (
              <Meter
                key={mount}
                label={mount}
                value={total - free}
                max={total}
                detail={`${showBytes(free)} free of ${showBytes(total)}`}
                tone={free / total < 0.05 ? "bad" : free / total < 0.15 ? "warn" : "plain"}
              />
            ))}
          </div>
        </Panel>
        <Panel title="Checks" wide>
          {data ? <Checks checks={data.checks} /> : <Waiting problem={problem} />}
        </Panel>
        <Panel title="Parts">
          {hardware ? (
            <dl className="facts">
              <div>
                <dt>Processor</dt>
                <dd>
                  {hardware.cpu.model}, {hardware.cpu.threads} threads
                </dd>
              </div>
              <div>
                <dt>Memory</dt>
                <dd>{showBytes(hardware.ramBytes)}</dd>
              </div>
              {hardware.gpus.map(({ name, vramBytes }) => (
                <div key={name}>
                  <dt>Graphics</dt>
                  <dd>
                    {name}
                    {vramBytes === null ? "" : `, ${showBytes(vramBytes)}`}
                  </dd>
                </div>
              ))}
              <div>
                <dt>Local models</dt>
                <dd>
                  {hardware.modelTier > 0
                    ? `Up to ${String(hardware.modelTier)} GB of video memory`
                    : "No usable graphics card"}
                </dd>
              </div>
            </dl>
          ) : (
            <Waiting problem={problem} />
          )}
        </Panel>
      </div>
    </>
  );
}
