---
name: safe-ops
description: "Prepares a change to real systems: the plan first, then a yes from a person, then the change. Use it before a deploy, a migration, or a change to infrastructure, a database, DNS, cloud settings or secrets."
argument-hint: "[change and target]"
---

Treat every change to a real system as one that cannot be undone.

1. Say which system it is, such as staging or production, and prove it with a command that only reads. Stop when you are not sure.
2. Use the scripts of the repo and their dry run. When there is no script, write down the exact commands, and do not run them yet.
3. Read the whole plan. List what it creates, changes and deletes. Something that is deleted or replaced goes to the top.
4. Say how to go back. Before a change to data, make sure that a backup exists and that it can be restored.
5. Ask for a yes that names the action and the target. A yes from before, or one for another target, does not count.
6. Do exactly what the plan said, one step at a time. Stop at the first surprise.
7. Check the result with a command that only reads.

Never print a secret. Let the person enter it where it belongs. Never use production to find a bug.

End with what changed, how you checked it, and how to go back.
