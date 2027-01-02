// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { AGENT_NAMES } from "@/lib/agents";
import { openCommand, setPaused, usePanel } from "@/lib/store";
import { runTask, useTaskOf } from "@/lib/tasks";
import type { AgentId, PanelState } from "@/lib/types";
import { ScheduleChoice, setDevice } from "@/components/schedule-choice";
import { NumberField, Setting, Switch } from "@/components/setting";
import { SureButton } from "@/components/sure-button";
import { Empty, PageHead, Panel, Waiting } from "@/components/ui";

const PLANS = [
  ["subscription", "With a subscription"],
  ["api", "By use, with an API key"],
  ["free", "The free plan"],
] as const;
const LIMITS = [
  {
    title: "Minutes for each run",
    key: "minutesPerRun",
    setting: "minutes",
    about: "A run that takes longer is stopped.",
    min: 5,
    max: 720,
  },
  {
    title: "Turns for each run",
    key: "turnsPerRun",
    setting: "turns",
    about: "How many steps an agent may take.",
    min: 5,
    max: 2000,
  },
  {
    title: "Agents at once",
    key: "atOnce",
    setting: "at-once",
    about: "More of them use up your plan faster.",
    min: 1,
    max: 8,
  },
] as const;
const HOURS = [
  ["any", "Any time"],
  ["09:00-18:00", "During the day, 09:00 to 18:00"],
  ["18:00-09:00", "Evening and night, 18:00 to 09:00"],
] as const;

function Agent({ id, device }: { id: AgentId; device: PanelState["device"] }) {
  const name = AGENT_NAMES[id];
  const agent = device.agents[id];
  const isBusy = useTaskOf(`set:${id}`) !== undefined;
  return (
    <Setting title={name} about={agent ? "Agents may use it here." : "Nothing starts it."}>
      {agent && (
        <>
          <select
            aria-label={`How you pay for ${name}`}
            value={agent.plan}
            onChange={({ currentTarget }) => {
              setDevice(`Change the plan of ${name}`, id, currentTarget.value);
            }}
          >
            {PLANS.map(([value, title]) => (
              <option key={value} value={value}>
                {title}
              </option>
            ))}
          </select>
          <label className="unit">
            <NumberField
              label={`Runs a day for ${name}`}
              value={agent.runsPerDay}
              min={1}
              max={500}
              onSave={(value) => {
                setDevice(`${name}: ${String(value)} runs a day`, `${id}.runs`, String(value));
              }}
            />
            runs a day
          </label>
        </>
      )}
      <Switch
        label={`Let agents use ${name}`}
        isOn={agent !== undefined}
        isBusy={isBusy}
        onChange={(isOn) => {
          setDevice(
            isOn ? `Allow ${name}` : `No longer use ${name}`,
            id,
            isOn ? "subscription" : "off",
          );
        }}
      />
    </Setting>
  );
}

function Repos({ watched }: Pick<PanelState, "watched">) {
  return (
    <>
      {watched.length === 0 && (
        <Empty>No repo is watched, so no agent takes a card by itself.</Empty>
      )}
      <div className="settings">
        {watched.map(({ repo, folder }) => (
          <Setting key={repo} title={repo} about={folder}>
            <SureButton
              className="plain"
              question="Yes, stop watching"
              label={`Stop watching ${repo}`}
              onSure={() => {
                void runTask({
                  ...{ title: `Stop watching ${repo}`, tool: "brk", name: "watch remove" },
                  values: { repo: [repo] },
                });
              }}
            >
              Stop watching
            </SureButton>
          </Setting>
        ))}
      </div>
      <p className="buttons">
        <button
          type="button"
          className="plain"
          onClick={() => {
            openCommand("brk", "watch add");
          }}
        >
          Watch a repo
        </button>
      </p>
    </>
  );
}

export default function Settings() {
  const state = usePanel((panel) => panel.state);
  if (!state) {
    return <Waiting problem="" />;
  }
  const { device, status, watched } = state;
  const hours = device.hours ?? "any";
  return (
    <>
      <PageHead
        title="Settings"
        about="What Barbarik may do on this computer. A change counts at once."
      />
      <Panel title="In the background">
        <ScheduleChoice state={state} />
      </Panel>
      <Panel title="Agents">
        <div className="settings">
          <Setting title="Let agents start" about="Off means that the current card still finishes.">
            <Switch
              label="Let agents start"
              isOn={status.pausedSince === null}
              onChange={(isOn) => {
                void setPaused(!isOn);
              }}
            />
          </Setting>
          <Agent id="claude" device={device} />
          <Agent id="antigravity" device={device} />
          <Setting title="Hours of the day" about="Agents start only then.">
            <select
              aria-label="Hours of the day"
              value={hours}
              onChange={({ currentTarget }) => {
                setDevice("Change the hours", "hours", currentTarget.value);
              }}
            >
              {HOURS.map(([value, title]) => (
                <option key={value} value={value}>
                  {title}
                </option>
              ))}
              {!HOURS.some(([value]) => value === hours) && <option value={hours}>{hours}</option>}
            </select>
          </Setting>
          {LIMITS.map(({ title, about, key, setting, min, max }) => (
            <Setting key={key} title={title} about={about}>
              <NumberField
                label={title}
                value={device.limits[key]}
                min={min}
                max={max}
                onSave={(value) => {
                  setDevice(`${title}: ${String(value)}`, setting, String(value));
                }}
              />
            </Setting>
          ))}
        </div>
      </Panel>
      <Panel title="Watched repos">
        <Repos watched={watched} />
      </Panel>
    </>
  );
}
