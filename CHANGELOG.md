# @itsaorg/barbarik

## 0.2.0

### ✨ Minor Changes

- 6df7075: 🤝 Use the brk that a repo pins

  - [✨ Added](#-added)

  #### ✨ Added
  - ✨ Inside a repo that pins Barbarik, a global `brk` runs the pinned copy, with the same arguments and exit code
  - ✨ `brk info` says which copy runs. `--json` has it as `brk.root` and `brk.source`

- d5de45b: 📜 Rules in AGENTS.md, three skills for the device, and vk as a peer

  - [✨ Added](#-added-1)
  - [🔧 Changed](#-changed)
  - [📌 Good to know](#-good-to-know)

  #### ✨ Added
  - ✨ `brk init` keeps a marked part with rules for agents in `AGENTS.md`, and points `CLAUDE.md` to it. Your own text stays
  - ✨ `brk host skills` installs `/brk-new`, `/brk-add` and `/brk-status` for every folder

  #### 🔧 Changed
  - 📦 npm now installs `vk` together with Barbarik, as a peer

  #### 📌 Good to know
  - ⚠️ `brk init --check` fails until you run `brk init` once with this version

- 814c59e: 👤 Remember what agents may use on a device

  - [✨ Added](#-added-2)
  - [📌 Good to know](#-good-to-know-1)

  #### ✨ Added
  - ✨ `brk device setup` asks once which agents you use, how you pay for them, and how often they may start. `brk device show` and `set` show and change it
  - ✨ `brk watch add`, `remove` and `list` choose the repos that `brk` may work in

  #### 📌 Good to know
  - 🔒 The answers stay in `~/.barbarik/device.json` and never go into a repo

- e1812df: 📏 Let a repo limit what agents may do

  - [✨ Added](#-added-3)
  - [📌 Good to know](#-good-to-know-2)

  #### ✨ Added
  - ✨ The `rules` part of `brk.json` has the agents that fit a repo, their limits, and the paths that need a person
  - ✨ `brk rules` shows what is left after your own limits. The stricter one wins

  #### 📌 Good to know
  - 🔒 The rules are read from the default branch on origin, so a pull request cannot loosen them

- 3a1b613: 🚀 Set up a device and a repo with one command

  - [✨ Added](#-added-4)
  - [📌 Good to know](#-good-to-know-3)

  #### ✨ Added
  - ✨ `brk setup` asks which agents you use, installs what is missing, opens the sign-ins, and writes the subagents and skills
  - 🔁 It can run again at any time, and skips what is finished

  #### 📌 Good to know
  - 🤖 In CI it only writes the files of the repo

- 618c0a8: 👀 Show each step like vk

  - [✨ Added](#-added-5)
  - [🔧 Changed](#-changed-1)
  - [📌 Good to know](#-good-to-know-4)

  #### ✨ Added
  - ✨ In a terminal, `brk` shows the same boxes and steps as `vk`. `--verbose` adds every program with its time and output, and `--quiet` leaves only the result

  #### 🔧 Changed
  - ♻️ `brk ws:bootstrap` clones through `vk vcs clone`, which also sets up the branches and hooks

  #### 📌 Good to know
  - ⬆️ Needs `vk` 0.5.0 or newer

## 0.1.1

### 🩹 Patch Changes

- 34b8aec: 🐛 Let local models think

  - [🐛 Fixed](#-fixed)

  #### 🐛 Fixed
  - 🐛 `brk models:bench` measured models such as `qwen3:4b` far too low, because it stopped them while they were still thinking. Run it again to get the right numbers
  - 🐛 `brk scout` gives such a model enough room to think before it searches

## 0.1.0

### ✨ Minor Changes

- 594d660: ✨ Add the brk command

  - [✨ Added](#-added-6)
  - [📌 Good to know](#-good-to-know-5)

  #### ✨ Added
  - ✨ `brk` and `barbarik`, with `--yes`, `--json`, `--dry-run` and `--verbose`
  - ✨ `.barbarik/brk.json` names the models of each subagent. `brk config init`, `validate` and `schema` work with it
  - ✨ `brk info` shows the repo, the config and the vk it uses
  - ✨ One place that runs vk, reads its JSON and keeps its exit code

  #### 📌 Good to know
  - 📌 The types for run records and add-ons are there, but nothing uses them yet

- 6c10795: ✨ Add the four subagents

  - [✨ Added](#-added-7)
  - [📌 Good to know](#-good-to-know-6)

  #### ✨ Added
  - ✨ `brk init` writes `chari`, `shilpi`, `parikshak` and `sutradhar` for Claude Code and Antigravity, and links the skills of the repo
  - ✨ `brk init --check` fails when a file is old or a link is broken
  - ✨ `brk diff` writes the changes of a branch to a file, so `parikshak` can review them without a shell

  #### 📌 Good to know
  - 📌 `chari` and `parikshak` get no tool that writes files or runs commands

- c5675e9: ✨ Add the six workflows

  - [✨ Added](#-added-8)
  - [🔧 Changed](#-changed-2)
  - [📌 Good to know](#-good-to-know-7)

  #### ✨ Added
  - ✨ `/prashna`, `/darshan`, `/sankalpa`, `/pariksha`, `/samarpana` and `/astra` for Claude Code and Antigravity

  #### 🔧 Changed
  - 🔧 `brk init` also writes these workflows into `.agents/skills/`

  #### 📌 Good to know
  - 📌 `/samarpana` opens the pull request and never merges it

- b059d66: ✨ Add brk next, claim and dispatch

  - [✨ Added](#-added-9)

  #### ✨ Added
  - ✨ `brk next` shows the ready cards that an agent can take, and `--watch` waits for one
  - ✨ `brk claim` takes a card, and exits with `2` when somebody was first
  - ✨ `brk dispatch` claims a card and opens its worktree, and releases the claim when that fails

- 2111eea: ✨ Add local models

  - [✨ Added](#-added-10)
  - [📌 Good to know](#-good-to-know-8)

  #### ✨ Added
  - ✨ `brk models:list`, `pull`, `bench` and `prune` for the models of Ollama
  - ✨ A list of models for each size of video memory, from none to 24 GB
  - ✨ `models:bench` measures speed and tool calls, and picks the model that `chari` uses

  #### 📌 Good to know
  - 📌 `models:pull` keeps at least 5 GB of the disk free

- 4752072: ✨ Choose a model for each task

  - [✨ Added](#-added-11)
  - [🔧 Changed](#-changed-3)

  #### ✨ Added
  - ✨ `brk route` names the model that a subagent uses for a task, and every model it skipped with the reason
  - ✨ `brk scout` lets a local model answer a question about the repo with tools that only read
  - ✨ A local model can open only files that Git tracks, and never `.envs/`, `data/`, keys or credential files
  - ✨ Changes to money, contracts, sign-in or secrets always go to a cloud reviewer

  #### 🔧 Changed
  - 🔧 `/astra` and `/pariksha` ask `brk route` for the model

- 955948b: ✨ Set up a machine and a folder of repos

  - [✨ Added](#-added-12)

  #### ✨ Added
  - ✨ `brk ws:bootstrap` clones the repos of a list that are missing, and never touches one that is there
  - ✨ `brk ws:status` shows the branch, open work and distance from GitHub of each repo
  - ✨ `brk host setup` lets `vk` install the tools of a machine
  - ✨ A public list with the repos of itsaorg in `workspaces/itsaorg.json`

- 0778d06: ✨ Add ten skills for everyday work

  - [✨ Added](#-added-13)
  - [🔧 Changed](#-changed-4)

  #### ✨ Added
  - ✨ `/grill-me`, `/blast-radius`, `/deep-plan`, `/contract-sync`, `/surgical-refactor`, `/root-cause-debug`, `/write-tests`, `/verify-quiet`, `/pre-ship-audit` and `/safe-ops`, rewritten from my older package agentic-kit

  #### 🔧 Changed
  - 🔧 `parikshak` looks for more security problems and ranks them by how easy they are to use
  - 🔧 `/grill-me` now has a skill of its own, so `/prashna` only asks about ideas

- 06148ff: ✨ Add packs of skills and subagents

  - [✨ Added](#-added-14)
  - [📌 Good to know](#-good-to-know-9)

  #### ✨ Added
  - ✨ `brk pro add`, `update` and `remove` for packs from a repo on GitHub, also a private one
  - ✨ Git ignores the files of a pack, and `brk` checks that before it writes them

  #### 📌 Good to know
  - 📌 `brk` uses the GitHub sign-in of Git or `gh`, and runs nothing from a pack
