// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { runCli } from "../src/cli/program.js";
import type { CliContext, Launch, LaunchResult } from "../src/types/index.js";
import { exec } from "../src/util/exec.js";
import { launch } from "../src/util/launch.js";
import { fakeContext, fakeVk, tempTree } from "./helpers.js";
import { gitRepo } from "./repo.js";

/** A vk with a board in a JSON file. It makes real worktrees and really pushes. */
const VK = String.raw`
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
const [name, ...rest] = process.argv.slice(2);
const home = process.env.FAKE_BOARD;
const file = path.join(home, "board.json");
const before = readFileSync(file, "utf8");
const state = JSON.parse(before);
const option = (key) => rest.includes(key) ? rest[rest.indexOf(key) + 1] : undefined;
const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: "pipe" }).trim();
const say = (data, code = 0) => {
  // Another agent may have changed the board in the meantime, so only a change is written.
  if (JSON.stringify(state) !== JSON.stringify(JSON.parse(before))) writeFileSync(file, JSON.stringify(state));
  console.log(JSON.stringify(code ? { ok: false, error: { message: data } } : { ok: true, ...data }));
  process.exit(code);
};
const dry = rest.includes("--dry-run");
if (!dry) appendFileSync(path.join(home, "calls.txt"), [name, ...rest].join(" ") + "\n");
if (state.fail?.[name]) say(state.fail[name], state.failCode ?? 1);
const card = state.cards.find(({ number }) => String(number) === rest[0]);
const [flow, type, step] = name.split(":");
if (name === "info") say({ owner: "acme", repo: "app", config: { value: { gitFlow: { branches: { develop: "develop" } } } } });
if (name === "setup") say({});
if (name === "gh:issue:list") say({ changed: true, etag: null, cards: state.cards.filter(({ status }) => status === "ready") });
if (name === "gh:issue:view") say({ card });
if (name === "gh:issue:claim") {
  const isOver = rest.includes("--take-over") && card.status === "in-progress" && state.leaseOver;
  if (card.status !== "ready" && !isOver) say("It is not ready.", 2);
  if (!dry) Object.assign(card, { status: "in-progress", agent: option("--agent") });
  say({ claim: dry ? undefined : { id: "claim-1" } });
}
if (name === "gh:issue:renew") card.status === "in-progress" ? say({}) : say("This claim no longer counts.", 2);
if (name === "gh:issue:move") { card.status = option("--status"); say({}); }
if (name === "gh:comment:create") {
  (state.comments ??= []).push({ number: Number(rest[0]), body: readFileSync(option("--body-file"), "utf8") });
  say({});
}
if (name === "gh:pr:list") {
  if (state.ownPulls && rest.includes("--author")) say({ pulls: state.ownPulls });
  const own = (state.pulls ?? []).map(({ branch, title, draft }, at) => ({
    number: 101 + at, title, url: "https://github.com/acme/app/pull/" + (101 + at), branch, draft,
    base: "develop", commit: git("rev-parse", "refs/remotes/origin/" + branch), checks: "pending", conflict: false,
    ...state.pullStates?.[101 + at],
  }));
  say({ pulls: rest.includes("--author") ? own.filter(({ closed }) => !closed) : state.reviews ?? [] });
}
if (name === "gh:issue:create") {
  (state.created ??= []).push({ title: option("--title"), body: readFileSync(option("--body-file"), "utf8") });
  const number = 500 + state.created.length;
  say({ number, url: "https://github.com/acme/app/issues/" + number, name: "x" });
}
if (name === "machine" && rest[0] === "list") say({ items: state.items ?? [] });
if (name === "machine" && rest[0] === "update") {
  state.items = state.items.filter(({ id }) => !rest.includes(id) || state.stuck?.includes(id));
  if (state.noise) process.stderr.write(state.noise);
  const results = rest.filter((id) => state.reasons?.[id]).map((id) => ({
    id, status: "failed", parts: [{ name: id, status: "failed", detail: state.reasons[id] }], notes: [],
  }));
  if (results.length > 0) {
    writeFileSync(file, JSON.stringify(state));
    console.log(JSON.stringify({ ok: false, results }));
    process.exit(1);
  }
  say({ results });
}
if (name === "machine") say({ results: state.signIns ?? [] });
if (name === "git:sync:base") {
  git("fetch", "-q", "origin", rest[0]);
  try {
    git("-c", "user.name=t", "-c", "user.email=t@example.com", "merge", "-q", "--no-gpg-sign", "--no-edit", "origin/" + rest[0]);
  } catch { say("It does not merge cleanly.", 2); }
  say({});
}
if (flow === "gf" && step === "start") {
  const branch = type + "/" + rest[0];
  const folder = path.join(home, "worktrees", branch);
  if (git("branch", "--list", branch)) say(branch + " already exists.", 2);
  if (!dry) git("worktree", "add", "-q", "-b", branch, folder, "origin/develop");
  say({ branch, path: folder });
}
if (flow === "gf" && step === "publish") {
  const branch = git("rev-parse", "--abbrev-ref", "HEAD");
  git("push", "-q", "origin", branch);
  Object.assign(state, JSON.parse(readFileSync(file, "utf8")));
  const at = (state.pulls ?? []).findIndex((pull) => pull.branch === branch);
  if (at !== -1) say({ url: "https://github.com/acme/app/pull/" + (101 + at) });
  (state.pulls ??= []).push({ branch, title: option("--title"), body: readFileSync(option("--body-file"), "utf8"), draft: rest.includes("--draft") });
  say({ url: "https://github.com/acme/app/pull/" + (100 + state.pulls.length) });
}
say("The fake vk does not know " + name);
`;

