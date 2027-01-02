---
"@itsaorg/barbarik": minor
---

✨ Stop pinning brk in new repos and enforce minVersion and trusted rules

- [✨ Added](#-added)
- [🔧 Changed](#-changed)
- [📌 Good to know](#-good-to-know)

#### ✨ Added

- ✨ minVersion in .barbarik/brk.json to name the oldest brk a repo works with; an older brk refuses with exit code 2 and prints the update command

#### 🔧 Changed

- 🔧 brk-add no longer tells agents to add @itsaorg/barbarik to package.json, while repos that already have it keep working
- 🔧 AGENTS.md, CLAUDE.md, .agents/skills/, .claude/skills/, .agents/agents/ and .claude/agents/ always need a person, are read from where the branch left its base branch on origin during brk run, stay out of commits, and are restored from HEAD if a run is cut off

#### 📌 Good to know

- 📌 Docs now explain what is global and what belongs to a repo
