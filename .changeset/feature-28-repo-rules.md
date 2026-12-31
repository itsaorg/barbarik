---
"@itsaorg/barbarik": minor
---

📏 Let a repo limit what agents may do

- [✨ Added](#-added)
- [📌 Good to know](#-good-to-know)

#### ✨ Added

- ✨ The `rules` part of `brk.json` has the agents that fit a repo, their limits, and the paths that need a person
- ✨ `brk rules` shows what is left after your own limits. The stricter one wins

#### 📌 Good to know

- 🔒 The rules are read from the default branch on origin, so a pull request cannot loosen them