/** A card of `acme/app` that is Ready and assigned to ana. */
export const readyCard = (number: number, more: Record<string, unknown> = {}) => ({
  repo: "acme/app",
  number,
  title: `✨ FR: Card ${String(number)}`,
  url: null,
  status: "ready",
  priority: null,
  role: null,
  agent: null,
  labels: [],
  assignees: ["ana"],
  body: "Add a file.",
  author: "ana",
  talk: [] as { login: string; body: string }[],
  ...more,
});

/** What the fake agent got, and how it can change the repo. */
export interface AgentCall {
  program: string;
  args: string[];
  folder: string;
  prompt: string;
  env: Record<string, string | undefined>;
  signal: AbortSignal | undefined;
  /** Writes a file, and commits it unless told otherwise. */
  write: (file: string, text: string, commit?: boolean) => void;
}

export const answer = (outcome: string, title = "feat: add a file", body = "It adds a file.") => ({
  is_error: false,
  structured_output: { outcome, title, body },
});

/** What `gh api` says about `acme/app`. Only ana may change the repo. */
function fakeGh(
  args: string[],
  {
    login,
    open,
    diff,
    fork,
  }: {
    login: string;
    open: boolean;
    diff: string;
    fork: string | undefined;
  },
  state: BoardState,
) {
  const say = (stdout: string, code = 0) => ({ code, stdout, stderr: "" });
  const address = args[1] ?? "";
  if (fork !== undefined) {
    const text = args.join(" ");
    if (text.includes(".permissions.push")) {
      return say("false\n");
    }
    if (text.includes("--method POST repos/acme/app/forks")) {
      return say(JSON.stringify({ full_name: "ana/app", clone_url: fork, ssh_url: "x" }));
    }
    if (address.endsWith("/permission")) {
      return { code: 1, stdout: "", stderr: "Must have push access to view this" };
    }
  }
  const given = state.gh?.[`${args[0] ?? ""} ${address}`];
  if (given !== undefined) {
    return say(typeof given === "string" ? given : JSON.stringify(given));
  }
  if (args[0] === "run") {
    return say(
      address === "list"
        ? JSON.stringify([{ databaseId: 5, name: "ci", conclusion: "failure" }])
        : "sum.test.mjs failed: 1 is not 2",
    );
  }
  if (args[0] === "pr") {
    return say(address === "diff" ? diff : "");
  }
  if (address === "user") {
    return say(`${login}\n`);
  }
  if (address.endsWith("/permission")) {
    return say(address.includes("/ana/") ? "admin\n" : "read\n");
  }
  if (address.includes("/rules/branches/")) {
    return say(open ? "\n" : "deletion pull_request\n");
  }
  if (address.includes("/branches/")) {
    return say("false\n");
  }
  if (address === "graphql") {
    const number = Number(args.find((arg) => arg.startsWith("number="))?.slice(7));
    if (args.some((arg) => arg.includes("pullRequest("))) {
      const { comments = [], reviews = [] } = state.pullTalk?.[number] ?? {};
      const pull = { title: "A change", body: "Its text", author: { login: "ana" } };
      const pullRequest = { ...pull, comments: { nodes: comments }, reviews: { nodes: reviews } };
      return say(JSON.stringify({ data: { repository: { pullRequest } } }));
    }
    const card = state.cards.find((item) => item.number === number);
    const nodes = (card?.talk ?? []).map(({ login: who, body }) => ({
      author: { login: who },
      body,
      isMinimized: false,
    }));
    const issueOrPullRequest = {
      title: card?.title,
      body: card?.body,
      author: { login: card?.author },
      comments: { nodes },
    };
    return say(JSON.stringify({ data: { repository: { issueOrPullRequest } } }));
  }
  return say("", 1);
}

