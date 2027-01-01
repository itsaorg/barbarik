---
name: repair-deps
description: "Checks the pull requests of Dependabot, and repairs the ones whose checks fail. Use it for dependency updates, a red Dependabot pull request, or an npm audit finding."
argument-hint: "[pull request number]"
---

Get dependency updates into a state that a person can merge. Never merge a major version, turn a check off, add a package, or use `--force` or `--legacy-peer-deps`.

1. Run `vk gh:pr:dependabot list`. Start with updates that close a security hole.
2. Read the release notes between the two versions. Look for what was removed, a newer Node.js, and a changed license. Name the source.
3. Green and not major: say that it can be merged, with `vk gh:pr:dependabot merge <number>`. Merge only after a yes.
4. Red: find out whether the update or this repo is the cause. Read `vk gh:run:logs <run>`.
5. Repair it on a branch of your own with `vk gf:bugfix:start`, because Dependabot overwrites its branch. Change the code that uses the package, and add a test for what broke.
6. A major version gets an issue of its own. Write down what breaks here, with file and line.

Stop and ask when a package has a new owner, a new install script, or a version that is only a few days old. That can be an attack.

End with a table: package, old and new version, result, and what the person has to do.
