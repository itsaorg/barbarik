# @itsaorg/barbarik

## 0.7.0

### ✨ Minor Changes

- a41098c: ✨ Two agents can really work at the same time

  - [✨ Added](#-added)
  - [🔧 Changed](#-changed)

  #### ✨ Added
  - ✨ brk device set at-once 2 lets two agents work side by side, each in a repo of its own. Before, the number was saved but not used

  #### 🔧 Changed
  - 🔧 A card without an agent goes to one that is free
  - 🔧 brk service status and the dashboard name every agent that works

- f2445a1: ✨ Stop pinning brk in new repos and enforce minVersion and trusted rules

  - [✨ Added](#-added-1)
  - [🔧 Changed](#-changed-1)
  - [📌 Good to know](#-good-to-know)

  #### ✨ Added
  - ✨ minVersion in .barbarik/brk.json to name the oldest brk a repo works with; an older brk refuses with exit code 2 and prints the update command

  #### 🔧 Changed
  - 🔧 brk-add no longer tells agents to add @itsaorg/barbarik to package.json, while repos that already have it keep working
  - 🔧 AGENTS.md, CLAUDE.md, .agents/skills/, .claude/skills/, .agents/agents/ and .claude/agents/ always need a person, are read from where the branch left its base branch on origin during brk run, stay out of commits, and are restored from HEAD if a run is cut off

  #### 📌 Good to know
  - 📌 Docs now explain what is global and what belongs to a repo

- 80f9269: 📊 See how much of your plans is used

  - [✨ Added](#-added-2)

  #### ✨ Added
  - 📊 brk device limits shows how much of the 5-hour and weekly limits of Claude Code and Antigravity is used, without using any of it
  - 🧹 Pull requests no longer carry a line that Claude Code writes about itself
  - 🛑 No new run starts when a limit is nearly used up. brk device set keep-week keeps a share of the week for you, 30% by default

### 🩹 Patch Changes

- e14dfa7: 🩹 Show the real reason when an update fails

  - [🐛 Fixed](#-fixed)
  - [📌 Good to know](#-good-to-know-1)

  #### 🐛 Fixed
  - 🐛 brk updates install shows why each update failed, and no longer asks to close apps when that is not the reason
  - 🐛 The spinner, the progress bars and the blank lines of winget are left out of the output

  #### 📌 Good to know
  - 📌 The full reasons need vk 0.9.1 or newer. An older vk shows its own message

- 5d1b715: 🩹 Run one update at a time, and let it finish

  - [✨ Added](#-added-3)
  - [🔧 Changed](#-changed-2)
  - [🐛 Fixed](#-fixed-1)

  #### ✨ Added
  - ✨ -v shows the version, and -V still works

  #### 🔧 Changed
  - 🔧 brk ui lets a running update or installation finish before it ends. A second Ctrl+C leaves at once

  #### 🐛 Fixed
  - 🐛 Only one update runs at a time on a device. Another one waits for it
  - 🐛 A program that was stopped shows as stopped, not as failed
  - 🐛 The page starts with a watched repo when brk ui was not started in a repo

- 89f95e5: 🛑 Stop a service that has just started

  - [🐛 Fixed](#-fixed-2)

  #### 🐛 Fixed
  - 🐛 brk service off also stops a service that is still busy with its first chores, so no agent starts after it

- 2be58b5: 🩹 Tested with vk 0.9.1

  - [🔧 Changed](#-changed-3)

  #### 🔧 Changed
  - 🔧 The repo is tested with vk 0.9.1, which gives the full reasons when an update fails
  - 🔧 The page for apps shows the tools of Cloudflare and DigitalOcean under "Cloud and hosting"

## 0.6.2

### 🩹 Patch Changes

- 7a31f77: 🩹 Git works for Antigravity in its sandbox

  - [🐛 Fixed](#-fixed-3)

  #### 🐛 Fixed
  - 🐛 Antigravity can use Git in the folder of a card. Before, each Git command failed there, and the run could end without an answer

## 0.6.1

### 🩹 Patch Changes

- bbc3df5: 🩹 An agent can commit in a repo that checks its formatting

  - [🐛 Fixed](#-fixed-4)

  #### 🐛 Fixed
  - 🐛 The temporary files of Barbarik no longer fail `prettier --check .` in the folder of an agent

## 0.6.0

### ✨ Minor Changes

- 4f38259: ✨ Barbarik looks for updates, and its page controls your tools and apps

  - [✨ Added](#-added-4)
  - [🔧 Changed](#-changed-4)

  #### ✨ Added
  - ✨ `brk updates` lists, checks, installs, skips or postpones newer versions of your tools and apps
  - ✨ `brk run` looks for updates at the login and on a schedule, and shows a message of the system. Nothing is installed without you
  - ✨ `brk device set updates` takes `day`, `week`, `month` or `off`
  - ✨ `brk ui` has pages for apps, updates and settings, with buttons and switches that work at once

  #### 🔧 Changed
  - 🔧 `brk service on` works without a watched repo, and then only looks for updates

### 🩹 Patch Changes

- 572d1f9: 🩹 The terminal tool of xAI is shown as Grok Build CLI

  - [🔧 Changed](#-changed-5)

  #### 🔧 Changed
  - 🔧 `brk tools` and `brk ui` say Grok Build CLI, because Cursor is now named Grok Build

- bb93af2: 🩹 Tested with vk 0.8.0

  - [🔧 Changed](#-changed-6)

  #### 🔧 Changed
  - 🔧 The repo is tested with `vk` 0.8.0, which the updates and the page for apps need

## 0.5.0

### ✨ Minor Changes

- 895e6a3: 🧰 Every tool at a glance

  - [✨ Added](#-added-5)

  #### ✨ Added
  - 🧰 `brk tools` shows `vk`, `brk`, Node.js, Git, GitHub CLI, Claude Code, Antigravity, Grok Build, Ollama and Docker, each with its version
  - 🔑 It says who is signed in, and gives the command that repairs a problem

- 941bdda: ✨ A real dashboard for `brk ui`

  - [✨ Added](#-added-6)
  - [♻️ Changed](#️-changed)

  #### ✨ Added
  - 📊 **Overview**: charts of the agent runs of 14 days and how they ended, what needs you, the load of the computer, and the cards on the board.
  - 🧰 **Tools**: a card and a page for each tool, with its version, its sign-in, its actions and every command for it.
  - 🗂️ **Work**: the board in columns, next to the way from an issue to a release.
  - 🖥️ **This computer**: processor, memory and disk space, with the checks of `vk doctor`.
  - 🌗 Light and dark, and a layout for phones and small windows.

  #### ♻️ Changed
  - 🏗️ The pages are a Next.js app in `dashboard/`. They come ready in the package, so nothing more is installed on your computer.

## 0.4.0

### ✨ Minor Changes

- 1f4f9a0: 🖥️ One control panel for vk and brk

  - [✨ Added](#-added-7)
  - [🔧 Changed](#-changed-7)

  #### ✨ Added
  - ✨ `brk ui` runs every command of `vk` and `brk` from a form, with a preview, the output as it comes, and a button to stop it
  - ✨ It goes from an issue to a release with eight buttons, and shows the open cards and pull requests of a repo
  - ✨ It shows the state of the device, and switches the start at the login on and off
  - ✨ `brk commands` lists every command, with `--json` also for other programs
  - 📚 A [step-by-step guide](https://github.com/itsaorg/barbarik/blob/main/docs/GUIDE.md) and [a page for every command](https://github.com/itsaorg/barbarik/blob/main/docs/COMMANDS.md)

  #### 🔧 Changed
  - 📦 It needs `vk` 0.6.0 or newer

## 0.3.0

### ✨ Minor Changes

- aebbc6a: ✨ Work on your cards with brk run

  - [✨ Added](#-added-8)

  #### ✨ Added
  - ✨ `brk run` takes the Ready cards that are assigned to you in the repos on your watch list, one after the other, to an open pull request
  - ✨ `brk run --once` does one card, and `--dry-run` shows which one
  - ✨ It starts your own Claude Code or Antigravity, checks the commits itself, and never merges

- 38a53e5: 🔒 Keep agents in their place

  - [🔒 Security](#-security)

  #### 🔒 Security
  - 🔒 An agent runs without your tokens, and with `git push`, `gh` and npm signed out
  - 🔒 Git settings and hooks that an agent changed are put back, and nothing is published
  - 🔒 Each text from GitHub is marked with its author, and only people with write access can ask for something
  - 🔒 Changes to workflows, hooks and rules open as a draft that names the files
  - 🔒 `brk run` does not start in a repo whose `main` or `develop` takes direct pushes, unless you run `brk watch add --unprotected`

- 76042f1: 🚦 Keep to limits, try again, and say why it waits

  - [✨ Added](#-added-9)

  #### ✨ Added
  - ✨ `brk run` keeps the runs a day, the hours and the other limits of you and of the repo
  - ✨ A failed card gets a second try with the reason. After that it is Blocked, with a comment
  - ✨ When a plan has no room left or a sign-in ended, another agent that you allow goes on in the same folder
  - ✨ `brk pause` and `brk resume` stop and start new work
  - ✨ `brk service status` shows what Barbarik does and why something waits, and `brk log` shows each run

- c817704: 🩹 Go on after sleep, a restart or a crash

  - [✨ Added](#-added-10)

  #### ✨ Added
  - ✨ `brk run` goes on with the card that it had when the computer slept, restarted or crashed
  - ✨ Finished work is published later when GitHub cannot be reached
  - ✨ Only one `brk run` works on a device, and an agent that is left over is ended first
  - ✨ A failed card that you set to Ready again goes on in its old folder

- 87ad799: 🔧 Follow up on pull requests

  - [✨ Added](#-added-11)

  #### ✨ Added
  - ✨ `brk run` repairs failed checks, conflicts and requested changes on the pull requests that it opened
  - ✨ A comment that starts with `brk:` asks for a change, also on your own pull request
  - ✨ When somebody asks you for a review, a draft waits for you in `~/.barbarik/reviews/`
  - ✨ After two repairs that did not help, a comment asks for a person

- e96d1b5: 📬 Five skills around a release

  - [✨ Added](#-added-12)

  #### ✨ Added
  - ✨ `/triage-issue` suggests labels and questions for a new issue
  - ✨ `/follow-up-pr` repairs failed checks, conflicts and requested changes
  - ✨ `/repair-deps` checks Dependabot pull requests and repairs the ones that fail
  - ✨ `/prepare-release` gets a release ready and stops before anything is published
  - ✨ `/check-deploy` proves that a release arrived and works

  Run `brk init` to get them.

- 0f11dec: 📅 Regular work

  - [✨ Added](#-added-13)

  #### ✨ Added
  - ✨ `brk run` checks sign-ins, removes the folders of merged pull requests and looks for new versions, without using a plan
  - ✨ `brk schedule add` writes a schedule into `.barbarik/schedules/`, for new issues, a red `develop`, Dependabot, old branches or outdated docs
  - ✨ `brk schedule on` lets a maintainer run it on a device. Of several devices, one gets each run
  - ✨ Each schedule reports in one issue, and only when there is something new

- 06fb631: 🔌 Start at the login

  - [✨ Added](#-added-14)

  #### ✨ Added
  - ✨ `brk service on` starts Barbarik at every login, without a window and without administrator rights
  - ✨ `brk service off` stops it and removes everything it added
  - ✨ `brk setup` offers it once, and remembers a no
  - ✨ The background ends by itself after an update, so that the new version starts

  It was tried on Windows. Linux is checked with systemd, and nobody has tried macOS yet.

- c2775e2: 🍴 Work from a fork

  - [✨ Added](#-added-15)

  #### ✨ Added
  - ✨ `brk watch add` offers your own fork for a repo where you cannot push
  - ✨ There, an issue that a maintainer assigned to you is enough to start. The pull request goes to the original repo, and repairs go to the same branch
  - ✨ Requests of members and collaborators count, and everything else stays information

- 0073754: 🖥️ A page for the watcher

  - [✨ Added](#-added-16)

  #### ✨ Added
  - ✨ `brk ui` shows the current run, what waits and why, the limits, the watched repos and the log in your browser
  - ✨ Pause and resume work from the page, and closing it does not stop the agents
  - ✨ It answers only this device, with a key that is new at every start, and refuses other websites

## 0.2.0

### ✨ Minor Changes

- 6df7075: 🤝 Use the brk that a repo pins

  - [✨ Added](#-added-17)

  #### ✨ Added
  - ✨ Inside a repo that pins Barbarik, a global `brk` runs the pinned copy, with the same arguments and exit code
  - ✨ `brk info` says which copy runs. `--json` has it as `brk.root` and `brk.source`

- d5de45b: 📜 Rules in AGENTS.md, three skills for the device, and vk as a peer

  - [✨ Added](#-added-18)
  - [🔧 Changed](#-changed-8)
  - [📌 Good to know](#-good-to-know-2)

  #### ✨ Added
  - ✨ `brk init` keeps a marked part with rules for agents in `AGENTS.md`, and points `CLAUDE.md` to it. Your own text stays
  - ✨ `brk host skills` installs `/brk-new`, `/brk-add` and `/brk-status` for every folder

  #### 🔧 Changed
  - 📦 npm now installs `vk` together with Barbarik, as a peer

  #### 📌 Good to know
  - ⚠️ `brk init --check` fails until you run `brk init` once with this version

- 814c59e: 👤 Remember what agents may use on a device

  - [✨ Added](#-added-19)
  - [📌 Good to know](#-good-to-know-3)

  #### ✨ Added
  - ✨ `brk device setup` asks once which agents you use, how you pay for them, and how often they may start. `brk device show` and `set` show and change it
  - ✨ `brk watch add`, `remove` and `list` choose the repos that `brk` may work in

  #### 📌 Good to know
  - 🔒 The answers stay in `~/.barbarik/device.json` and never go into a repo

- e1812df: 📏 Let a repo limit what agents may do

  - [✨ Added](#-added-20)
  - [📌 Good to know](#-good-to-know-4)

  #### ✨ Added
  - ✨ The `rules` part of `brk.json` has the agents that fit a repo, their limits, and the paths that need a person
  - ✨ `brk rules` shows what is left after your own limits. The stricter one wins

  #### 📌 Good to know
  - 🔒 The rules are read from the default branch on origin, so a pull request cannot loosen them

- 3a1b613: 🚀 Set up a device and a repo with one command

  - [✨ Added](#-added-21)
  - [📌 Good to know](#-good-to-know-5)

  #### ✨ Added
  - ✨ `brk setup` asks which agents you use, installs what is missing, opens the sign-ins, and writes the subagents and skills
  - 🔁 It can run again at any time, and skips what is finished

  #### 📌 Good to know
  - 🤖 In CI it only writes the files of the repo

- 618c0a8: 👀 Show each step like vk

  - [✨ Added](#-added-22)
  - [🔧 Changed](#-changed-9)
  - [📌 Good to know](#-good-to-know-6)

  #### ✨ Added
  - ✨ In a terminal, `brk` shows the same boxes and steps as `vk`. `--verbose` adds every program with its time and output, and `--quiet` leaves only the result

  #### 🔧 Changed
  - ♻️ `brk ws:bootstrap` clones through `vk vcs clone`, which also sets up the branches and hooks

  #### 📌 Good to know
  - ⬆️ Needs `vk` 0.5.0 or newer

## 0.1.1

### 🩹 Patch Changes

- 34b8aec: 🐛 Let local models think

  - [🐛 Fixed](#-fixed-5)

  #### 🐛 Fixed
  - 🐛 `brk models:bench` measured models such as `qwen3:4b` far too low, because it stopped them while they were still thinking. Run it again to get the right numbers
  - 🐛 `brk scout` gives such a model enough room to think before it searches

## 0.1.0

### ✨ Minor Changes

- 594d660: ✨ Add the brk command

  - [✨ Added](#-added-23)
  - [📌 Good to know](#-good-to-know-7)

  #### ✨ Added
  - ✨ `brk` and `barbarik`, with `--yes`, `--json`, `--dry-run` and `--verbose`
  - ✨ `.barbarik/brk.json` names the models of each subagent. `brk config init`, `validate` and `schema` work with it
  - ✨ `brk info` shows the repo, the config and the vk it uses
  - ✨ One place that runs vk, reads its JSON and keeps its exit code

  #### 📌 Good to know
  - 📌 The types for run records and add-ons are there, but nothing uses them yet

- 6c10795: ✨ Add the four subagents

  - [✨ Added](#-added-24)
  - [📌 Good to know](#-good-to-know-8)

  #### ✨ Added
  - ✨ `brk init` writes `chari`, `shilpi`, `parikshak` and `sutradhar` for Claude Code and Antigravity, and links the skills of the repo
  - ✨ `brk init --check` fails when a file is old or a link is broken
  - ✨ `brk diff` writes the changes of a branch to a file, so `parikshak` can review them without a shell

  #### 📌 Good to know
  - 📌 `chari` and `parikshak` get no tool that writes files or runs commands

- c5675e9: ✨ Add the six workflows

  - [✨ Added](#-added-25)
  - [🔧 Changed](#-changed-10)
  - [📌 Good to know](#-good-to-know-9)

  #### ✨ Added
  - ✨ `/prashna`, `/darshan`, `/sankalpa`, `/pariksha`, `/samarpana` and `/astra` for Claude Code and Antigravity

  #### 🔧 Changed
  - 🔧 `brk init` also writes these workflows into `.agents/skills/`

  #### 📌 Good to know
  - 📌 `/samarpana` opens the pull request and never merges it

- b059d66: ✨ Add brk next, claim and dispatch

  - [✨ Added](#-added-26)

  #### ✨ Added
  - ✨ `brk next` shows the ready cards that an agent can take, and `--watch` waits for one
  - ✨ `brk claim` takes a card, and exits with `2` when somebody was first
  - ✨ `brk dispatch` claims a card and opens its worktree, and releases the claim when that fails

- 2111eea: ✨ Add local models

  - [✨ Added](#-added-27)
  - [📌 Good to know](#-good-to-know-10)

  #### ✨ Added
  - ✨ `brk models:list`, `pull`, `bench` and `prune` for the models of Ollama
  - ✨ A list of models for each size of video memory, from none to 24 GB
  - ✨ `models:bench` measures speed and tool calls, and picks the model that `chari` uses

  #### 📌 Good to know
  - 📌 `models:pull` keeps at least 5 GB of the disk free

- 4752072: ✨ Choose a model for each task

  - [✨ Added](#-added-28)
  - [🔧 Changed](#-changed-11)

  #### ✨ Added
  - ✨ `brk route` names the model that a subagent uses for a task, and every model it skipped with the reason
  - ✨ `brk scout` lets a local model answer a question about the repo with tools that only read
  - ✨ A local model can open only files that Git tracks, and never `.envs/`, `data/`, keys or credential files
  - ✨ Changes to money, contracts, sign-in or secrets always go to a cloud reviewer

  #### 🔧 Changed
  - 🔧 `/astra` and `/pariksha` ask `brk route` for the model

- 955948b: ✨ Set up a machine and a folder of repos

  - [✨ Added](#-added-29)

  #### ✨ Added
  - ✨ `brk ws:bootstrap` clones the repos of a list that are missing, and never touches one that is there
  - ✨ `brk ws:status` shows the branch, open work and distance from GitHub of each repo
  - ✨ `brk host setup` lets `vk` install the tools of a machine
  - ✨ A public list with the repos of itsaorg in `workspaces/itsaorg.json`

- 0778d06: ✨ Add ten skills for everyday work

  - [✨ Added](#-added-30)
  - [🔧 Changed](#-changed-12)

  #### ✨ Added
  - ✨ `/grill-me`, `/blast-radius`, `/deep-plan`, `/contract-sync`, `/surgical-refactor`, `/root-cause-debug`, `/write-tests`, `/verify-quiet`, `/pre-ship-audit` and `/safe-ops`, rewritten from my older package agentic-kit

  #### 🔧 Changed
  - 🔧 `parikshak` looks for more security problems and ranks them by how easy they are to use
  - 🔧 `/grill-me` now has a skill of its own, so `/prashna` only asks about ideas

- 06148ff: ✨ Add packs of skills and subagents

  - [✨ Added](#-added-31)
  - [📌 Good to know](#-good-to-know-11)

  #### ✨ Added
  - ✨ `brk pro add`, `update` and `remove` for packs from a repo on GitHub, also a private one
  - ✨ Git ignores the files of a pack, and `brk` checks that before it writes them

  #### 📌 Good to know
  - 📌 `brk` uses the GitHub sign-in of Git or `gh`, and runs nothing from a pack
