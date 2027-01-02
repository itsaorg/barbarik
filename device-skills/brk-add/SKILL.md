---
name: brk-add
description: "Adds Barbarik to a repo that already exists, without touching its own rules, subagents or skills. Use it when somebody wants agents to work in a repo that has no Barbarik yet."
argument-hint: "[folder]"
---

Add Barbarik to a repo that exists, as one small pull request.

1. Run `vk info` and `git status`. Stop when there is work that is not committed, and ask what should happen with it.
2. Look for `CLAUDE.md`, `AGENTS.md`, `.claude/` and `.agents/`. They belong to the repo and stay as they are, except for one marked part.
3. When there is no `.vishwakarma/vk.json`, run `vk config init --dry-run` first. Check that its tasks match the scripts of the repo.
4. Run `brk init --dry-run` and show what it would add. Wait for a yes.
5. Start a branch with `vk gf:feature:start add-barbarik`. Then run `brk init --yes` there.
6. Do not add `@itsaorg/barbarik` to `package.json`. `brk` runs as one global program. Set `minVersion` in `.barbarik/brk.json` when the repo needs at least a specific version of `brk`.
7. Run `vk check` and `brk init --check`. Then open the pull request with `vk gf:feature:publish`.

Say what you found missing, such as tests, a board or rules for the shared branches. Do not add those without a yes. Never merge the pull request.
