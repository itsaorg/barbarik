---
"@itsaorg/barbarik": patch
---

🩹 Run one update at a time, and let it finish

- [✨ Added](#-added)
- [🔧 Changed](#-changed)
- [🐛 Fixed](#-fixed)

#### ✨ Added

- ✨ -v shows the version, and -V still works

#### 🔧 Changed

- 🔧 brk ui lets a running update or installation finish before it ends. A second Ctrl+C leaves at once

#### 🐛 Fixed

- 🐛 Only one update runs at a time on a device. Another one waits for it
- 🐛 A program that was stopped shows as stopped, not as failed
- 🐛 The page starts with a watched repo when brk ui was not started in a repo
