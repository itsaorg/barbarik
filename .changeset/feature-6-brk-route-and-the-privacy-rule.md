---
"@itsaorg/barbarik": minor
---

✨ Choose a model for each task

- [✨ Added](#-added)
- [🔧 Changed](#-changed)

#### ✨ Added

- ✨ `brk route` names the model that a subagent uses for a task, and every model it skipped with the reason
- ✨ `brk scout` lets a local model answer a question about the repo with tools that only read
- ✨ A local model can open only files that Git tracks, and never `.envs/`, `data/`, keys or credential files
- ✨ Changes to money, contracts, sign-in or secrets always go to a cloud reviewer

#### 🔧 Changed

- 🔧 `/astra` and `/pariksha` ask `brk route` for the model
