---
name: astra
description: "Says which subagent and model fit a task on this machine, and why. Use it when somebody asks which model or subagent to use, or wants to save tokens."
argument-hint: "[task]"
---

Choose who does a task, before anybody does it. Do not start the task.

1. Choose the subagent: `chari` finds something, `shilpi` builds something, `parikshak` reviews a change, and `sutradhar` plans.
2. Run `brk route <subagent>`. Add `--file <path>` for each file that the task needs. For `parikshak` it looks at the change on this branch by itself.
3. Take the model that it names. Never pass over a reason it gives, such as a change to money, contracts, sign-in or secrets that a cloud model has to review.
4. When `chari` gets a local model, the task can run with `brk scout "<question>"`, which costs no cloud tokens.

Answer in three lines: the subagent, the model, and the reason, with every model you skipped and why.

Run `brk` as `npm run brk --` or `npx --no-install brk` when it is not on PATH.
