# 📖 Using brk

- [🧭 Three ways to run it](#-three-ways-to-run-it)
- [🔎 See what brk uses](#-see-what-brk-uses)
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
  "error": { "message": "Pass --yes to write the config, or --dry-run to see it.", "exitCode": 1 }
}
```

Exit codes are `0` for success, `1` for an error, and `2` when a policy or somebody else's work is in the way.

## 🔎 See what brk uses

```bash
brk info
brk info --json
brk info --verbose
```

It shows the repo, the config, the models of each subagent, and which copy of `vk` it calls.

```mermaid
flowchart LR
    I["brk info"] --> C["brk.json or the defaults"]
    I --> V["vk info"]
    V --> R["Repo and mode"]
```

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

`models` is an order: the first model that fits the machine and the task is the one to use. `local` stands for the local model that fits. Choosing between them comes with [issue 6](https://github.com/itsaorg/barbarik/issues/6).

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

`brk` calls `vk` for everything about the repo, the machine and GitHub. It takes the copy that the repo pins in `node_modules`, or else the global one that npm installed next to a folder on your PATH.

```mermaid
flowchart LR
    B["brk"] --> P{"Does the repo pin vk?"}
    P -- yes --> R["That copy"]
    P -- no --> G["The global copy"]
    R --> J["JSON and exit code"]
    G --> J
    J --> B
```

- When `vk` is missing or older than 0.3.0, the message has the command that fixes it.
- When `vk` fails, `brk` gives its message and keeps its exit code, so `2` stays `2`.