const never = { at: "9999-01-01T00:00:00.000Z", notes: [] };
/** The regular work of the device is done, so that it does not show up in other tests. */
const DONE = { "sign-ins": never, "clean-up": never, updates: never };

interface BoardState {
  cards: ReturnType<typeof readyCard>[];
  /** Other answers of gh, such as `issue list`. */
  gh?: Record<string, unknown>;
  /** Issues that Barbarik wrote. */
  created?: { title: string; body: string }[];
  /** What `vk machine signin --check` says. */
  signIns?: { id: string; title: string; status: string }[];
  /** What `vk machine list` says. */
  items?: object[];
  /** The ids that `vk machine update` cannot update. */
  stuck?: string[];
  /** Why `vk machine update` could not update an id. */
  reasons?: Record<string, string>;
  /** What winget prints meanwhile. */
  noise?: string;
  comments?: { number: number; body: string }[];
  pulls?: { branch: string; title: string; body: string; draft: boolean }[];
  fail?: Record<string, string>;
  failCode?: number;
  /** What changed about pull request 101 and so on. */
  pullStates?: Record<number, Record<string, unknown>>;
  /** What people wrote on pull request 101 and so on. */
  pullTalk?: Record<number, { comments?: object[]; reviews?: object[] }>;
  /** Pull requests of this person, instead of the ones that vk made. */
  ownPulls?: object[];
  /** Pull requests that wait for a review by this person. */
  reviews?: object[];
  /** Whether the lease of every claimed card has ended. */
  leaseOver?: boolean;
}

/**
 * A watched repo with an origin and a board, and agents that do what `work` says. Return the JSON
 * that the agent prints, or a whole result.
 */
