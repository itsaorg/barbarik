---
name: pariksha
description: "Runs the checks of the repo and then has the change reviewed by parikshak. Use it before a pull request, or when somebody asks whether a change is ready."
argument-hint: "[base branch]"
---

Find out whether the change on this branch is ready for a pull request.

1. Run `vk check`. When it fails, show the first error that matters, fix it if the change caused it, and run it again. Never switch a check off to get past it.
2. Run `brk diff`. Add `--base <branch>` when the person names one.
3. Run `brk route parikshak`, and use the model that it names when this tool lets you choose one. Give `parikshak` the goal of the change and the done-when list of its card, and let it review `.barbarik/tmp/review.diff`. Do not tell it what you think of the change.
4. Check each finding against the code. Fix the ones that must be fixed, with a test for each. When you changed something, start again at step 1.
5. Go through the done-when list and say for each point what proves it.

End with one verdict, ready or not ready, then the checks that ran, the findings with what you did about them, and what nobody checked. When the change touches money, contracts, sign-in or secrets, say that a cloud model has to review it. When it is ready, name the next step: `/samarpana`.

Run `brk` as `npm run brk --` or `npx --no-install brk` when it is not on PATH.
