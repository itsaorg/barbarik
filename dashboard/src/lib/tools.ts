// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { CommandInfo, ToolName } from "./types";

/** A button of a tool: the words on it, the command, and what its form starts with. */
export interface Action {
  title: string;
  about: string;
  tool: ToolName;
  name: string;
  values?: Record<string, string>;
}

/** What the page of a tool has beyond the answer of `brk tools`. */
export interface ToolPage {
  id: string;
  title: string;
  /** What it does here, in one or two sentences. */
  story: string;
  actions: Action[];
  /** Which checks of `vk doctor` are about it. */
  checks: RegExp;
  /** Which commands belong to it, such as `vk git:commit`. */
  commands: RegExp;
}

const update = (id: string): Action => ({
  title: "Update",
  about: "To the newest version",
  ...{ tool: "vk", name: "machine update", values: { tools: id } },
});
const install = (id: string): Action => ({
  title: "Install",
  about: "When it is missing",
  ...{ tool: "vk", name: "machine install", values: { tools: id } },
});
const signIn = (id: string): Action => ({
  title: "Sign in",
  about: "In a terminal, with your own account",
  ...{ tool: "vk", name: "machine signin", values: { tools: id } },
});
const agentActions = (id: string, vkTool: string): Action[] => [
  {
    ...{ title: "Runs a day", about: "How often agents may start it" },
    ...{ tool: "brk", name: "device set", values: { setting: `${id}.runs` } },
  },
  {
    ...{ title: "Plan", about: "How you pay for it, or off" },
    ...{ tool: "brk", name: "device set", values: { setting: id } },
  },
  signIn(vkTool),
  update(vkTool),
  install(vkTool),
];

