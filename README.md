# @itsaorg/barbarik

[![CI](https://github.com/itsaorg/barbarik/actions/workflows/ci.yml/badge.svg)](https://github.com/itsaorg/barbarik/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-26-brightgreen.svg)](https://nodejs.org/)

`brk` runs coding agents on the cards of a GitHub Project. It gives Claude Code and Antigravity the same subagents and skills, and picks a model that fits the task and the machine. [`vk`](https://github.com/itsaorg/vishwakarma) does the DevOps underneath: tools, Git Flow and GitHub.

> 🚧 I am building the first version, 0.1.0, and it is not on npm yet. The [milestone](https://github.com/itsaorg/barbarik/milestone/1) shows what is done.

![A person or an agent runs brk, which reads brk.json and calls vk for the repo, the board and Git Flow](https://raw.githubusercontent.com/itsaorg/barbarik/main/docs/images/overview.svg)

## 📋 Requirements

- Node.js 26
- `vk` 0.3.0 or newer, pinned by the repo or installed with `npm install --global @itsaorg/vishwakarma`

## 🚀 Try it from this repo

```bash
git clone https://github.com/itsaorg/barbarik.git
cd barbarik
npm run setup
npm run brk -- info
```

## ⌨️ Commands

| Command               | What it does                                     |
| --------------------- | ------------------------------------------------ |
| `brk info`            | Show the repo, its config and the vk it uses     |
| `brk init`            | Write the four subagents and link the skills     |
| `brk next`            | Show the ready cards that an agent can take      |
| `brk claim`           | Claim a card, so that no other agent works on it |
| `brk dispatch`        | Claim a card and open its worktree               |
| `brk diff`            | Write the changes of this branch for a review    |
| `brk config init`     | Write a first `.barbarik/brk.json`               |
| `brk config validate` | Check the config                                 |
| `brk config schema`   | Print the JSON Schema of the config              |

`barbarik` is the long name of the same command. The [usage guide](https://github.com/itsaorg/barbarik/blob/main/docs/USAGE.md) has examples for each of them.

## 🤖 The four subagents

| Subagent    | What it does                                  | Models, in order          |
| ----------- | --------------------------------------------- | ------------------------- |
| `chari`     | The scout: fast, read-only search             | a local model, Haiku      |
| `shilpi`    | The artisan: builds and writes tests          | Sonnet, Grok Build, local |
| `parikshak` | The examiner: read-only review of the changes | Sonnet, Grok Bot, local   |
| `sutradhar` | The architect: planning and system design     | Opus                      |

`brk init` writes them for Claude Code and Antigravity. `chari` and `parikshak` get no tool that writes files or runs commands.

## 🔒 What it does not do

- It never asks for, stores or prints a token. GitHub access comes from your own `gh` sign-in.
- It never opens `vk.json`. Everything about the repo comes from `vk` itself.

## 🤝 Contributing

See [CONTRIBUTING](https://github.com/itsaorg/barbarik/blob/main/.github/CONTRIBUTING.md).

## 📄 License

[Apache-2.0](LICENSE)
