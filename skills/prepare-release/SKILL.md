---
name: prepare-release
description: "Prepares a release up to the point where a person says yes: version, changelog, checks and risks. It publishes nothing."
argument-hint: "[version]"
disable-model-invocation: true
---

Prepare a release, and stop before anything that others can see. Never tag, publish a package, push the release branch, merge into `main` or start a deploy. Each of these needs its own yes that names the version.

1. Run `vk changeset:status`, and look at what is merged since the last tag. Name changes without a changeset.
2. Find out the version from the changesets. When the person named another one, say what does not fit.
3. Check that `develop` is green with `vk gh:run:watch ci.yml develop`, and that no open issue has the label for a critical priority.
4. Run `vk gf:release:start <version> --dry-run`, show its plan, and then run it with `--yes`. This makes a branch on this device only.
5. Run `vk changeset:version`, and read the changelog like a user: does each line say what changes for them? Commit it with `vk git:commit`.
6. Run `vk check` on the branch, and look at the packed files with `npm pack --dry-run`. Nothing private may be in there.
7. Write down the risks, what a user has to change, and how to go back.

Stop here. Show the version, the changelog and the risks, and ask for a yes to `vk gf:release:publish`. Later steps ask again.

End with the exact commands that are left, in their order.
