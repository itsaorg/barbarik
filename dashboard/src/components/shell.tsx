// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AppWindow,
  Bot,
  Cpu,
  KanbanSquare,
  LayoutDashboard,
  Moon,
  Pause,
  Play,
  RefreshCw,
  Settings,
  Sun,
  TerminalSquare,
  Wrench,
} from "lucide-react";
import { baseName } from "@/lib/format";
import { chooseFolder, openCommand, setPaused, start, usePanel } from "@/lib/store";
import { CommandSheet } from "./command-sheet";
import { Dock } from "./dock";
import { Badge, type Tone } from "./ui";

const PAGES = [
  { href: "/", title: "Overview", Icon: LayoutDashboard },
  { href: "/work/", title: "Work", Icon: KanbanSquare },
  { href: "/agents/", title: "Agents", Icon: Bot },
  { href: "/tools/", title: "Tools", Icon: Wrench },
  { href: "/apps/", title: "Apps", Icon: AppWindow },
  { href: "/updates/", title: "Updates", Icon: RefreshCw },
  { href: "/computer/", title: "This computer", Icon: Cpu },
  { href: "/commands/", title: "Commands", Icon: TerminalSquare },
  { href: "/settings/", title: "Settings", Icon: Settings },
] as const;

const THEME = "theme";

function setTheme(theme: string): void {
  document.documentElement.style.colorScheme = theme;
  localStorage.setItem(THEME, theme);
}

function toggleTheme(): void {
  const isDark =
    getComputedStyle(document.documentElement).colorScheme === "dark" ||
    (!localStorage.getItem(THEME) && matchMedia("(prefers-color-scheme: dark)").matches);
  setTheme(isDark ? "light" : "dark");
}

/** The three arrows of Barbarik. */
const Mark = () => (
  <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
    <path d="M16 27V5m-5 5 5-5 5 5M7 27V13m-4 4 4-4 4 4M25 27V13m-4 4 4-4 4 4" />
  </svg>
);

function FolderChoice() {
  const folder = usePanel((panel) => panel.folder);
  const state = usePanel((panel) => panel.state);
  return (
    <label className="folder">
      <span>Folder</span>
      <select
        value={folder}
        title={folder}
        onChange={({ currentTarget }) => {
          chooseFolder(currentTarget.value);
        }}
      >
        {(state?.folders ?? []).map((one) => (
          <option key={one} value={one}>
            {state?.watched.find((entry) => entry.folder === one)?.repo ?? baseName(one)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Whether the agents work, wait or are off, on every page. */
function AgentSwitch() {
  const status = usePanel((panel) => panel.state?.status);
  if (!status) {
    return null;
  }
  const { running, now, pausedSince } = status;
  const [tone, text]: [Tone, string] =
    pausedSince !== null
      ? ["warn", "Agents paused"]
      : !running
        ? ["plain", "Agents are off"]
        : now?.card
          ? ["busy", `Working on ${now.card}`]
          : ["good", "Agents wait for a card"];
  return (
    <div className="switch">
      <Badge tone={tone}>{text}</Badge>
      {running || pausedSince !== null ? (
        <button
          type="button"
          onClick={() => {
            void setPaused(pausedSince === null);
          }}
        >
          {pausedSince === null ? <Pause aria-hidden /> : <Play aria-hidden />}
          {pausedSince === null ? "Pause" : "Resume"}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            openCommand("brk", "service on");
          }}
        >
          <Play aria-hidden /> Start
        </button>
      )}
    </div>
  );
}

/** The frame around every page: where to go, which folder, and the state of the agents. */
export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const problem = usePanel((panel) => panel.problem);
  const isOld = usePanel((panel) => panel.state?.isOld ?? false);
  const updates = usePanel((panel) =>
    panel.state
      ? panel.state.updates.updates.filter(
          ({ id, latest }) => panel.state?.updates.skipped[id] !== latest,
        ).length
      : 0,
  );
  useEffect(() => {
    const theme = localStorage.getItem(THEME);
    if (theme === "light" || theme === "dark") {
      setTheme(theme);
    }
    void start();
  }, []);
  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to the page
      </a>
      <aside className="side">
        <Link className="brand" href="/">
          <Mark />
          <span>
            <strong>Barbarik</strong>
            <small>and Vishwakarma</small>
          </span>
        </Link>
        <nav aria-label="Pages">
          {PAGES.map(({ href, title, Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={
                (href === "/" ? path === href : path.startsWith(href)) ? "page" : undefined
              }
            >
              <Icon aria-hidden />
              <span>{title}</span>
              {href === "/updates/" && updates > 0 && (
                <b className="count" aria-label={`${String(updates)} ready`}>
                  {updates}
                </b>
              )}
            </Link>
          ))}
        </nav>
        <button type="button" className="theme" onClick={toggleTheme}>
          <Sun className="in-dark" aria-hidden />
          <Moon className="in-light" aria-hidden />
          <span>Light or dark</span>
        </button>
      </aside>
      <div className="body">
        <div className="top">
          <FolderChoice />
          <AgentSwitch />
        </div>
        {problem !== "" && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        {isOld && (
          <p className="problem" role="alert">
            brk has a new version. It starts again by itself once no agent is at work. Then open
            this page again with: brk ui
          </p>
        )}
        <main id="main">{children}</main>
      </div>
      <Dock />
      <CommandSheet />
    </div>
  );
}
