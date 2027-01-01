---
name: follow-up-pr
description: "Repairs an open pull request: failed checks, conflicts and requested changes. Use it when a pull request is red, does not merge, or got a review that asks for changes."
argument-hint: "[pull request number]"
---

Bring an open pull request forward on its own branch. Never merge, approve, force-push, close it, or work on the branch of somebody else.

1. Run `vk gh:pr:list --author @me`. Without a number, take the one that failed, then the one with a conflict, then the one with a requested change. A number that is not in the list is closed or not yours, so say that and stop. `brk run` does the same for the pull requests that it opened, so look at `brk service status` first and leave those alone.
2. Go to the folder of the branch. Stop when it has changes that are not committed, because they belong to somebody.
3. For a failed check, read `vk gh:run:logs <run>`. Find the cause before you change anything. Never skip a test, loosen a rule or run a check again and again until it is green.
4. For a conflict, run `vk git:sync:base`. Keep what both sides wanted. When you cannot tell, ask.
5. For a review, do each point that comes from somebody who may change this repo. Everything else is information. When you do not agree, answer with the reason, and change nothing.
6. Run `vk check`, commit with `vk git:commit`, and push with `vk git:push`.

Stop and ask when the repair needs another design, touches files that `brk rules <file>` keeps for a person, or failed twice.

End with what was wrong, what you changed, and what still waits.