export function fakeBoard(
  cards: ReturnType<typeof readyCard>[],
  work: (call: AgentCall) => Promise<object> | object = () => answer("done"),
  {
    files = {},
    device = {},
    login = "ana",
    real = false,
    open = false,
    chores = false,
    fork,
    diff = "diff --git a/b.txt b/b.txt\n+evil\n",
    plans = () => "",
  }: {
    files?: Record<string, unknown>;
    device?: Record<string, unknown>;
    login?: string;
    real?: boolean;
    /** The fork of ana, who may then not push to `acme/app`. */
    fork?: string;
    /** Whether main and develop take direct pushes. */
    open?: boolean;
    /** Whether the regular work of the device is due. */
    chores?: boolean;
    /** The change of every pull request. */
    diff?: string;
    /** What `claude` and `agy` print when they are asked about the plan. */
    plans?: (program: string, args: string[]) => string;
  } = {},
) {
  const repo = gitRepo({ "README.md": "hello\n", ...files });
  const origin = path.join(tempTree(), "app.git");
  repo.git("clone", "-q", "--bare", repo.root, origin);
  repo.git("remote", "add", "origin", origin);
  repo.git("fetch", "-q", "origin");
  const global = tempTree({ ...fakeVk(VK, "0.8.0"), "claude.exe": "", "agy.exe": "" });
  const home = tempTree({
    "board.json": { cards },
    "calls.txt": "",
    ".barbarik/runs.json": { chores: chores ? {} : DONE },
    ".barbarik/device.json": {
      agents: { claude: {} },
      watched: [{ repo: "acme/app", folder: repo.root, account: "ana" }],
      ...device,
    },
  });
  const env = { FAKE_BOARD: home };
  const file = path.join(home, "board.json");
  const state = () => JSON.parse(readFileSync(file, "utf8")) as BoardState;
  const calls: AgentCall[] = [];
  const ghCalls: string[] = [];
  const messages: string[] = [];
  const planCalls: string[] = [];
  const overrides: Partial<CliContext> = {
    cwd: repo.root,
    home,
    platform: "win32",
    env: { Path: global },
    exec: (program, args, cwd, options) =>
      program === "gh"
        ? (ghCalls.push(args.join(" ")), fakeGh(args, { login, open, diff, fork }, state()))
        : program === "claude" || program === "agy"
          ? (planCalls.push([program, ...args].join(" ")),
            { code: 0, stdout: plans(program, args), stderr: "" })
          : program.endsWith("powershell.exe")
            ? (messages.push(options?.env?.BRK_TEXT ?? ""), { code: 0, stdout: "", stderr: "" })
            : exec(program, args, cwd, { ...options, env: { ...options?.env, ...env } }),
    launch: async (program, args, cwd, options = {}) => {
      // With `real`, the agent of this machine does the work.
      if (real || program === process.execPath || program === "git") {
        return launch(program, args, cwd, { ...options, env: { ...options.env, ...env } });
      }
      const git = (...list: string[]) =>
        exec(
          "git",
          [
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@example.com",
            "-c",
            "commit.gpgsign=false",
            ...list,
          ],
          cwd,
        );
      const call: AgentCall = {
        program,
        args,
        folder: cwd,
        prompt: options.input ?? "",
        env: options.env ?? {},
        signal: options.signal,
        write: (name, text, commit = true) => {
          mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true });
          writeFileSync(path.join(cwd, name), text);
          if (commit) {
            git("add", "--all");
            git("commit", "-qm", `feat: add ${name}`);
          }
        },
      };
      calls.push(call);
      options.onStart?.(process.pid);
      const result = await work(call);
      return "stdout" in result
        ? (result as LaunchResult)
        : { code: 0, stdout: JSON.stringify(result), stderr: "", stopped: null };
    },
  };
  return {
    repo,
    home,
    origin,
    state,
    agentCalls: calls,
    /** What the programs of the agents were asked, besides working. */
    planCalls,
    /** The messages of the system that the person saw. */
    messages,
    ghCalls: () => ghCalls,
    launch: overrides.launch as Launch,
    exec: overrides.exec as CliContext["exec"],
    /** What was asked of vk, without the questions. */
    vkCalls: () => readFileSync(path.join(home, "calls.txt"), "utf8").trim().split("\n"),
    change: (edit: (now: BoardState) => void) => {
      const now = state();
      edit(now);
      writeFileSync(file, JSON.stringify(now));
    },
    /** Changes the list of watched repos. */
    watch: (watched: object[]) => {
      const answers = path.join(home, ".barbarik/device.json");
      const old = JSON.parse(readFileSync(answers, "utf8")) as object;
      writeFileSync(answers, JSON.stringify({ ...old, watched }));
    },
    /** When some of the regular work was done last. */
    setChores: (times: Record<string, string>) => {
      const journal = path.join(home, ".barbarik/runs.json");
      const old = JSON.parse(readFileSync(journal, "utf8")) as { chores?: object };
      const more = Object.entries(times).map(([name, at]) => [name, { at, notes: [] }] as const);
      const chores = { ...old.chores, ...Object.fromEntries(more) };
      writeFileSync(journal, JSON.stringify({ ...old, chores }));
    },
    /** Runs brk with `--json`. */
    brk: async (args: string[], more: Partial<CliContext> = {}) => {
      const context = fakeContext({ ...overrides, ...more });
      const code = await runCli([...args, "--json"], context);
      return {
        code,
        data: JSON.parse(context.out()) as Record<string, unknown>,
        err: context.err(),
      };
    },
    /** The same without `--json`, as a person sees it. */
    show: async (args: string[]) => {
      const context = fakeContext({ ...overrides });
      const code = await runCli(args, context);
      return { code, out: context.out(), err: context.err() };
    },
  };
}
