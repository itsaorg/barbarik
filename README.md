# @itsaorg/barbarik

[![CI](https://github.com/itsaorg/barbarik/actions/workflows/ci.yml/badge.svg)](https://github.com/itsaorg/barbarik/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@itsaorg/barbarik.svg)](https://www.npmjs.com/package/@itsaorg/barbarik)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-26-brightgreen.svg)](https://nodejs.org/)

`brk` runs coding agents on the cards of a GitHub Project. It gives Claude Code and Antigravity the same subagents and skills, and picks a model that fits the task and the machine. [`vk`](https://github.com/itsaorg/vishwakarma) does the DevOps underneath: tools, Git Flow and GitHub.

![A person or an agent runs brk, which reads brk.json and calls vk for the repo, the board and Git Flow](https://raw.githubusercontent.com/itsaorg/barbarik/main/docs/images/overview.svg)

## 🚀 Quick start

You need Node.js 26, Git, the [GitHub CLI](https://cli.github.com/) with your sign-in, and [`vk`](https://github.com/itsaorg/vishwakarma) 0.6.0 or newer. Updates and the page for apps need 0.8.0.

```bash
npm install --global @itsaorg/vishwakarma @itsaorg/barbarik
brk info
brk init --dry-run
brk init
```

`brk info` shows what `brk` found. `brk init` writes the subagents, the skills and a short section of `AGENTS.md` into the repo that you are in. Then open Claude Code or Antigravity there, and type `/darshan` to see the cards that are ready.

`brk` runs as one global program, and a repo only holds its own rules, skills and schedules. To require a minimum version of `brk`, set `"minVersion": "0.6.2"` in `.barbarik/brk.json`. An older global `brk` refuses with exit code `2` and gives the update command. A repo that already has `@itsaorg/barbarik` in `package.json` keeps working.

| Global (on your device)                                       | Repo (committed in the repo)                              |
| ------------------------------------------------------------- | --------------------------------------------------------- |
| The `brk` CLI (`npm install --global @itsaorg/barbarik`)      | `.barbarik/brk.json` (`minVersion`, `subagents`, `rules`) |
| Device answers, watch list, logs and reviews (`~/.barbarik/`) | `.barbarik/schedules/`                                    |
| Device skills: `/brk-new`, `/brk-add`, `/brk-status`          | Subagents, skills, `AGENTS.md` and `CLAUDE.md`            |

To try the newest code instead, clone this repo, run `npm run setup`, and then `npm run brk -- info`.

## 🎫 From a card to a pull request

![A card goes through darshan, sankalpa, pariksha and samarpana to a pull request, and a person merges it](https://raw.githubusercontent.com/itsaorg/barbarik/main/docs/images/workflow.svg)

Two agents never get the same card. The second one gets exit code `2` and takes another. A person reviews and merges the pull request.

## ⌨️ Commands

| Command               | What it does                                                  |
| --------------------- | ------------------------------------------------------------- |
| `brk info`            | Show the repo, its config and the vk it uses                  |
| `brk tools`           | Show every tool, its version and whether it is signed in      |
| `brk init`            | Write the subagents and skills for both tools                 |
| `brk next`            | Show the ready cards that an agent can take                   |
| `brk claim`           | Claim a card, so that no other agent works on it              |
| `brk dispatch`        | Claim a card and open its worktree                            |
| `brk run`             | Let your agents take your cards to open pull requests         |
| `brk ui`              | A dashboard for `vk` and `brk` in your browser                |
| `brk commands`        | List every command, with `--json` also for other programs     |
| `brk service on`      | Start `brk run` at every login, in the background             |
| `brk service off`     | Stop that, and remove everything it added                     |
| `brk service status`  | Show what Barbarik does, and why something waits              |
| `brk log`             | Show each run with its card, agent, time and result           |
| `brk pause`           | Start nothing new. `brk resume` goes on                       |
| `brk diff`            | Write the changes of this branch for a review                 |
| `brk route`           | Say which model a subagent uses for a task, and why           |
| `brk scout`           | Let a local model answer a question about the repo            |
| `brk models:list`     | Show the local models that fit this machine                   |
| `brk models:pull`     | Download a local model that fits                              |
| `brk models:bench`    | Measure the models and pick one for `chari`                   |
| `brk models:prune`    | Delete the models that nobody uses                            |
| `brk ws:bootstrap`    | Clone the missing repos of a list into this folder            |
| `brk ws:status`       | Show branch, open work and distance from GitHub for each repo |
| `brk host setup`      | Let `vk` install the tools of this machine                    |
| `brk host skills`     | Install the three skills that work outside a prepared repo    |
| `brk pro add`         | Add a pack of skills and subagents, also from a private repo  |
| `brk pro update`      | Get the newest version of a pack                              |
| `brk pro remove`      | Delete the files of a pack                                    |
| `brk setup`           | Get a device and a repo ready, step by step                   |
| `brk rules`           | Show what agents may do here, and which files need a person   |
| `brk device setup`    | Ask which agents you use, and how much of them `brk` may use  |
| `brk device show`     | Show these answers                                            |
| `brk device limits`   | Show how much of each plan is used                            |
| `brk device set`      | Change one of them                                            |
| `brk schedule list`   | Show the regular work of this device and repo                 |
| `brk schedule add`    | Write a schedule for the repo                                 |
| `brk schedule on`     | Let this device run a schedule of the repo                    |
| `brk schedule off`    | Stop that                                                     |
| `brk updates list`    | Show which tools and apps have a newer version                |
| `brk updates check`   | Look for them now                                             |
| `brk updates install` | Install the ones that you name                                |
| `brk updates skip`    | Say nothing more about this version                           |
| `brk updates later`   | Show no message for some days                                 |
| `brk watch add`       | Put a repo on the list of repos that `brk` may work in        |
| `brk watch remove`    | Take a repo off that list                                     |
| `brk watch list`      | Show the list                                                 |
| `brk config init`     | Write a first `.barbarik/brk.json`                            |
| `brk config validate` | Check the config                                              |
| `brk config schema`   | Print the JSON Schema of the config                           |

`barbarik` is the long name of the same command. Three guides go further:

- [Step by step](https://github.com/itsaorg/barbarik/blob/main/docs/GUIDE.md), from an empty machine to agents that work on their own
- [By topic](https://github.com/itsaorg/barbarik/blob/main/docs/USAGE.md), with examples and the reasons
- [Every command](https://github.com/itsaorg/barbarik/blob/main/docs/COMMANDS.md), with its arguments and options

## 🤖 The four subagents

| Subagent    | What it does                                  | Models, in order          |
| ----------- | --------------------------------------------- | ------------------------- |
| `chari`     | The scout: fast, read-only search             | a local model, Haiku      |
| `shilpi`    | The artisan: builds and writes tests          | Sonnet, Grok Build, local |
| `parikshak` | The examiner: read-only review of the changes | Sonnet, Grok Bot, local   |
| `sutradhar` | The architect: planning and system design     | Opus                      |

`brk init` writes them for Claude Code and Antigravity. `chari` and `parikshak` get no tool that writes files or runs commands.

## 🪷 The six workflows

Type them in Claude Code or Antigravity after `brk init`:

| Workflow     | What it does                                            |
| ------------ | ------------------------------------------------------- |
| `/prashna`   | Asks what a plan still leaves open, and changes nothing |
| `/darshan`   | Shows the cards this agent can take                     |
| `/sankalpa`  | Claims a card, opens its worktree and builds it         |
| `/pariksha`  | Runs the checks, then a review by `parikshak`           |
| `/samarpana` | Opens the pull request, and never merges it             |
| `/astra`     | Says which subagent and model fit a task                |

## 🧰 Ten skills for everyday work

The tools start these on their own when they fit. You can also type them:

| Skill                | What it does                                          |
| -------------------- | ----------------------------------------------------- |
| `/grill-me`          | Attacks a plan that exists, and finds where it breaks |
| `/blast-radius`      | Finds everything that a change can break              |
| `/deep-plan`         | Splits a large change into steps, each with a check   |
| `/contract-sync`     | Changes an API or type together with all who use it   |
| `/surgical-refactor` | Changes structure and keeps the behavior              |
| `/root-cause-debug`  | Proves the cause of a failure, then fixes it          |
| `/write-tests`       | Writes tests that fail for the right reason           |
| `/verify-quiet`      | Runs all checks and shows only what failed            |
| `/pre-ship-audit`    | Finds what does not belong in the pull request        |
| `/safe-ops`          | Plan first, then a yes, then the change               |

## 📬 Five skills around a release

| Skill              | What it does                                                    |
| ------------------ | --------------------------------------------------------------- |
| `/triage-issue`    | Suggests labels and questions for a new issue                   |
| `/follow-up-pr`    | Repairs failed checks, conflicts and requested changes          |
| `/repair-deps`     | Checks Dependabot pull requests, and repairs the ones that fail |
| `/prepare-release` | Gets a release ready, and stops before anything is published    |
| `/check-deploy`    | Proves that a release arrived and works                         |

## 🌍 Three skills for the device

`brk host skills` installs them for every folder. All other skills stay in the repo, so each repo keeps its own version.

| Skill         | What it does                                              |
| ------------- | --------------------------------------------------------- |
| `/brk-new`    | Starts a project from a blueprint or from an empty folder |
| `/brk-add`    | Adds Barbarik to a repo that exists                       |
| `/brk-status` | Shows your cards, pull requests and what waits for you    |

## 🤝 For agents and CI

- `--json` prints one JSON object on stdout. Logs go to stderr.
- `--yes` answers every question. Without a terminal, a command that would ask stops instead.
- `--dry-run` shows what would change, and changes nothing.
- Exit codes: `0` success, `1` error, `2` blocked by a policy or by somebody else's work.

## 🔒 What it does not do

- It never asks for, stores or prints a token. GitHub access comes from your own `gh` sign-in.
- It never shows a local model a file that Git does not track, a key, `.envs/` or `data/`.
- It never opens `vk.json`. Everything about the repo comes from `vk` itself.

## 🛠️ Contributing

See [CONTRIBUTING](https://github.com/itsaorg/barbarik/blob/main/.github/CONTRIBUTING.md).

## 📄 License

[Apache-2.0](LICENSE)
