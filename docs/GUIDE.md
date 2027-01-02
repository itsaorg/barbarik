# 🧭 brk, step by step

This guide goes from an empty machine to agents that work on your cards while you do something else, one command after the other. Each step says what you type, what you get, and how you know that it worked. [USAGE.md](USAGE.md) explains each topic, and [COMMANDS.md](COMMANDS.md) lists every command and option.

- [🧱 Part 1: Get the device ready](#-part-1-get-the-device-ready)
- [🖥️ Part 2: Open the control panel](#️-part-2-open-the-control-panel)
- [📦 Part 3: Get a repo ready](#-part-3-get-a-repo-ready)
- [🎫 Part 4: Let an agent do its first card](#-part-4-let-an-agent-do-its-first-card)
- [🔌 Part 5: Let it work on its own](#-part-5-let-it-work-on-its-own)
- [🧑‍💻 Part 6: Work together with an agent](#-part-6-work-together-with-an-agent)
- [🧠 Part 7: Extras](#-part-7-extras)
- [🔁 Part 8: Update or remove it](#-part-8-update-or-remove-it)
- [🩹 When something stops you](#-when-something-stops-you)

```mermaid
flowchart LR
    V["vk: tools, Git Flow, GitHub"] --> B["brk: agents, cards, limits"]
    B --> U["brk ui: one page for both"]
```

`brk` decides which agent does which card. [`vk`](https://github.com/itsaorg/vishwakarma) does the work with Git and GitHub below it, so you always need both. The [guide of vk](https://github.com/itsaorg/vishwakarma/blob/main/docs/GUIDE.md) has the steps for branches, pull requests and releases.

**Three habits that always help**

| Add         | To                                           |
| ----------- | -------------------------------------------- |
| `--dry-run` | See what a command would do. Nothing changes |
| `--yes`     | Answer every question with yes, for scripts  |
| `--json`    | Get one JSON object, for other programs      |

After each command, `brk` exits with `0` when it worked, `1` for an error, and `2` when a rule or somebody else's work is in the way.

## 🧱 Part 1: Get the device ready

### Step 1. Install both tools

You need [Node.js 26](https://nodejs.org/) and Git.

```bash
npm install --global @itsaorg/vishwakarma @itsaorg/barbarik
vk info
brk info
```

`brk info` names the copy of `vk` that it found. `brk` runs as one global program on your device, and your answers stay in `~/.barbarik/`. A repo only holds its own rules, skills and schedules. When your terminal does not know `brk`, close it and open a new one.

### Step 2. Let brk set up the rest

```bash
brk setup --dry-run
brk setup
```

It asks which agents you use and how you pay for them, installs what is missing, and opens each sign-in. It also offers a local model when one fits your device. You sign in with the tools themselves, so neither `brk` nor `vk` sees a password or token.

You can stop and run it again at any time. Finished steps are skipped.

### Step 3. Check what agents may use

```bash
brk device show
brk device set claude.runs 6
brk device set hours 09:00-18:00
```

The answers are in `~/.barbarik/device.json`, only on this device. A new device allows four runs a day for each agent. `hours` is optional, and `any` takes it away again.

**Check:** `vk doctor` shows no failed check, and `brk device show` lists your agents.

## 🖥️ Part 2: Open the control panel

### Step 4. Open the page

```bash
brk ui
```

Your browser opens a dashboard for both tools. It has nine pages:

| Page          | What you do there                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------- |
| Overview      | See everything at a glance: the agents, their runs of 14 days, and what needs you              |
| Work          | Go from an issue to a release with eight buttons, and see the board and the open pull requests |
| Agents        | See what runs, what waits and why. Set the limits, the watched repos and the regular work      |
| Tools         | Open a card for each tool: its version, its sign-in, what it can do, and every command for it  |
| Apps          | Install and update popular apps, such as browsers, chat and video                              |
| Updates       | See what has a newer version, and choose: install it, skip it, or hear about it later          |
| This computer | See the load, the disk space and the checks. Install, update and sign in to tools              |
| Commands      | Find every command of `vk` and `brk`, fill in its form, and run it                             |
| Settings      | Turn the start at the login and the agents on or off, and set their limits                     |

- The dashboard belongs to your computer, not to a repo. Barbarik serves it in the background, and `brk ui` opens it from any folder. When Barbarik does not run, `brk ui` asks and starts it.
- At the top you choose the folder. The list has every repo on your watch list.
- **Preview** shows what a command would do, and changes nothing. **Run** asks once more before it changes something.
- The line in the form is what you would type in a terminal. Copy it to learn the commands.
- A few commands need you in a terminal, for example to type a password. The page shows their line for copying.
- Close the tab when you are done. Nothing stops. After an update of `brk`, run `brk ui` again.

Everything in this guide works from that page too.

## 📦 Part 3: Get a repo ready

### Step 5. Get the repo

```bash
vk vcs clone acme/app
```

Then go into its folder. For a repo that you have already, only go into its folder.

### Step 6. Write the files for the agents

```bash
brk init --dry-run
brk init
brk init --check
```

It writes four subagents and the skills for Claude Code and Antigravity, and a short section with rules into `AGENTS.md`. Your own text stays. Commit these files, so that everybody in the repo gets them.

### Step 7. Say what agents may do here (optional)

```bash
brk config init
brk rules
```

The first line writes `.barbarik/brk.json`. There you can name the oldest `brk` the repo works with (`minVersion`), allow only some agents, set limits, and name files that need a person. `brk rules` shows what is left after your own limits. The stricter one always wins. `brk init` and `brk setup` do not add `@itsaorg/barbarik` to `package.json`.

### Step 8. Guard main and develop

```bash
vk gh:org:ruleset --dry-run
vk gh:org:ruleset
```

From now on, GitHub takes changes to these branches only through pull requests. `brk` starts no agent in a repo without this rule.

### Step 9. Put the repo on your list

```bash
brk watch add
brk watch list
```

`brk` works only in repos on this list, and only with the GitHub account that is signed in now.

**Check:** `brk init --check` and `brk watch list` both end without an error.

## 🎫 Part 4: Let an agent do its first card

### Step 10. Write a small card

Start with something small that you can check quickly. Write the text into a file, such as `issue.md`, and say exactly what has to be true at the end:

```bash
vk gh:issue:create --title "Say hello on the start page" --body-file issue.md --assignee octocat
vk gh:issue:move 12 --status ready
```

Use your own GitHub name instead of `octocat`. An agent takes a card only when it is **Ready** and **assigned to you**. Your repo needs a [board](https://github.com/itsaorg/vishwakarma/blob/main/docs/USAGE.md#-the-board) for that: `vk gh:project:init` makes one.

### Step 11. See what brk would take

```bash
brk run --once --dry-run
```

It names the card and the agent, or the reason why nothing starts.

### Step 12. Let it work

```bash
brk run --once
```

`brk` claims the card, makes a folder of its own for it, and starts the agent. Then it looks at the commits, pushes the branch and opens the pull request. Look at it in `brk ui`, or in a second terminal:

```bash
brk service status
brk log
```

### Step 13. Review and merge

```bash
vk gh:pr:checks 34 --watch
vk gh:pr:review:merge 34 --body-file review.md
```

An agent never merges. That is your part. To ask for a change, write a comment on the pull request that starts with `brk:`, and run `brk run --once` again.

**Check:** the card is Done, and `brk log` shows the run.

## 🔌 Part 5: Let it work on its own

### Step 14. Start it at every login

```bash
brk service on --dry-run
brk service on
brk service status
```

`brk` now works through your cards in the background, also after a restart. It starts one agent at a time. With `brk device set at-once 2`, two agents work side by side, each in a repo of its own. It works while you are signed in and the computer is awake.

It also looks for newer versions of your tools and apps, at the login and once a day, and tells you. Nothing is installed until you choose it, on the page Updates of `brk ui` or with `brk updates install`.

### Step 15. Pause, go on and stop

```bash
brk pause
brk resume
brk service off
```

`brk pause` lets the current card finish and starts nothing new. `brk service off` stops everything and removes what step 14 added.

### Step 16. Add regular work (optional)

```bash
brk schedule list
brk schedule add sort-issues
brk schedule on sort-issues
```

The second line writes a file into the repo. Merge it into the default branch first, and then run the third line. The agent uses your plan for it, and reports in one issue.

### Step 17. Clean up after a card that got stuck

```bash
brk service status
vk gh:issue:move 12 --status ready
```

After two failed tries, a card is Blocked, with a comment that says why. Repair the cause or make the card clearer, then set it to Ready again. The work goes on in its old folder.

## 🧑‍💻 Part 6: Work together with an agent

Open Claude Code or Antigravity in the repo, and type a skill:

```text
/darshan      Show the cards that are ready
/sankalpa 12  Build card 12
/pariksha     Check the change
/samarpana    Open the pull request
```

For your own work in a terminal, take the card like an agent does:

```bash
brk next
brk dispatch 12 --agent claude
brk diff
```

`brk next` shows the cards, `brk dispatch` claims one and opens a folder with its branch, and `brk diff` writes your change into a file for a review.

## 🧠 Part 7: Extras

### A model on your own device

```bash
brk models:list
brk models:pull
brk models:bench
brk scout "Where is the config loaded?"
```

`brk` picks a model that fits your device. `brk scout` answers a question about the repo with it, and nothing leaves your machine.

### Which model would be used

```bash
brk route shilpi --file src/index.ts
```

### Many repos at once

```bash
brk ws:bootstrap --from ./my-list.json --dry-run
brk ws:status --fetch
```

### Skills from another repo

```bash
brk pro add acme/brk-pack --dry-run
brk pro add acme/brk-pack
```

### Skills for folders without Barbarik

```bash
brk host skills
```

It installs `/brk-new`, `/brk-add` and `/brk-status` for every folder.

## 🔁 Part 8: Update or remove it

```bash
npm install --global @itsaorg/vishwakarma@latest @itsaorg/barbarik@latest
brk init
```

Run `brk init` in each repo after an update, because a new version can bring new skills. A `brk` in the background sees the update and starts again by itself.

To remove it:

```bash
brk service off
npm uninstall --global @itsaorg/barbarik
```

Your answers stay in `~/.barbarik/`. Delete that folder yourself when you no longer need them.

## 🩹 When something stops you

| You see                                           | What to do                                                                                |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `Barbarik needs vk` in some version               | Run the command in the message. It updates `vk`                                           |
| `can be changed without a pull request`           | Do step 8 in that repo                                                                    |
| `There is nothing to do for you`                  | The card has to be Ready and assigned to you, and its repo on your list: `brk watch list` |
| A sign-in has ended                               | Run `vk machine signin`. `brk` goes on by itself                                          |
| No runs left today                                | Wait for tomorrow, or allow more with `brk device set claude.runs 8`                      |
| The page is not signed in, or has ended           | Close the tab and run `brk ui`. Each address works once, within a minute                  |
| A folder is missing in the page                   | Run `brk watch add` in it                                                                 |
| A card is Blocked                                 | Read the last comment on it, then do step 17                                              |
| You moved or deleted the folder of a watched repo | `brk watch remove acme/app`, then `brk watch add` in the new folder                       |
| Something else                                    | Run it again with `--verbose`, and look at `brk log` and `~/.barbarik/service.log`        |
