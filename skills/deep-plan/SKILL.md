---
name: deep-plan
description: "Turns a large change into small steps in the right order, each with its own check. Use it for a feature across many files, a migration, or work that takes more than one session."
argument-hint: "[goal or issue number]"
disallowed-tools: Edit, Write, NotebookEdit
---

Plan a large change so that every step can be built, checked and merged alone. Do not build anything.

1. Write down the goal and how somebody can tell that it is reached. When that is not clear, stop and suggest `/prashna`.
2. Let `sutradhar` make the plan. Give it the goal, the limits, and the places in the code that matter.
3. For every contract that the plan changes, find out who uses it, as in `/blast-radius`.
4. Order the steps by what they need: types and contracts first, then what produces them, then what uses them, then docs.
5. Give each step the files it touches, the command that checks it, and how to undo it. Say which steps can run at the same time, because no file is in both.
6. Mark every step that cannot be undone. A person has to say yes to each one of those, on its own.

Answer with at most twelve numbered steps, and then what only a person can decide. When the plan should become cards, say that `vk gh:issue:create` makes them, and wait for a yes.
