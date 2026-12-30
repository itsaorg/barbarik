---
name: verify-quiet
description: "Runs all checks of the repo and shows only what failed. Use it after an edit, before saying that something is done, or when somebody asks whether the checks pass."
argument-hint: ""
---

Run the real checks, and keep the answer small.

1. Run `vk check` in every repo that you changed. It runs the check task of that repo. When the output is long, write it to a file in `.barbarik/tmp/` and read only the end and the errors.
2. When all of it passes, answer with one line: what ran and how many tests passed.
3. When something fails, show the first error that matters with its `path:line`, and say whether the change caused it.
4. Fix it only when the person asked for a finished change. Then run everything again, not only the part that failed.

Never say that something passes when you did not see it pass after the last edit. Say which checks could not run here, and why. Never paste the log of a check that passed.
