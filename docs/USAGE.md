# 📖 Using brk

- [🧭 Three ways to run it](#-three-ways-to-run-it)
- [🚀 Set up a device and a repo](#-set-up-a-device-and-a-repo)
- [🔎 See what brk uses](#-see-what-brk-uses)
- [🤖 Subagents and skills](#-subagents-and-skills)
- [🪷 The six workflows](#-the-six-workflows)
- [🧰 Ten skills for everyday work](#-ten-skills-for-everyday-work)
- [📬 Five skills around a release](#-five-skills-around-a-release)
- [🎫 Take a card](#-take-a-card)
- [🏃 Let agents work on your cards](#-let-agents-work-on-your-cards)
- [📅 Regular work](#-regular-work)
- [🔍 Hand a change to parikshak](#-hand-a-change-to-parikshak)
- [🧠 Local models](#-local-models)
- [🏹 Choose a model](#-choose-a-model)
- [🗂️ A folder of repos](#️-a-folder-of-repos)
- [👤 What agents may use](#-what-agents-may-use)
- [📏 Rules of a repo](#-rules-of-a-repo)
- [🎁 Packs](#-packs)
- [⚙️ brk.json](#️-brkjson)
- [🔧 How brk uses vk](#-how-brk-uses-vk)

## 🧭 Three ways to run it

Run `brk` on its own in a terminal to pick a command from a list. Every command also works without questions.

```mermaid
flowchart LR
    A["brk command"] --> B{"--dry-run?"}
    B -- yes --> C["Show the plan"]
    B -- no --> D{"--yes?"}
    D -- yes --> E["Do it"]
    D -- no --> F{"Is a person there?"}
    F -- yes --> G["Ask, then do it"]
    F -- no --> H["Stop with exit code 1"]
```

| Way       | Example                        | Result                               |
| --------- | ------------------------------ | ------------------------------------ |
| A person  | `brk config init`              | Asks once, then writes the file      |
| An agent  | `brk config init --yes --json` | Asks nothing, prints one JSON object |
| Only look | `brk config init --dry-run`    | Prints the plan and changes nothing  |

With `--json`, stdout holds one object and logs go to stderr. It always has `ok`. A success also has `warnings`, and a failure has `error.message` and `error.exitCode`:

```json
{
  "ok": false,
  "error": {
    "message": "Pass --yes to go ahead, or --dry-run to see what would change.",
    "exitCode": 1
  }
}
```

Exit codes are `0` for success, `1` for an error, and `2` when a policy or somebody else's work is in the way.

### See what it does

In a terminal, each command starts with a box, shows its steps and the `vk` commands that it runs, and ends with a box that has the result and the time. `vk` looks the same. All of it goes to stderr, so a pipe gets only the result.

| Option      | What it shows                                                                      |
| ----------- | ---------------------------------------------------------------------------------- |
| None        | The boxes, the steps and the result                                                |
| `--verbose` | Also every quick question to `vk` and Git, with its time, exit code and output     |
| `--quiet`   | Only the result                                                                    |
| `--json`    | One JSON object on stdout, without boxes. It can be used together with `--verbose` |

In CI and without a terminal there are no boxes. `brk` hides tokens and passwords in what it shows, and never shows the answer of a sign-in check.

## 🚀 Set up a device and a repo

```bash
brk setup
brk setup --dry-run
```

`brk setup` asks what it does not know yet, and does the rest. Run it after a clone, on a new device, or again at any time.

```mermaid
flowchart LR
    A["Which agents do you use?"] --> T["Install what is missing"]
    T --> S["Open each sign-in"]
    S --> M["Offer a local model"]
    M --> F["Write subagents and skills"]
    F --> W["Ask whether brk may work here"]
    W --> L["Ask whether it starts at the login"]
    L --> E["Show what is ready"]
```

| Who runs it                  | What happens                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| A person in a terminal       | Every step. Finished ones are skipped                                                                                    |
| With `--yes`                 | Installs without a question. Opens no sign-in, downloads no model, adds no repo to watch and starts nothing at the login |
| CI, `--json`, or no terminal | Only writes the files of a repo that uses Barbarik. Installs and asks nothing                                            |

- A no, or a tool that cannot be installed, does not stop the other steps. The last lines say what was skipped, and the command for it.
- The sign-ins belong to the tools. Neither `brk` nor `vk` sees or keeps a password or token.
- A local model is offered when one fits the machine. When the disk is nearly full, it is skipped, and the message has the space that it needs.
- Put it into the `setup` script of your `package.json`, so that every clone is ready after `npm run setup`.

## 🔎 See what brk uses

```bash
brk commands
brk commands --json
brk info
brk info --json
brk info --verbose
brk tools
```

`brk commands` lists every command, and `--json` adds the arguments and options for other programs.

`brk tools` shows every tool on this device, such as Git, GitHub CLI, Claude Code and Ollama: its version, whether it is signed in, and the command that repairs a problem. A tool that nothing needs is no problem when it is missing.

`brk info` shows the repo, the config, the models of each subagent, which copy of `brk` runs, and which copy of `vk` it calls.

`brk` runs as one global program, and a repo only holds its own rules, skills and schedules. To require a minimum version of `brk` without adding it to `package.json`, set `minVersion` in `.barbarik/brk.json`. An older global `brk` refuses with exit code `2` and gives the update command.

If an older repo still pins `@itsaorg/barbarik` in `node_modules`, the global `brk` still hands over to that copy so it keeps working. Outside a Git repo, only a copy in the folder that you are in counts.

| Global (on your device)                                       | Repo (committed in the repo)                              |
| ------------------------------------------------------------- | --------------------------------------------------------- |
| The `brk` CLI (`npm install --global @itsaorg/barbarik`)      | `.barbarik/brk.json` (`minVersion`, `subagents`, `rules`) |
| Device answers, watch list, logs and reviews (`~/.barbarik/`) | `.barbarik/schedules/`                                    |
| Device skills: `/brk-new`, `/brk-add`, `/brk-status`          | Subagents, skills, `AGENTS.md` and `CLAUDE.md`            |

```mermaid
flowchart LR
    I["brk info"] --> C["brk.json or the defaults"]
    I --> V["vk info"]
    V --> R["Repo and mode"]
```

## 🤖 Subagents and skills

```bash
brk init
brk init --dry-run
brk init --yes --json
brk init --check
```

`brk init` writes the four subagents, the [six workflows](#-the-six-workflows) and [ten more skills](#-ten-skills-for-everyday-work) for both tools. It links every skill in `.agents/skills/` so that Claude Code finds it too. Run it after every clone and after a new version of `brk`.

```mermaid
flowchart LR
    I["brk init"] --> C[".claude/agents: Claude Code"]
    I --> A[".agents/agents: Antigravity"]
    S[".agents/skills"] -- link --> L[".claude/skills"]
    I --> L
```

- Commit the subagents and `.agents/skills/`. The links stay out of Git, because Git on Windows would store each skill twice. `brk init` lists them in `.claude/skills/.gitignore`.
- Your own subagents and skills stay as they are, even with the same name. To change one of mine, delete the line at the top that says Barbarik made it, and edit the rest.
- The models come from `brk.json`. Each file names the first Claude model on the list. For Antigravity, `haiku` becomes `flash`, and `sonnet` and `opus` become `pro`.
- `--check` changes nothing and exits with `1` when a file is old or a link is broken.
- Windows needs no admin rights and no Developer Mode for the links. After you move the repo there, run `brk init` again.

### AGENTS.md

`brk init` also keeps a short section with the rules for agents in `AGENTS.md`, between two comments. Antigravity reads that file. `CLAUDE.md` gets the line `@AGENTS.md`, so Claude Code reads it too. The rest of both files is yours and stays as it is.

### Skills for every folder

```bash
brk host skills
brk host skills --dry-run
brk host skills --yes --json
```

`/brk-new` starts a project, `/brk-add` adds Barbarik to a repo, and `/brk-status` shows where your work stands. They go to `~/.claude/skills/` for Claude Code and `~/.gemini/config/skills/` for Antigravity. A skill with the same name that you wrote yourself stays.

Only these three are global. In Claude Code a global skill wins over one of the repo with the same name, so a global `/sankalpa` would replace the repo's own version.

What each subagent may do:

| Subagent    | Claude Code                         | Antigravity                 |
| ----------- | ----------------------------------- | --------------------------- |
| `chari`     | Read and search                     | Read                        |
| `shilpi`    | Read, search, write, run commands   | Read, write, run commands   |
| `parikshak` | Read and search                     | Read                        |
| `sutradhar` | Read, search, look things up online | Read, look things up online |

> ⚠️ Antigravity has no read-only setting. Its files leave out the tools that write files or run commands, but Antigravity still adds the tools of your MCP servers. It also has no documented tool for searching files, so there `chari` reads the files that you name.

## 🪷 The six workflows

The workflows are skills. Type `/` and the name in Claude Code or Antigravity, with what you want behind it.

```text
/prashna Should we cache the board?
/darshan
/sankalpa 12
/pariksha
/samarpana
/astra Find every place that reads the config
```

```mermaid
flowchart LR
    P["/prashna: ask"] --> D["/darshan: look"]
    D --> S["/sankalpa: build"]
    S --> X["/pariksha: check"]
    X -- "not ready" --> S
    X --> R["/samarpana: pull request"]
    R --> H["A person or another agent reviews"]
```

- `/sankalpa` and `/samarpana` change things that others see, so in Claude Code they start only when you type them. Antigravity has no such setting.
- `/darshan` may run `brk next` in Claude Code without asking you each time.
- `/prashna` changes nothing. Claude Code also refuses its tools for editing files while it runs.
- `/samarpana` never merges. Somebody else reviews and merges the pull request.
- `/astra` only gives advice. It does not start the task.

## 🧰 Ten skills for everyday work

```text
/grill-me docs/plan.md
/blast-radius formatPrice
/deep-plan move the app to TypeScript
/contract-sync the price in schema/order.json becomes a string
/surgical-refactor extract the rounding in src/price.js
/root-cause-debug npm test fails sometimes
/write-tests src/price.js
/verify-quiet
/pre-ship-audit main
/safe-ops run db/001.sql on staging
```

You rarely have to type them. Claude Code and Antigravity start one when your question fits, such as "What breaks if I change this?"

```mermaid
flowchart LR
    G["/grill-me"] --> D["/deep-plan"]
    D --> B["/blast-radius"]
    B --> W["Build: /contract-sync, /surgical-refactor, /write-tests"]
    W --> V["/verify-quiet"]
    V -- fails --> R["/root-cause-debug"]
    R --> V
    V -- passes --> P["/pre-ship-audit"]
    P --> S["/samarpana"]
```

- `/prashna` helps while an idea is still vague, and `/grill-me` attacks a plan that is written down.
- `/pariksha` finds out whether the code is right. `/pre-ship-audit` looks at everything around it, such as stray files, secrets, docs and the changeset.
- `/grill-me`, `/blast-radius`, `/deep-plan` and `/pre-ship-audit` change nothing. Claude Code blocks its editing tools for them. In Antigravity the text of the skill asks for the same.
- `/safe-ops` asks for a yes that names the action and the target, each time.

## 📬 Five skills around a release

```text
/triage-issue 31
/follow-up-pr 34
/repair-deps
/prepare-release 1.4.0
/check-deploy 1.4.0
```

```mermaid
flowchart LR
    T["/triage-issue"] --> B["Build"] --> F["/follow-up-pr"]
    D["/repair-deps"] --> F
    F --> R["/prepare-release"]
    R -- "a person says yes" --> P["Publish"]
    P --> C["/check-deploy"]
```

- `/triage-issue` only suggests. A person marks a card as Ready.
- `/repair-deps` works on a branch of its own, because Dependabot overwrites its branches. A major version gets an issue.
- `/prepare-release` starts only when you type it in Claude Code. It stops before the first step that others can see, and each later step needs its own yes.
- `/check-deploy` only reads, also when something is broken.

## 🎫 Take a card

```bash
brk next
brk next --agent claude --role shilpi --json
brk next --all
brk next --agent claude --watch --timeout 30
brk claim 12 --agent claude --role shilpi
brk claim 12 --agent claude --dry-run
brk dispatch 12 --agent claude
brk dispatch --agent claude --role shilpi --json
brk dispatch --agent claude --dry-run
```

`brk next` shows the cards of this repo that are ready, the most urgent first. A card that names another agent or role is left out, and a card without one is open to everybody.

`brk dispatch` claims a card and opens a branch for it in a folder of its own. Its answer has the `branch` and the `path` to work in. Without a number it takes the first card that fits, and tries the next one when somebody was faster. It also links the skills there.

```mermaid
flowchart LR
    N["brk next"] --> C["Claim the card"]
    C -- "somebody was first" --> X["Exit code 2"]
    C --> W["Open the worktree"]
    W -- fails --> R["Release the claim"]
    W --> P["branch and path"]
```

- `--watch` waits until there is a card. It asks every 60 seconds, and slows down to every 5 minutes while nothing changes. After `--timeout` minutes it stops with an empty list and exit code `0`.
- `brk claim` and `brk dispatch` exit with `2` when the card is not ready or another agent has it.
- A bug gets a `bugfix/` branch, every other card a `feature/` branch.
- A repo without GitHub keeps its cards in `.agents/tasks.json`, and the commands are the same.

## 🏃 Let agents work on your cards

```bash
brk run --dry-run
brk run --once
brk run
brk run --once --json
```

`brk run` looks at the repos on your [watch list](#-what-agents-may-use) and takes the cards that are Ready and assigned to you, the most urgent first. It works on one card at a time, until you stop it with Ctrl+C. With `--once` it does one card and ends.

```mermaid
flowchart LR
    L["Ready and assigned to you"] --> C["Claim it for 30 minutes"]
    C --> S["Worktree and vk setup"]
    S --> A["Claude Code or Antigravity works"]
    A --> K{"New commits, nothing left over?"}
    K -- yes --> P["Push and open a pull request"]
    K -- no --> B["Blocked"]
    A -- "has questions" --> Q["Comment, then Blocked"]
```

- `brk` starts the program that you installed, with your own sign-in. It uses the first agent that the card, the repo and you allow, and both run in their auto mode, where the program checks each step itself.
- The agent commits, and `brk` does the rest: it looks at the commits, pushes the branch and opens the pull request. It never merges.
- The claim is renewed every 10 minutes. When another agent took the card, `brk` stops its own.
- No new commit counts as a failure, whatever the agent says. The next try gets the reason and the same folder. After two failures the card moves to Blocked, with a comment that says what went wrong.
- It works only for the GitHub account that was signed in when you ran `brk watch add`.
- Claude Code uses only the settings of the repo, not your own, and no MCP servers.

### Pull requests

After your started cards and before new ones, `brk run` looks at pull requests:

| What it sees                                                        | What it does                                                                     |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| A check failed on a pull request that `brk` opened                  | An agent reads the end of the logs and repairs the code                          |
| It does not merge cleanly                                           | `brk` merges the base branch, and asks an agent only when there are conflicts    |
| Somebody with write access requests changes                         | An agent does what the review asks for                                           |
| Somebody with write access writes a comment that starts with `brk:` | The same. You need this on your own pull requests, where GitHub allows no review |
| Another pull request waits for your review                          | An agent writes a draft to `~/.barbarik/reviews/`. Nothing is posted             |

- Repairs are new commits on the same branch, and a comment says what was done. `brk` never force-pushes, never merges into `develop` and never approves.
- It follows only the pull requests that it opened on this device. It leaves them alone while you have changes in their folder, or when you removed the folder.
- After two repairs that did not help, it writes a comment and waits for the next push or `brk:` comment.
- For a review, the agent gets the code of the base branch and the change as a text. It does not run code of the pull request.

### Without write access

You can help in a repo where you cannot push. `brk watch add` notices it, and asks whether it may use your own fork:

```mermaid
flowchart LR
    M["A maintainer assigns an issue to you"] --> A["An agent works on your device"]
    A --> F["Push to your fork"]
    F --> P["Pull request to the original repo"]
    P --> R["Repairs go to the same branch"]
```

- The assignment is the claim. You cannot change the board of the repo, so `brk` leaves it alone and remembers on your device what it did.
- An issue with a status label has to be Ready. One without a status label counts as soon as it is assigned to you.
- When the agent has a question, `brk` writes a comment on the issue, and goes on after somebody answers.
- GitHub shows you no rights of others there. So a request counts when it comes from a member or collaborator of the repo, or from you.
- GitHub makes the fork when you have none. `brk` never deletes it.

### Start at every login

```bash
brk service on --dry-run
brk service on
brk service off
```

`brk service on` starts `brk run` now and at every login, without a window. It asks first, and `--dry-run` shows the file and the commands. `brk setup` offers it once, and remembers a no.

| System  | What it adds, only for you                      | When `brk` ended                  |
| ------- | ----------------------------------------------- | --------------------------------- |
| Windows | A task in the Task Scheduler                    | It starts again within 10 minutes |
| Linux   | A unit of systemd, in `~/.config/systemd/user/` | It starts again after a minute    |
| macOS   | A launch agent, in `~/Library/LaunchAgents/`    | It starts again after a minute    |

- Without a watched repo it only looks for updates, and starts no agent.
- It needs no administrator rights, and a `brk` that is installed for all folders: `npm install --global @itsaorg/barbarik`.
- `brk service off` removes the file and the entry. An agent that works is stopped, and its card goes on with the next `brk run`. A `brk run` in your own terminal is left alone.
- After an update of `brk`, the one in the background ends by itself, and the new version starts.
- What a terminal would show is in `~/.barbarik/service.log`.
- It works while you are signed in and the computer is awake. It does not keep a laptop from sleeping.
- Nobody has tried it on a Mac yet. When you do, please open an issue and say how it went.

### Control both tools in your browser

```bash
brk ui
brk ui --no-open
```

`brk ui` opens a dashboard for `brk` and `vk`. Barbarik serves it in the background, always at the same address of this device, and it works from any folder and without any repo. When Barbarik does not run, `brk ui` asks and turns it on, as `brk service on` does. A `brk run` in a terminal serves it too.

```mermaid
flowchart LR
    U["brk ui"] --> Q{"Does Barbarik run?"}
    Q -- no --> S["Ask, and start it"]
    S --> P["Check that it is really Barbarik"]
    Q -- yes --> P
    P --> B["Open the browser with a ticket"]
```

After an update of `brk`, Barbarik ends when no agent is at work, and the system starts the new version within ten minutes. `brk ui` starts it at once. Commands that you started from the page get ten minutes to finish first. `brk service off` stops them, and only lets an update or an installation finish, because stopping it halfway could break an app.

| Page          | What it has                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------ |
| Overview      | The state of the agents, charts of limits, runs and tokens, what needs you, the load and more    |
| Work          | The way from an issue to a release, the board and the open pull requests                         |
| Agents        | Runs of today, limits, watched repos, regular work and the log                                   |
| Tools         | A card and a page for each tool, with its state, its actions and commands, to install and update |
| Apps          | Popular apps by group, with a search, to install and update                                      |
| Updates       | What has a newer version: install, skip or later, and how often to look                          |
| This computer | Processor, memory and disks, the parts, and the checks of `vk doctor`                            |
| Commands      | A form for every command of `vk` and `brk`, with its line for a terminal                         |
| Settings      | Switches for the start at the login, the agents, their limits and hours, and the watched repos   |

The charts of the overview come from files on this device, so looking at them asks nobody:

- A ring for each limit shows what is left, when it resets and when it was read. **Read the limits** opens [`brk device limits`](#limits-of-your-plans).
- A line for each weekly limit shows how fast the week is used. The dashed part goes on at the average speed since the week began, and says whether the week lasts until its reset.
- Bars show the tokens of Barbarik's own runs of 14 days by day and agent, and the share of each repo. They are what the program of the agent reports, read and written, with the cache. A run that reports none, such as one that took too long or one from an older version of `brk`, is named as not counted.
- Every chart also has a table.

```mermaid
flowchart LR
    F["Form of a command"] --> P["Preview: --dry-run"]
    F --> R{"Does it change something?"}
    R -- no --> G["Run"]
    R -- yes --> Y["Ask once more, then run"]
```

- A button that installs or updates something asks once more. They run one after the other, and the corner of the page shows how far they are.
- Commands run in the folder that you choose at the top: a repo on your watch list, or your home folder when the list is empty. Other folders are refused.
- The page can start only commands that `vk` and `brk` have, with options that they know. No shell is used, and a value never counts as an option.
- A text such as a review goes into a file that is deleted after the command. Tokens in the output are hidden.
- A command that needs you in a terminal is only shown for copying.

- Only this device can open it, and only you. `brk ui` gives the browser an address that works once, within a minute. `--no-open` opens nothing and only shows that address.
- Each tab gets a key of its own. It ends 12 hours after you close the tab, and when Barbarik starts again.
- The secret behind it is in `~/.barbarik/page.json`, which only you can read. It is new at every start and never sent. The agents may not read that folder.
- Before `brk ui` opens the browser, the page has to prove that it knows the secret. So no other program can pass for it.
- It refuses requests from other websites, and loads nothing from the internet.
- The pages are a Next.js app in `dashboard/`. They are built before a release, so your computer needs no Next.js. In a checkout of this repo, build them with `npm run dashboard:build`.

### Limits, and what it waits for

```bash
brk service status
brk log
brk log --last 50 --json
brk pause
brk resume
```

```mermaid
flowchart LR
    C["Next card"] --> A{"May the first agent start?"}
    A -- yes --> W["It works"]
    A -- "no runs or plan left" --> B{"May another one?"}
    B -- yes --> W
    B -- no --> S["Wait, and say why"]
```

- `brk run` keeps your runs a day, minutes, turns and [hours](#-what-agents-may-use), and the ones of the repo. It works on one card at a time.
- When a plan has no room left, `brk` reads the time of the reset from the message of the program. Until then it gives the card back, and another agent that you allow goes on in the same folder. Without a time in the message, it tries again after an hour.
- When a sign-in has ended, only that agent waits. `brk service status` shows the command for the sign-in, and `brk` sees by itself when it is done. Claude Code says when its sign-in will end, so you get a warning five days before.
- `brk pause` starts nothing new, and the current card finishes. `brk resume` goes on.
- `brk service status` names the reason for everything that waits, and `brk log` shows each run with its card, agent, minutes, result and pull request.

The log is in `~/.barbarik/runs.json` on your device and holds the last 500 runs.

### After sleep, a restart or a crash

Start `brk run` again. It reads its log and goes on:

| What was going on                | What happens now                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| An agent worked on a card        | The same card goes on in the same folder, with everything that was written            |
| The pull request was not open    | `brk` opens it. The agent does not work again                                         |
| The card was claimed just before | It goes on when that claim ends, after 30 minutes at most                             |
| An agent still runs              | `brk` ends it first, so two never work in one folder                                  |
| Another device took the card     | `brk` leaves it alone                                                                 |
| GitHub cannot be reached         | It waits longer each time, up to 5 minutes, and starts nothing. Finished work is kept |

Only one `brk run` works on a device. A second one stops with exit code 2. When you set a failed card to Ready again, the work goes on in its old folder.

### What keeps an agent in its place

Anybody can write on a public repo, and an agent reads it. So these locks do not depend on what the agent decides:

| Lock         | What it does                                                                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-ins     | The agent runs without your tokens. `git push`, `gh` and npm are signed out for it, and only for it                                                |
| Programs     | Claude Code and Antigravity refuse `git push`, `gh`, `npm publish` and web pages. Claude Code also refuses your keys and writes outside the folder |
| Git          | Git settings and hooks that an agent changed are put back before anything else runs, and nothing is published                                      |
| Who wrote it | Each text from GitHub is marked with its author. Text from somebody without write access counts as information, not as a request                   |
| Files        | A change to workflows, hooks, rules, schedules or your own `rules.personPaths` opens as a draft, and the pull request names the files              |
| Branches     | No agent starts in a repo whose `main` or `develop` takes direct pushes                                                                            |

An agent still runs as you on your computer, so these locks make harm hard, not impossible. The rule on GitHub is the strongest one, and `vk gh:org:ruleset` sets it. If you know the risk and want to work without it, run `brk watch add --unprotected` in that repo.

With a plan that is paid by use, the agent keeps the API key of its own program, because it cannot work without it.

## 📅 Regular work

```bash
brk schedule list
brk schedule list --json
brk schedule add sort-issues
brk schedule add check-develop --dry-run
brk schedule on sort-issues
brk schedule on sort-issues check-develop --yes
brk schedule off sort-issues
```

`brk run` also does work that comes back every day, week or month.

### Your device

These start no agent and use no plan:

| When  | What it does                                                                                  |
| ----- | --------------------------------------------------------------------------------------------- |
| Daily | Checks that your agents and `gh` are signed in                                                |
| Daily | Removes the folder and the local branch of a pull request that `brk run` opened and is merged |
| Daily | Looks for new versions of your tools and apps. It installs nothing                            |

What you should know shows up in `brk service status`. A folder stays when it has changes that are not committed or not merged, or when you use it for another branch.

### Updates of your tools and apps

```bash
brk updates list
brk updates check
brk updates install vlc git --dry-run
brk updates install --all
brk updates skip vlc
brk updates skip vlc --undo
brk updates later --days 7
brk device set updates week
```

`brk run` asks `vk` at every login and once a day which tools and apps have a newer version, `vk` and `brk` too. When there is something new, you see a message of your system. Then you decide:

- `brk updates install` installs what you name, and `--all` everything that you did not skip. It asks once more. When an update fails, it says why and what to do about it. Only one update runs at a time, and another one waits for it.
- `brk updates skip` says nothing more about this version. The next one counts again.
- `brk updates later` shows no message for some days.
- `brk device set updates` takes `day`, `week`, `month` or `off`.

**Nothing is ever installed without you.** This needs `vk` 0.8.0 or newer. To look at the login, turn on `brk service on`, which also works without a watched repo.

### Your repo

A schedule of a repo is a file in `.barbarik/schedules/`, and only Barbarik reads it. `brk schedule add` writes one of these:

| Name            | Every | The agent writes about                                   | Starts only when                    |
| --------------- | ----- | -------------------------------------------------------- | ----------------------------------- |
| `sort-issues`   | Day   | Labels and open questions for issues without a status    | There is a new issue                |
| `check-develop` | Day   | What broke in the failed workflows, and how to repair it | The last run on `develop` failed    |
| `dependencies`  | Week  | Which Dependabot pull requests can be merged             | Dependabot has an open pull request |
| `old-work`      | Week  | Branches and claims that nobody touched for weeks        | There is one                        |
| `docs-check`    | Month | Places where the docs and the code differ                | `develop` changed                   |

```mermaid
flowchart LR
    F["A file, merged"] --> O["A maintainer turns it on"]
    O --> N{"Due, and something new?"}
    N -- no --> W["Wait"]
    N -- yes --> C["Claim the run on origin"]
    C --> R["An agent reads and reports"]
    R --> I["One issue, later comments on it"]
    I --> P["A person decides"]
```

- A schedule does nothing until its file is on the default branch, and a maintainer runs `brk schedule on` in a [watched repo](#-what-agents-may-use). It uses the plan of that person, and the issue comes from their account.
- The result is a report. The agent changes no code, no label and no branch.
- There is one issue for each schedule. Later reports are comments on it, and a closed issue makes place for a new one.
- Cards and pull requests come first. Each report counts as one run of the day.
- Days, weeks and months start at midnight UTC, and a week starts on Monday. A run that was missed while the device was off happens once.
- When several devices run the same schedule, one of them gets it. The time of the last run is in a Git ref, `refs/barbarik/schedules/<name>`, which starts no workflow.
- A run that failed is tried once more, and then waits for the next day, week or month.

You can write a schedule of your own. [Its schema](../schema/schedule.schema.json) helps your editor:

```json
{
  "$schema": "https://raw.githubusercontent.com/itsaorg/barbarik/main/schema/schedule.schema.json",
  "title": "Check the examples",
  "every": "week",
  "looksAt": "code",
  "task": "Say which examples in docs/ no longer match the code."
}
```

`looksAt` is `new-issues`, `develop`, `dependabot`, `branches` or `code`.

## 🔍 Hand a change to parikshak

```bash
brk diff
brk diff --base main
brk diff --dry-run
brk diff --json
```

`parikshak` has no shell, so it cannot ask Git what changed. `brk diff` writes the changes of your branch to `.barbarik/tmp/review.diff`, also what you have not committed. New files that Git does not track are listed at the top. Git ignores that folder.

```mermaid
flowchart LR
    D["brk diff"] --> F["review.diff"] --> P["parikshak"] --> R["Findings"]
```

Without `--base`, it compares with the develop branch that `vk` knows.

## 🧠 Local models

```bash
brk models:list
brk models:list --json
brk models:pull
brk models:pull granite4.1:3b --dry-run
brk models:pull granite4.1:3b --yes --json
brk models:bench
brk models:bench --dry-run
brk models:prune
brk models:prune --dry-run
brk models:prune qwen3:4b --yes
```

Local models run in [Ollama](https://ollama.com). `vk machine install local-llm` installs it, and `vk machine profile` tells `brk` what the machine has.

```mermaid
flowchart LR
    L["models:list"] --> P["models:pull"]
    P -- "too large or disk too full" --> X["Exit code 2"]
    P --> B["models:bench"]
    B --> C["chari uses the best one"]
    C --> D["models:prune deletes the rest"]
```

| Video memory | `chari`                                                | `shilpi`                              | `parikshak`       |
| ------------ | ------------------------------------------------------ | ------------------------------------- | ----------------- |
| None         | The same small models, with twice their size in RAM    | Cloud only                            | Cloud only        |
| 4 GB         | `qwen3:4b`, `granite4.1:3b`, `qwen3.5:2b`, `lfm3:1.7b` | Cloud only                            | Cloud only        |
| 8 GB         | The same                                               | Cloud only                            | `deepseek-r1:8b`  |
| 12 GB        | The same                                               | Cloud only                            | `deepseek-r1:14b` |
| 16 GB        | The same                                               | `devstral-small-2:24b`, `gpt-oss:20b` | `deepseek-r1:14b` |
| 24 GB        | The same                                               | `qwen3.8:27b`, `qwen3-coder:30b`      | `deepseek-r1:32b` |

- `models:pull` exits with `2` when a model does not fit, or when the download would leave less than 5 GB free. To use another drive, set `OLLAMA_MODELS`.
- `models:bench` asks each model four small questions and counts how often it calls the right tool. The best one wins, and the faster one when two are equal. The result stays in `~/.barbarik/models.json`, and counts until the model is updated. On a laptop with 4 GB of video memory this takes about three minutes for one model.
- `models:prune` deletes only what `brk` downloaded and no subagent uses. It shows the list and asks first. Models that you downloaded yourself stay, unless you name them.
- `brk` refuses an `OLLAMA_HOST` on another machine, because then your files would leave this one.

## 🏹 Choose a model

```bash
brk route chari
brk route chari --file src/index.ts --json
brk route parikshak
brk route parikshak --base main
brk scout "Where is the config loaded?"
brk scout "Which files read OLLAMA_HOST?" --json
```

`brk route` takes the first model on the list of a subagent that this machine has and the task allows. The answer names every model it passed over, with the reason. `/astra` asks the same question for you.

```mermaid
flowchart LR
    T["Task"] --> A{"May a local model see it?"}
    A -- no --> C["Next model on the list"]
    A -- yes --> F{"Does one fit and work?"}
    F -- no --> C
    F -- yes --> L["Local model"]
```

- **Files.** A local model can open only files that Git tracks. It never sees `.envs/`, `data/`, `.env` files, keys or credential files, even when Git tracks them. A link counts as the file behind it.
- **Reviews.** `parikshak` always gets a cloud model when a change touches money, contracts, sign-in or secrets. `brk` looks for words such as `payment`, `login` or `token` in the file names and the changed lines. That finds too much rather than too little, but it cannot find everything. A file that Git does not track yet also goes to a cloud model.
- **Tools.** Claude models need Claude Code, and `grok-build` needs the Grok Build CLI of xAI. The app Grok Build, which was Cursor, is not enough. Grok Bot has no command line, so `brk` only names it.
- The exit code is `1` when nothing on the list works.

`brk scout` lets the local model of `chari` answer a question about the repo with three tools that only read. Nothing leaves your machine. The answer comes from a small model, so check it before you rely on it.

## 🗂️ A folder of repos

```bash
brk host setup --dry-run
brk host setup --yes
brk host setup claude-cli antigravity --yes --json
brk ws:bootstrap --from https://raw.githubusercontent.com/itsaorg/barbarik/main/workspaces/itsaorg.json
brk ws:bootstrap --from ./my-list.json --dry-run
brk ws:bootstrap --yes --json
brk ws:status
brk ws:status --fetch --json
```

On a new machine, `brk host setup` installs the tools and `brk ws:bootstrap` clones the repos. The second one works in the folder that you are in.

```mermaid
flowchart LR
    H["host setup"] --> B["ws:bootstrap"]
    B --> Q{"What is in the folder?"}
    Q -- "nothing" --> C["Clone it"]
    Q -- "the same repo" --> K["Leave it as it is"]
    Q -- "something else" --> W["Leave it and warn"]
    C --> S["ws:status"]
    K --> S
```

A list is a small JSON file:

```json
{
  "name": "my-workspace",
  "repos": [
    { "path": "api", "repo": "acme/api", "branch": "develop" },
    { "path": "apps/web", "repo": "acme/web" }
  ]
}
```

- `brk` keeps the list in `.barbarik/workspace.json`, so `--from` is only needed once. After that, edit this file to add a repo.
- `vk vcs clone` does the cloning. It starts on `develop` when the list names no branch and the repo has one, and adds the commit template and the hooks.
- `ws:bootstrap` only clones. It never pulls, resets or deletes, and a second run changes nothing. It exits with `1` when a clone fails or a folder holds something else, and still does the others.
- It runs no script of a cloned repo. Do the setup of each repo yourself.
- `ws:status` works from any folder inside the workspace. `--fetch` asks GitHub for news, but changes no branch and no file.
- `brk host setup` hands everything to `vk machine install`, and `vk` knows which tools exist.

## 👤 What agents may use

```bash
brk device setup
brk device setup --again
brk device show --json
brk device limits
brk device limits --json
brk device set claude.runs 12
brk device set keep-week 40
brk device set grok off
brk device set hours 18:00-09:00 --dry-run
brk watch add
brk watch add ../api --yes
brk watch add --unprotected
brk watch list
brk watch remove acme/api
```

`brk device setup` asks once which agents you use, how you pay for them, how often `brk` may start them, and when. The answers belong to you and this device, so they are in `~/.barbarik/device.json` and never in a repo. They hold no password, token or email address.

```mermaid
flowchart LR
    R["brk.json: what the repo needs"] --> M["What a run may do"]
    D["device.json: what you allow"] --> M
    W["brk watch: where"] --> M
```

| Setting                                   | Values                                                    |
| ----------------------------------------- | --------------------------------------------------------- |
| `claude`, `antigravity`, `grok`           | `subscription`, `api`, `free`, or `off`                   |
| `claude.runs` and the same for the others | Runs a day                                                |
| `minutes`, `turns`                        | The longest a run may take                                |
| `at-once`                                 | Agents at the same time, each in its own repo. First `1`  |
| `hours`                                   | Times such as `09:00-18:00`, also past midnight, or `any` |
| `keep-week`                               | Percent of each weekly limit kept for you. Default: `30`  |

- With `at-once` above `1`, `brk run` starts more agents, but only one in each repo. While it works, `brk` looks at nothing else there, because an agent could have changed the Git settings or hooks, and those are checked when it ends. A card without an agent goes to one that is free.
- Updates and the regular clean-up wait until no agent works.
- `brk watch add` puts the repo that you are in on a list. `brk run` only touches repos on this list.
- With `--yes`, `brk device setup` allows every installed agent four runs a day.
- When the file is broken, every command names the wrong field. Only `brk device setup` in a terminal replaces it, after a yes, and it keeps the old file as a copy.

### Limits of your plans

`brk device limits` shows how much of the 5-hour and the weekly limit of Claude Code and Antigravity is used, when each resets, and when it was read. Neither tool says how many tokens are left, so `brk` does not either. What its own runs used is on the [overview of `brk ui`](#control-both-tools-in-your-browser).

- Asking calls no model, so it uses nothing of a plan. Claude Code is asked with `claude -p "/usage"` and `claude auth status`, Antigravity with `agy usage --json`. A run of Claude Code also reports its limits by itself.
- A reading counts for 10 minutes. Each one is kept with its time in `~/.barbarik/limits.json` for 35 days.
- No new run starts when 90% of a 5-hour limit is used, or when only the share that you keep of a weekly limit is left. This counts for every limit that the tool names, also one for some models only.
- When a limit is not readable, it stops nothing.

## 📏 Rules of a repo

```bash
brk rules
brk rules .github/workflows/ci.yml db/schema.sql --json
```

A repo says in the `rules` part of `brk.json` which agents fit it and how much they may do. `brk rules` shows what is left after your own answers.

```json
{
  "rules": {
    "agents": ["claude"],
    "minutesPerRun": 45,
    "runsPerDay": 6,
    "personPaths": ["db/", "**/*.sql"]
  }
}
```

```mermaid
flowchart LR
    B["Default branch on origin"] --> R["Rules of the repo"]
    D["brk device setup"] --> P["Limits of the person"]
    R --> S["The stricter one wins"]
    P --> S
```

- `runsPerDay`, `minutesPerRun`, `turnsPerRun` and `atOnce` are limits. When repo and person both set one, the lower one counts. A repo that leaves one out has no say in it.
- An agent works only when the repo lists it and you allowed it. Without `agents`, a repo allows all three.
- `personPaths` needs a person for a file, a folder with everything in it, or a pattern. In a pattern, `*` stays in one folder and `**` does not.
- Workflows, `vk.json`, `brk.json`, schedules, `AGENTS.md`, `CLAUDE.md`, `.agents/skills/`, `.claude/skills/`, `.agents/agents/` and `.claude/agents/` always need a person. When the config of `vk` is in `package.json`, add that file.
- The rules and schedules come from the default branch on origin, so a pull request cannot loosen the limits that it is checked with.
- The written rules (`AGENTS.md`, `CLAUDE.md`), subagents and skills that an agent runs under come from the commit where the branch left its base branch on origin (`git merge-base HEAD origin/<base>`). Swapped files stay out of commits and are restored afterwards, or from `HEAD` before the next run if a run is cut off. When origin cannot be reached, `brk` stops and does not guess.

`brk run` takes its agents and limits from here.

## 🎁 Packs

```bash
brk pro add acme/brk-pack --dry-run
brk pro add acme/brk-pack
brk pro update
brk pro update acme/brk-pack --yes --json
brk pro remove acme/brk-pack --dry-run
brk pro remove acme/brk-pack --yes
```

A pack is a repo on GitHub with more skills and subagents. It can be private. `brk` uses the GitHub sign-in that Git or `gh` already has, and never sees a token.

```mermaid
flowchart LR
    A["pro add"] --> G{"Can your sign-in read it?"}
    G -- no --> X["Stop, nothing changed"]
    G -- yes --> C{"Is every name free?"}
    C -- no --> X
    C -- yes --> I["Git ignores the files"]
    I --> W["Write skills and subagents"]
```

A pack looks like this:

```text
pack.json
skills/keyword-research/SKILL.md
subagents/seo-writer.md
```

```json
{
  "name": "my-pack",
  "subagents": {
    "seo-writer": {
      "description": "Writes page titles. Use it for texts that people find in a search.",
      "access": "write",
      "models": ["sonnet"]
    }
  }
}
```

- Git ignores the files of a pack through `.git/info/exclude`. That file is never committed, so not even the names of private skills become public. `brk` asks Git whether it really ignores them, and writes nothing if not.
- A subagent with `"access": "read"` gets the tools of `chari`, and one with `"write"` gets those of `shilpi`.
- A pack never replaces a file of the repo or of Barbarik. When you changed a file of a pack, `update` and `remove` stop and name it.
- A new clone or worktree has no pack files. Run `brk pro add` there again.
- A pack tells your agents what to do. Only add one that you trust. `brk` itself runs nothing from it.

## ⚙️ brk.json

```bash
brk config init
brk config init --dry-run
brk config init --yes --json
brk config validate
brk config schema
```

The config is `.barbarik/brk.json`. A repo without one gets the defaults, and so does every field you leave out:

```json
{
  "$schema": "https://raw.githubusercontent.com/itsaorg/barbarik/main/schema/brk.schema.json",
  "subagents": {
    "chari": { "models": ["local", "haiku"] },
    "shilpi": { "models": ["sonnet", "grok-build", "local"] },
    "parikshak": { "models": ["sonnet", "grok-bot", "local"] },
    "sutradhar": { "models": ["opus"] }
  }
}
```

[Rules of a repo](#-rules-of-a-repo) has the `rules` part. You can also set `"minVersion": "0.6.2"` to name the oldest `brk` that this repo works with. An older global `brk` refuses, exits with `2`, and gives the update command. `models` is an order: the first model that fits the machine and the task is the one to use. `local` stands for the local model that fits. `brk route` [chooses between them](#-choose-a-model).

A wrong config stops every command, and the message names the file, the field and the reason:

```text
Error: .barbarik/brk.json is not valid:
  subagents.chari.models.0: Use local, haiku, sonnet, opus, grok-build or grok-bot.
```

```mermaid
flowchart LR
    F[".barbarik/brk.json"] --> C{"Valid?"}
    C -- yes --> D["Fill in the defaults"]
    C -- no --> E["File, field and reason"]
```

## 🔧 How brk uses vk

`brk` calls `vk` for everything about the repo, the machine and GitHub. It takes the copy that the repo pins in `node_modules`, or else the global one that npm installed next to a folder on your PATH. npm also installs a copy together with a global `brk`, because `vk` is a peer of it.

```mermaid
flowchart LR
    B["brk"] --> P{"Does the repo pin vk?"}
    P -- yes --> R["That copy"]
    P -- no --> G["The global copy"]
    R --> J["JSON and exit code"]
    G --> J
    J --> B
```

- When `vk` is missing or older than 0.6.0, the message has the command that fixes it.
- When `vk` fails, `brk` gives its message and keeps its exit code, so `2` stays `2`.
