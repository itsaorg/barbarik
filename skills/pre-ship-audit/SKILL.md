---
name: pre-ship-audit
description: "Goes through the branch and finds what does not belong in a pull request, without changing it. Use it to look for stray files, secrets, missing changesets, old docs or mixed changes before a review."
argument-hint: "[base branch]"
disallowed-tools: Edit, Write, NotebookEdit
---

Check whether the branch is tidy enough for a review. Change nothing. `/pariksha` checks whether the code is right, and this skill checks everything around it.

1. Run `brk diff`, and add `--base <branch>` when the person names one. Read `.barbarik/tmp/review.diff` and the commits since the base.
2. Look for files that do not belong there: build output, debug code, private notes, large files, and changes that only format code.
3. Look for secrets, private names and private links, also in the commit messages. Name the place, and never repeat the secret.
4. Check that the change does one thing, and that the commit messages follow the rules of the repo.
5. Check that the docs, help texts and examples still say what the code does.
6. Check that there is a changeset when users notice the change, and that its kind is right. `vk changeset:status` shows them.

Answer with what must change first and then what could be better, each with its `path:line`. When a secret is in a commit, say that it has to be replaced where it was issued, because removing the line does not help.
