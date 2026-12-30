---
"@itsaorg/barbarik": minor
---

✨ Add the brk command

- [✨ Added](#-added)
- [📌 Good to know](#-good-to-know)

#### ✨ Added

- ✨ `brk` and `barbarik`, with `--yes`, `--json`, `--dry-run` and `--verbose`
- ✨ `.barbarik/brk.json` names the models of each subagent. `brk config init`, `validate` and `schema` work with it
- ✨ `brk info` shows the repo, the config and the vk it uses
- ✨ One place that runs vk, reads its JSON and keeps its exit code

#### 📌 Good to know

- 📌 The types for run records and add-ons are there, but nothing uses them yet
