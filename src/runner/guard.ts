// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BRK_FOLDER } from "../config/files.js";
import { NO_QUESTIONS } from "../git/github.js";
import { readGit } from "../git/run.js";
import type { CliContext, GitLocks, RunnerId } from "../types/index.js";

/** Names of variables that usually hold something secret. */
const SECRET = /token|secret|passw|_pwd$|api_?key|access_?key|private_?key|credential|_auth$/i;
/** The sign-in of each program itself. The key for paying by use stays only with that plan. */
const OWN: Record<RunnerId, { always: string[]; api: string[] }> = {
  claude: {
    always: ["CLAUDE_CODE_OAUTH_TOKEN"],
    api: ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"],
  },
  antigravity: { always: [], api: ["GEMINI_API_KEY", "GOOGLE_API_KEY"] },
};

/**
 * The environment of an agent: without tokens, and with `git push`, `gh` and npm signed out. The
 * person's own sign-ins stay as they are, because only this one program sees the difference.
 */
export function guardEnv(
  id: RunnerId,
  plan: string,
  { env, home }: CliContext,
): Record<string, string | undefined> {
  const empty = path.join(home, BRK_FOLDER, "signed-out");
  mkdirSync(path.join(empty, "gh"), { recursive: true });
  const npmrc = path.join(empty, "npmrc");
  writeFileSync(npmrc, "");
  const own = [...OWN[id].always, ...(plan === "api" ? OWN[id].api : [])];
  const hidden = Object.keys(env).filter(
    (name) => (SECRET.test(name) || name === "SSH_AUTH_SOCK") && !own.includes(name.toUpperCase()),
  );
  const settings = [
    // An empty helper takes away the ones from the settings of the person.
    ["credential.helper", ""],
    ["remote.origin.pushurl", "barbarik-pushes-for-you"],
  ];
  const first = Number(env.GIT_CONFIG_COUNT ?? "0") || 0;
  return {
    ...Object.fromEntries(hidden.map((name) => [name, undefined])),
    ...NO_QUESTIONS,
    GIT_SSH_COMMAND: "false",
    GIT_CONFIG_COUNT: String(first + settings.length),
    ...Object.fromEntries(
      settings.flatMap(([key, value], index) => [
        [`GIT_CONFIG_KEY_${String(first + index)}`, key],
        [`GIT_CONFIG_VALUE_${String(first + index)}`, value],
      ]),
    ),
    GH_CONFIG_DIR: path.join(empty, "gh"),
    NPM_CONFIG_USERCONFIG: npmrc,
  };
}

const COMMANDS = ["git push", "gh", "npm publish", "npm unpublish", "npm login", "npm token"];

/** Where sign-ins and keys are, seen from the home folder. */
const PRIVATE = [
  ...[".ssh/**", ".aws/**", ".gnupg/**", ".config/**", ".claude/**", ".claude.json"],
  ...[".npmrc", ".netrc", ".git-credentials", ".barbarik/**", ".gemini/**", ".docker/**"],
  ...["AppData/Roaming/**", "AppData/Local/Google/**", "Library/Keychains/**"],
];

/**
 * What Claude Code refuses in every mode. Its own check of each step comes on top. It must not get
 * `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`, because that turns auto mode off, and then it can do nothing.
 */
export const CLAUDE_SETTINGS = JSON.stringify({
  permissions: {
    blockWritesOutsideWorkingDirectories: true,
    deny: [
      ...COMMANDS.flatMap((command) => [`Bash(${command} *)`, `PowerShell(${command} *)`]),
      // Blocking every read outside the folder would also refuse programs such as node.
      ...PRIVATE.map((place) => `Read(~/${place})`),
      ...["Read(**/.env)", "Read(**/.env.*)", "Read(**/.envs/**)"],
      ...["WebFetch", "WebSearch"],
    ],
  },
});

/**
 * The same for Antigravity. Its sandbox also hides the files of the person. It ends the whole run
 * when it would have to ask, so the file that leads from a worktree to its repo is allowed.
 */
export const antigravitySettings = (folder: string): string =>
  JSON.stringify({
    permissions: {
      allow: [`read_file(${path.join(folder, ".git")})`],
      deny: [
        ...COMMANDS.flatMap((command) => [
          `command(${command})`,
          `command(regex:.*\\b${command.replace(" ", "\\s+")}\\b.*)`,
        ]),
        ...["read_url(*)", "execute_url(*)", "download_url(*)"],
      ],
    },
  });

const sharedFolder = (root: string, context: CliContext): string =>
  path.normalize(
    readGit(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"], context).trim(),
  );

/** Reads the hooks that Git runs. The samples do nothing. */
function readHooks(folder: string): Map<string, Buffer> {
  const hooks = path.join(folder, "hooks");
  const names = existsSync(hooks)
    ? readdirSync(hooks, { withFileTypes: true }).filter(
        (entry) => entry.isFile() && !entry.name.endsWith(".sample"),
      )
    : [];
  return new Map(names.map(({ name }) => [name, readFileSync(path.join(hooks, name))]));
}

/** The settings that decide what Git runs. Git itself changes the ones of a branch. */
const readSettings = (root: string, context: CliContext): string =>
  readGit(root, ["config", "--local", "--list", "-z"], context)
    .split("\0")
    .filter((line) => !line.startsWith("branch."))
    .sort()
    .join("\0");

/** Remembers the Git settings and hooks of a repo. All its worktrees share them. */
export function readLocks(root: string, context: CliContext): GitLocks {
  const folder = sharedFolder(root, context);
  return {
    folder,
    config: readFileSync(path.join(folder, "config")),
    settings: readSettings(root, context),
    hooks: readHooks(folder),
  };
}

/**
 * Puts Git settings and hooks back that an agent changed, and says whether it did. Git runs them
 * later with the rights and the sign-in of the person.
 */
export function restoreLocks(root: string, before: GitLocks, context: CliContext): boolean {
  let changed = false;
  let settings: string | null;
  try {
    settings = readSettings(root, context);
  } catch {
    settings = null;
  }
  if (settings !== before.settings) {
    writeFileSync(path.join(before.folder, "config"), before.config);
    changed = true;
  }
  const hooks = path.join(before.folder, "hooks");
  const now = readHooks(before.folder);
  for (const name of now.keys()) {
    if (!before.hooks.has(name)) {
      rmSync(path.join(hooks, name));
      changed = true;
    }
  }
  for (const [name, content] of before.hooks) {
    if (!now.get(name)?.equals(content)) {
      mkdirSync(hooks, { recursive: true });
      writeFileSync(path.join(hooks, name), content, { mode: 0o755 });
      changed = true;
    }
  }
  return changed;
}
