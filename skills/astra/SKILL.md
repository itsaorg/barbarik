---
name: astra
description: "Says which subagent and model fit a task on this machine, and why. Use it when somebody asks which model or subagent to use, or wants to save tokens."
argument-hint: "[task]"
---

Choose who does a task, before anybody does it. Do not start the task.

1. Choose the subagent: `chari` finds something, `shilpi` builds something, `parikshak` reviews a change, and `sutradhar` plans.
2. Run `brk info` to see the models of that subagent, in order.
3. Take the first model on the list that this machine and this tool can run. A local model may read only files that Git tracks, and never `.envs/`, `data/` or keys. Changes to money, contracts, sign-in or secrets always go to a cloud model.

Answer in three lines: the subagent, the model, and the reason, with every model you skipped and why.

Run `brk` as `npm run brk --` or `npx --no-install brk` when it is not on PATH.