export const TOOL_PAGES: readonly ToolPage[] = [
  {
    id: "vk",
    title: "Vishwakarma",
    story:
      "The workshop. It does the work with Git, GitHub, releases and the tools of this computer, always in the same safe way.",
    actions: [
      {
        title: "Run the checks",
        about: "The same ones that GitHub runs",
        tool: "vk",
        name: "check",
      },
      {
        title: "Write the hooks",
        about: "They guard main and develop",
        tool: "vk",
        name: "hook install",
      },
      { title: "Check the config", about: "Of this repo", tool: "vk", name: "config validate" },
      {
        title: "Clone a repo",
        about: "With its branches and hooks",
        tool: "vk",
        name: "vcs clone",
      },
    ],
    checks: /^path:/,
    commands: /^vk (?!git:|gf:|gh:|npm:|changeset:|machine signin|machine ssh)/,
  },
  {
    id: "brk",
    title: "Barbarik",
    story:
      "The captain of the agents. It decides which agent does which card, starts it in a folder of its own, and opens the pull request.",
    actions: [
      {
        title: "Set up this repo",
        about: "Subagents, skills and rules",
        tool: "brk",
        name: "init",
      },
      { title: "Compare the files", about: "What init would change", tool: "brk", name: "diff" },
      {
        title: "Watch this repo",
        about: "Agents take your cards here",
        tool: "brk",
        name: "watch add",
      },
      { title: "Hand over a card", about: "To an agent, right now", tool: "brk", name: "dispatch" },
      update("barbarik"),
    ],
    checks: /^$/,
    commands: /^brk (?!models:|scout)/,
  },
  {
    id: "git",
    title: "Git",
    story: "Every change is saved here first. Branches follow Git Flow, from develop to main.",
    actions: [
      {
        title: "Start a branch",
        about: "From the newest develop",
        tool: "vk",
        name: "gf:feature:start",
      },
      {
        title: "Commit",
        about: "Save your work",
        tool: "vk",
        name: "git:commit",
        values: { "--all": "" },
      },
      { title: "Get the newest", about: "Move this branch forward", tool: "vk", name: "git:pull" },
      {
        title: "Create an SSH key",
        about: "And sign your commits",
        tool: "vk",
        name: "machine ssh",
      },
      update("git"),
    ],
    checks: /^(?:tool:git|git:)/,
    commands: /^vk (?:git:|gf:|machine ssh)/,
  },
  {
    id: "gh",
    title: "GitHub CLI",
    story: "The way to your cards, pull requests, checks and releases on GitHub.",
    actions: [
      {
        title: "Write an issue",
        about: "Say what should change",
        tool: "vk",
        name: "gh:issue:create",
      },
      { title: "Open pull requests", about: "With their checks", tool: "vk", name: "gh:pr:list" },
      {
        title: "Last release",
        about: "Its workflow and its page",
        tool: "vk",
        name: "gh:release:status",
      },
      { title: "Branch rules", about: "Of every repo", tool: "vk", name: "gh:org:audit" },
      signIn("gh"),
      update("gh"),
    ],
    checks: /^(?:tool:gh|github:)/,
    commands: /^vk gh:/,
  },
  {
    id: "claude",
    title: "Claude Code",
    story:
      "An agent that plans, builds and reviews. It uses your own plan, and stops at your limit.",
    actions: agentActions("claude", "claude-cli"),
    checks: /claude/,
    commands: /^brk (?:dispatch|device|route|next|claim|host)/,
  },
  {
    id: "antigravity",
    title: "Antigravity",
    story: "The agent of Google. It builds and reviews with Gemini, on your own plan.",
    actions: agentActions("antigravity", "agy-cli"),
    checks: /antigravity|agy/,
    commands: /^brk (?:dispatch|device|route|next|claim|host)/,
  },
  {
    id: "grok",
    title: "Grok Build CLI",
    story:
      "An optional agent of xAI for the terminal. It needs a paid plan, and nothing else depends on it. The app Grok Build, which was Cursor, is under Apps.",
    actions: [install("grok-build"), signIn("grok-build"), update("grok-build")],
    checks: /grok/,
    commands: /^brk (?:dispatch|device|route|next|claim|host)/,
  },
  {
    id: "ollama",
    title: "Ollama",
    story: "Runs small models on this computer. They cost nothing, and no file leaves the device.",
    actions: [
      { title: "Get a model", about: "That fits this computer", tool: "brk", name: "models:pull" },
      {
        title: "Test a model",
        about: "Its speed and its answers",
        tool: "brk",
        name: "models:bench",
      },
      { title: "Ask a question", about: "About the code of this repo", tool: "brk", name: "scout" },
      { title: "Delete models", about: "Free some space", tool: "brk", name: "models:prune" },
      update("local-llm"),
    ],
    checks: /ollama/,
    commands: /^brk (?:models:|scout)/,
  },
  {
    id: "node",
    title: "Node.js",
    story: "Runs vk and brk, and brings the packages of your projects from npm.",
    actions: [
      {
        title: "Old packages",
        about: "Which ones are behind",
        tool: "vk",
        name: "npm:deps:outdated",
      },
      {
        title: "Update packages",
        about: "Inside their major version",
        tool: "vk",
        name: "npm:deps:update",
      },
      { title: "Describe a change", about: "For the changelog", tool: "vk", name: "changeset:add" },
      update("node"),
    ],
    checks: /^(?:runtime:node|npm:)/,
    commands: /^vk (?:npm:|changeset:)/,
  },
  {
    id: "docker",
    title: "Docker",
    story: "Runs databases and other services, and builds images for a release.",
    actions: [update("docker"), install("docker")],
    checks: /docker/,
    commands: /^vk docker:/,
  },
];

export const TOOL_ORDER = TOOL_PAGES.map(({ id }) => id);

/** The commands of one tool, from what vk and brk say about themselves. */
export const commandsOf = (
  { commands }: ToolPage,
  known: Record<ToolName, CommandInfo[]>,
): { tool: ToolName; command: CommandInfo }[] =>
  (["vk", "brk"] as const).flatMap((tool) =>
    known[tool]
      .filter(({ name }) => commands.test(`${tool} ${name}`))
      .map((command) => ({ tool, command })),
  );
