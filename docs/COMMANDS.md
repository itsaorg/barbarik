# 📚 Every brk command

<!-- Written by `npm run docs:build`. Change the command or USAGE.md instead. -->

New here? Start with the [step-by-step guide](GUIDE.md). [USAGE.md](USAGE.md) explains each topic. Every command also takes `--yes`, `--json`, `--dry-run`, `--verbose`, `--quiet` and `--help`.

| Command | What it does |
| --- | --- |
| [`brk info`](#brk-info) | Show the repo, its config and the vk it uses |
| [`brk tools`](#brk-tools) | Show every tool, its version and whether it is signed in |
| [`brk commands`](#brk-commands) | List every command. With --json also its arguments and options, for programs |
| [`brk rules`](#brk-rules) | Show what agents may do here, and which files need a person |
| [`brk init`](#brk-init) | Write the subagents and skills for Claude Code and Antigravity |
| [`brk diff`](#brk-diff) | Write the changes of this branch to a file for parikshak |
| [`brk next`](#brk-next) | Show the ready cards that an agent can take |
| [`brk claim`](#brk-claim) | Claim a card, so that no other agent works on it |
| [`brk dispatch`](#brk-dispatch) | Claim a card and open its worktree |
| [`brk route`](#brk-route) | Say which model a subagent uses for a task on this machine, and why |
| [`brk scout`](#brk-scout) | Let a local model answer a question about this repo, without the cloud |
| [`brk models:list`](#brk-modelslist) | Show the local models that fit this machine, and the ones in use |
| [`brk models:pull`](#brk-modelspull) | Download a local model that fits this machine |
| [`brk models:bench`](#brk-modelsbench) | Measure the speed and tool calling of installed models, and pick one for chari |
| [`brk models:prune`](#brk-modelsprune) | Delete the local models that Barbarik downloaded and nobody uses |
| [`brk ws:bootstrap`](#brk-wsbootstrap) | Clone the repos of a list that are missing in this folder |
| [`brk ws:status`](#brk-wsstatus) | Show the branch, uncommitted work and distance from GitHub of each repo |
| [`brk pro add`](#brk-pro-add) | Install a pack from a repo that your GitHub sign-in can read |
| [`brk pro update`](#brk-pro-update) | Get the newest version of a pack |
| [`brk pro remove`](#brk-pro-remove) | Delete the files of a pack |
| [`brk host setup`](#brk-host-setup) | Let vk install the tools of this machine |
| [`brk host skills`](#brk-host-skills) | Install /brk-new, /brk-add and /brk-status for every folder |
| [`brk setup`](#brk-setup) | Get this device and repo ready: agents, sign-ins, subagents and skills |
| [`brk device setup`](#brk-device-setup) | Ask which agents you use, and how much of them Barbarik may use |
| [`brk device show`](#brk-device-show) | Show the answers |
| [`brk device limits`](#brk-device-limits) | Show how much of each plan is used, and when it resets |
| [`brk device set`](#brk-device-set) | Change one answer |
| [`brk run`](#brk-run) | Let your agents work on the cards that are assigned to you |
| [`brk pause`](#brk-pause) | Start nothing new. The current card finishes |
| [`brk resume`](#brk-resume) | Let agents start again |
| [`brk log`](#brk-log) | Show each run: card, agent, time and result |
| [`brk ui`](#brk-ui) | Open the dashboard for vk and brk in your browser |
| [`brk updates list`](#brk-updates-list) | Show what the last look found |
| [`brk updates check`](#brk-updates-check) | Look for newer versions now. It installs nothing |
| [`brk updates install`](#brk-updates-install) | Install the updates that you name |
| [`brk updates skip`](#brk-updates-skip) | Say nothing more about this version of a tool or app |
| [`brk updates later`](#brk-updates-later) | Show no message about updates for some days |
| [`brk service on`](#brk-service-on) | Start Barbarik at every login, and now |
| [`brk service off`](#brk-service-off) | No longer start it, and stop it |
| [`brk service status`](#brk-service-status) | Show what Barbarik does, and why something waits |
| [`brk watch add`](#brk-watch-add) | Let Barbarik work on your cards in a repo |
| [`brk watch remove`](#brk-watch-remove) | Take a repo off the list |
| [`brk watch list`](#brk-watch-list) | Show the repos on the list |
| [`brk schedule list`](#brk-schedule-list) | Show what runs regularly, and when it ran last |
| [`brk schedule add`](#brk-schedule-add) | Write a schedule into .barbarik/schedules/ |
| [`brk schedule on`](#brk-schedule-on) | Turn schedules of this repo on on this device |
| [`brk schedule off`](#brk-schedule-off) | Turn schedules of this repo off on this device |
| [`brk config init`](#brk-config-init) | Write a first .barbarik/brk.json |
| [`brk config validate`](#brk-config-validate) | Check the config of this repo |
| [`brk config schema`](#brk-config-schema) | Print the JSON Schema of brk.json |

## Basics

### brk info

Show the repo, its config and the vk it uses.

👀 Only looks

```text
brk info
```

```bash
brk info
brk info --json
brk info --verbose
```

### brk tools

Show every tool, its version and whether it is signed in.

👀 Only looks

```text
brk tools
```

```bash
brk tools
```

### brk commands

List every command. With --json also its arguments and options, for programs.

👀 Only looks

```text
brk commands
```

```bash
brk commands
brk commands --json
```

### brk rules

Show what agents may do here, and which files need a person.

👀 Only looks

```text
brk rules [files...]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `files` | No | Files to look up. Can be several |

```bash
brk rules
brk rules .github/workflows/ci.yml db/schema.sql --json
```

### brk init

Write the subagents and skills for Claude Code and Antigravity.

✏️ Changes something. Try it with `--dry-run` first

```text
brk init [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--check` | No | Change nothing, and fail when something is missing or old |

```bash
brk init
brk init --dry-run
brk init --yes --json
brk init --check
```

### brk diff

Write the changes of this branch to a file for parikshak.

✏️ Changes something. Try it with `--dry-run` first

```text
brk diff [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--base <ref>` | No | Compare with this branch or commit instead of develop |

```bash
brk diff
brk diff --base main
brk diff --dry-run
brk diff --json
```

### brk next

Show the ready cards that an agent can take.

👀 Only looks

```text
brk next [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--agent <id>` | No | Leave out the cards of other agents, for example claude |
| `--role <role>` | No | Leave out the cards of other roles, for example shilpi |
| `--all` | No | Show the cards of every repo on the board |
| `--watch` | No | Wait until there is a card |
| `--timeout <minutes>` | No | Stop waiting after this time |

```bash
brk next
brk next --agent claude --role shilpi --json
brk next --all
brk next --agent claude --watch --timeout 30
```

### brk claim

Claim a card, so that no other agent works on it.

✏️ Changes something. Try it with `--dry-run` first

```text
brk claim <number> --agent <id> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `number` | Yes | The number of the card |
| `--agent <id>` | Yes | Who claims it, for example claude |
| `--role <role>` | No | The subagent that does it. Without it: the role on the card |

```bash
brk claim 12 --agent claude --role shilpi
brk claim 12 --agent claude --dry-run
```

### brk dispatch

Claim a card and open its worktree.

✏️ Changes something. Try it with `--dry-run` first

```text
brk dispatch [number] --agent <id> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `number` | No | The number of the card. Without it: the first one that fits |
| `--agent <id>` | Yes | Who claims it, for example claude |
| `--role <role>` | No | The subagent that does it. Without it: the role on the card |

```bash
brk dispatch 12 --agent claude
brk dispatch --agent claude --role shilpi --json
brk dispatch --agent claude --dry-run
```

### brk route

Say which model a subagent uses for a task on this machine, and why.

👀 Only looks

```text
brk route <subagent> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `subagent` | Yes | chari, shilpi, parikshak or sutradhar |
| `--file <path...>` | No | The files that the task needs |
| `--base <ref>` | No | For parikshak: compare with this branch instead of develop |

```bash
brk route chari
brk route chari --file src/index.ts --json
brk route parikshak
brk route parikshak --base main
```

### brk scout

Let a local model answer a question about this repo, without the cloud.

👀 Only looks

```text
brk scout <question>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `question` | Yes | What you want to find, in quotes |

```bash
brk scout "Where is the config loaded?"
brk scout "Which files read OLLAMA_HOST?" --json
```

### brk setup

Get this device and repo ready: agents, sign-ins, subagents and skills.

⌨️ Needs a person in a terminal

```text
brk setup
```

```bash
brk setup
brk setup --dry-run
```

### brk run

Let your agents work on the cards that are assigned to you.

⌨️ Needs a person in a terminal

```text
brk run [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--once` | No | Do one card, then end |

```bash
brk run --dry-run
brk run --once
brk run
brk run --once --json
```

### brk pause

Start nothing new. The current card finishes.

✏️ Changes something. Try it with `--dry-run` first

```text
brk pause
```

```bash
brk pause
```

### brk resume

Let agents start again.

✏️ Changes something. Try it with `--dry-run` first

```text
brk resume
```

```bash
brk resume
```

### brk log

Show each run: card, agent, time and result.

👀 Only looks

```text
brk log [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--last <number>` | No | How many. Without it: 20 |

```bash
brk log
brk log --last 50 --json
```

### brk ui

Open the dashboard for vk and brk in your browser.

⌨️ Needs a person in a terminal

```text
brk ui [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--no-open` | No | Only say the address, which works once |

```bash
brk ui
brk ui --no-open
```

## models

### brk models:list

Show the local models that fit this machine, and the ones in use.

👀 Only looks

```text
brk models:list
```

```bash
brk models:list
brk models:list --json
```

### brk models:pull

Download a local model that fits this machine.

✏️ Changes something. Try it with `--dry-run` first

```text
brk models:pull [model]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `model` | No | Such as qwen3:4b. Without it: the best one for chari |

```bash
brk models:pull
brk models:pull granite4.1:3b --dry-run
brk models:pull granite4.1:3b --yes --json
```

### brk models:bench

Measure the speed and tool calling of installed models, and pick one for chari.

✏️ Changes something. Try it with `--dry-run` first

```text
brk models:bench [model]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `model` | No | Only this model. Without it: every installed one for chari |

```bash
brk models:bench
brk models:bench --dry-run
```

### brk models:prune

Delete the local models that Barbarik downloaded and nobody uses.

✏️ Changes something. Try it with `--dry-run` first

```text
brk models:prune [models...]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `models` | No | Delete these instead, whoever downloaded them. Can be several |

```bash
brk models:prune
brk models:prune --dry-run
brk models:prune qwen3:4b --yes
```

## ws

### brk ws:bootstrap

Clone the repos of a list that are missing in this folder.

✏️ Changes something. Try it with `--dry-run` first

```text
brk ws:bootstrap [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--from <list>` | No | A file or an https address. Needed the first time |

```bash
brk ws:bootstrap --from https://raw.githubusercontent.com/itsaorg/barbarik/main/workspaces/itsaorg.json
brk ws:bootstrap --from ./my-list.json --dry-run
brk ws:bootstrap --yes --json
```

### brk ws:status

Show the branch, uncommitted work and distance from GitHub of each repo.

👀 Only looks

```text
brk ws:status [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--fetch` | No | Ask GitHub first. Branches and files stay as they are |

```bash
brk ws:status
brk ws:status --fetch --json
```

## pro

### brk pro add

Install a pack from a repo that your GitHub sign-in can read.

✏️ Changes something. Try it with `--dry-run` first

```text
brk pro add <repo>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `repo` | Yes | Such as acme/brk-pack |

```bash
brk pro add acme/brk-pack --dry-run
brk pro add acme/brk-pack
```

### brk pro update

Get the newest version of a pack.

✏️ Changes something. Try it with `--dry-run` first

```text
brk pro update [repo]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `repo` | No | Without it: every pack here |

```bash
brk pro update
brk pro update acme/brk-pack --yes --json
```

### brk pro remove

Delete the files of a pack.

✏️ Changes something. Try it with `--dry-run` first

```text
brk pro remove <repo>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `repo` | Yes | Such as acme/brk-pack |

```bash
brk pro remove acme/brk-pack --dry-run
brk pro remove acme/brk-pack --yes
```

## host

### brk host setup

Let vk install the tools of this machine.

✏️ Changes something. Try it with `--dry-run` first

```text
brk host setup [tools...] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `tools` | No | Tool ids of vk. Without any: its base set. Can be several |
| `--profile <name>` | No | base, or full for every tool |

```bash
brk host setup --dry-run
brk host setup --yes
brk host setup claude-cli antigravity --yes --json
```

### brk host skills

Install /brk-new, /brk-add and /brk-status for every folder.

✏️ Changes something. Try it with `--dry-run` first

```text
brk host skills
```

```bash
brk host skills
brk host skills --dry-run
brk host skills --yes --json
```

## device

### brk device setup

Ask which agents you use, and how much of them Barbarik may use.

⌨️ Needs a person in a terminal

```text
brk device setup [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--again` | No | Ask again, although there are answers |

```bash
brk device setup
brk device setup --again
```

### brk device show

Show the answers.

👀 Only looks

```text
brk device show
```

```bash
brk device show --json
```

### brk device limits

Show how much of each plan is used, and when it resets.

👀 Only looks

```text
brk device limits
```

```bash
brk device limits
brk device limits --json
```

### brk device set

Change one answer.

✏️ Changes something. Try it with `--dry-run` first

```text
brk device set <setting> <value>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `setting` | Yes | claude, claude.runs, antigravity, antigravity.runs, grok, grok.runs, minutes, turns, at-once, keep-week, hours, updates |
| `value` | Yes | Such as subscription, 12, 09:00-18:00, week, or off |

```bash
brk device set updates week
brk device set claude.runs 12
brk device set keep-week 40
brk device set grok off
brk device set hours 18:00-09:00 --dry-run
```

## updates

### brk updates list

Show what the last look found.

👀 Only looks

```text
brk updates list
```

```bash
brk updates list
```

### brk updates check

Look for newer versions now. It installs nothing.

✏️ Changes something. Try it with `--dry-run` first

```text
brk updates check
```

```bash
brk updates check
```

### brk updates install

Install the updates that you name.

✏️ Changes something. Try it with `--dry-run` first

```text
brk updates install [ids...] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `ids` | No | Such as git vlc. Can be several |
| `--all` | No | Everything that is not skipped |

```bash
brk updates install vlc git --dry-run
brk updates install --all
```

### brk updates skip

Say nothing more about this version of a tool or app.

✏️ Changes something. Try it with `--dry-run` first

```text
brk updates skip <ids...> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `ids` | Yes | Such as git vlc. Can be several |
| `--undo` | No | Count it again |

```bash
brk updates skip vlc
brk updates skip vlc --undo
```

### brk updates later

Show no message about updates for some days.

✏️ Changes something. Try it with `--dry-run` first

```text
brk updates later [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--days <number>` | No | How many. Without it: 1 |

```bash
brk updates later --days 7
```

## service

### brk service on

Start Barbarik at every login, and now.

✏️ Changes something. Try it with `--dry-run` first

```text
brk service on
```

```bash
brk service on --dry-run
brk service on
```

### brk service off

No longer start it, and stop it.

✏️ Changes something. Try it with `--dry-run` first

```text
brk service off
```

```bash
brk service off
```

### brk service status

Show what Barbarik does, and why something waits.

👀 Only looks

```text
brk service status
```

```bash
brk service status
```

## watch

### brk watch add

Let Barbarik work on your cards in a repo.

✏️ Changes something. Try it with `--dry-run` first

```text
brk watch add [folder] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `folder` | No | Without it: the repo that you are in |
| `--unprotected` | No | Also work when main and develop take direct pushes |

```bash
brk watch add
brk watch add ../api --yes
brk watch add --unprotected
```

### brk watch remove

Take a repo off the list.

✏️ Changes something. Try it with `--dry-run` first

```text
brk watch remove [repo]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `repo` | No | Such as acme/app. Without it: the repo that you are in |

```bash
brk watch remove acme/api
```

### brk watch list

Show the repos on the list.

👀 Only looks

```text
brk watch list
```

```bash
brk watch list
```

## schedule

### brk schedule list

Show what runs regularly, and when it ran last.

👀 Only looks

```text
brk schedule list
```

```bash
brk schedule list
brk schedule list --json
```

### brk schedule add

Write a schedule into .barbarik/schedules/.

✏️ Changes something. Try it with `--dry-run` first

```text
brk schedule add <name>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | Yes | sort-issues, check-develop, dependencies, old-work, docs-check |

```bash
brk schedule add sort-issues
brk schedule add check-develop --dry-run
```

### brk schedule on

Turn schedules of this repo on on this device.

✏️ Changes something. Try it with `--dry-run` first

```text
brk schedule on <names...>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `names` | Yes | Required. Can be several |

```bash
brk schedule on sort-issues
brk schedule on sort-issues check-develop --yes
```

### brk schedule off

Turn schedules of this repo off on this device.

✏️ Changes something. Try it with `--dry-run` first

```text
brk schedule off <names...>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `names` | Yes | Required. Can be several |

```bash
brk schedule off sort-issues
```

## config

### brk config init

Write a first .barbarik/brk.json.

✏️ Changes something. Try it with `--dry-run` first

```text
brk config init
```

```bash
brk config init
brk config init --dry-run
brk config init --yes --json
```

### brk config validate

Check the config of this repo.

👀 Only looks

```text
brk config validate
```

```bash
brk config validate
```

### brk config schema

Print the JSON Schema of brk.json.

👀 Only looks

```text
brk config schema
```

```bash
brk config schema
```
