---
name: darshan
description: "Shows the cards on the board that this agent can take now, in a few lines. Use it when somebody asks what is next, what is ready or what the board looks like."
argument-hint: "[role]"
allowed-tools: Bash(brk next *), Bash(npm run brk -- next *), PowerShell(brk next *), PowerShell(npm run brk -- next *)
---

Show what this agent can work on. Change nothing.

1. Run `brk next --agent <id>`. The id is `claude` in Claude Code and `agy` in Antigravity. Add `--role <role>` when the person names a subagent, and `--all` when they ask about every repo.
2. Give at most five cards, one line each: the number, the title and the priority. Say how many more there are.
3. End with one line: the card you would take first, and `/sankalpa <number>` to take it.

Keep the whole answer under 200 tokens. Do not open the cards, and do not explain the board. When there is no card, say only that.

Run `brk` as `npm run brk --` or `npx --no-install brk` when it is not on PATH.
