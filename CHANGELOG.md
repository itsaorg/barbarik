# @itsaorg/barbarik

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

  - [✨ Added](#-added)
  - [📌 Good to know](#-good-to-know)

  #### ✨ Added
  - ✨ `brk` and `barbarik`, with `--yes`, `--json`, `--dry-run` and `--verbose`
  - ✨ `.barbarik/brk.json` names the models of each subagent. `brk config init`, `validate` and `schema` work with it
  - ✨ `brk info` shows the repo, the config and the vk it uses
  - ✨ One place that runs vk, reads its JSON and keeps its exit code

  #### 📌 Good to know
  - 📌 The types for run records and add-ons are there, but nothing uses them yet

- 6c10795: ✨ Add the four subagents

  - [✨ Added](#-added-1)
  - [📌 Good to know](#-good-to-know-1)

  #### ✨ Added
  - ✨ `brk init` writes `chari`, `shilpi`, `parikshak` and `sutradhar` for Claude Code and Antigravity, and links the skills of the repo
  - ✨ `brk init --check` fails when a file is old or a link is broken
  - ✨ `brk diff` writes the changes of a branch to a file, so `parikshak` can review them without a shell

  #### 📌 Good to know
  - 📌 `chari` and `parikshak` get no tool that writes files or runs commands

- c5675e9: ✨ Add the six workflows

  - [✨ Added](#-added-2)
  - [🔧 Changed](#-changed)
  - [📌 Good to know](#-good-to-know-2)

  #### ✨ Added
  - ✨ `/prashna`, `/darshan`, `/sankalpa`, `/pariksha`, `/samarpana` and `/astra` for Claude Code and Antigravity

  #### 🔧 Changed
  - 🔧 `brk init` also writes these workflows into `.agents/skills/`

  #### 📌 Good to know
  - 📌 `/samarpana` opens the pull request and never merges it

- b059d66: ✨ Add brk next, claim and dispatch

  - [✨ Added](#-added-3)

  #### ✨ Added
  - ✨ `brk next` shows the ready cards that an agent can take, and `--watch` waits for one
  - ✨ `brk claim` takes a card, and exits with `2` when somebody was first
  - ✨ `brk dispatch` claims a card and opens its worktree, and releases the claim when that fails

- 2111eea: ✨ Add local models

  - [✨ Added](#-added-4)
  - [📌 Good to know](#-good-to-know-3)

  #### ✨ Added
  - ✨ `brk models:list`, `pull`, `bench` and `prune` for the models of Ollama
  - ✨ A list of models for each size of video memory, from none to 24 GB
  - ✨ `models:bench` measures speed and tool calls, and picks the model that `chari` uses

  #### 📌 Good to know
  - 📌 `models:pull` keeps at least 5 GB of the disk free

- 4752072: ✨ Choose a model for each task

  - [✨ Added](#-added-5)
  - [🔧 Changed](#-changed-1)

  #### ✨ Added
  - ✨ `brk route` names the model that a subagent uses for a task, and every model it skipped with the reason
  - ✨ `brk scout` lets a local model answer a question about the repo with tools that only read
  - ✨ A local model can open only files that Git tracks, and never `.envs/`, `data/`, keys or credential files
  - ✨ Changes to money, contracts, sign-in or secrets always go to a cloud reviewer

  #### 🔧 Changed
  - 🔧 `/astra` and `/pariksha` ask `brk route` for the model

- 955948b: ✨ Set up a machine and a folder of repos

  - [✨ Added](#-added-6)

  #### ✨ Added
  - ✨ `brk ws:bootstrap` clones the repos of a list that are missing, and never touches one that is there
  - ✨ `brk ws:status` shows the branch, open work and distance from GitHub of each repo
  - ✨ `brk host setup` lets `vk` install the tools of a machine
  - ✨ A public list with the repos of itsaorg in `workspaces/itsaorg.json`

- 0778d06: ✨ Add ten skills for everyday work

  - [✨ Added](#-added-7)
  - [🔧 Changed](#-changed-2)

  #### ✨ Added
  - ✨ `/grill-me`, `/blast-radius`, `/deep-plan`, `/contract-sync`, `/surgical-refactor`, `/root-cause-debug`, `/write-tests`, `/verify-quiet`, `/pre-ship-audit` and `/safe-ops`, rewritten from my older package agentic-kit

  #### 🔧 Changed
  - 🔧 `parikshak` looks for more security problems and ranks them by how easy they are to use
  - 🔧 `/grill-me` now has a skill of its own, so `/prashna` only asks about ideas

- 06148ff: ✨ Add packs of skills and subagents

  - [✨ Added](#-added-8)
  - [📌 Good to know](#-good-to-know-4)

  #### ✨ Added
  - ✨ `brk pro add`, `update` and `remove` for packs from a repo on GitHub, also a private one
  - ✨ Git ignores the files of a pack, and `brk` checks that before it writes them

  #### 📌 Good to know
  - 📌 `brk` uses the GitHub sign-in of Git or `gh`, and runs nothing from a pack
