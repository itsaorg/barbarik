---
name: brk-status
description: "Shows where the work stands: claimed cards, open pull requests and what waits for a person. Use it when somebody asks what the agents are doing or what needs them."
---

Show where the work stands, and change nothing.

1. Inside a repo, run `brk info`. Outside one, run `brk ws:status` when the folder holds several repos, or ask which repo is meant.
2. Run `vk gh:issue:list --status in-progress --assignee @me` for the cards that somebody works on.
3. Run `vk gh:pr:list --author @me` for the open pull requests, and `vk gh:pr:list --reviewer @me` for the reviews that wait.
4. Run `brk next` for the cards that are ready.

Answer in this order, and leave out what is empty:

- What waits for the person: a review, a decision, a failed check or a conflict, each with its link.
- What runs now: the card, the agent and the device.
- What is ready to start, at most five cards.

When a command fails, say which one and why, and go on with the rest.
