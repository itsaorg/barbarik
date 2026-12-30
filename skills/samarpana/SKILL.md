---
name: samarpana
description: "Pushes the branch and opens its pull request, and never merges it. Use it only when the person asks to publish, submit or open a pull request."
argument-hint: "[title]"
disable-model-invocation: true
---

Hand the finished change over as a pull request. Never merge, approve, release, publish a package or delete a branch, also when the checks are green.

1. Run `git status` and `vk check`. Stop when something is not committed or a check fails. Say so when `/pariksha` did not run on this change.
2. When the change is for the users of the package, add a changeset with `vk changeset:add --bump <kind> --summary "<title>" --added "<what is new>" --yes`, and commit it. Look at `vk changeset:add --help` for the other points.
3. Write the text of the pull request to `.barbarik/tmp/pr.md`. Use the template of the repo in `.github/` when there is one. Say what changed and why, `Closes #<number>`, and the checks that really ran. Leave the box of a check that did not run empty.
4. Look for secrets, private names and private links in the text and in `brk diff`. A pull request in a public repo is public at once.
5. Run `vk gf:feature:publish --title "<type(scope): subject>" --body-file .barbarik/tmp/pr.md --yes`, or `gf:bugfix:publish` on a `bugfix/` branch. GitHub asks the code owners for a review by itself.
6. Run `vk gh:issue:move <number> --status in-review`.

End with the link to the pull request, and who has to review it.

Run `brk` as `npm run brk --` or `npx --no-install brk` when it is not on PATH.
