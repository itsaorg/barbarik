---
"@itsaorg/barbarik": minor
---

🖥️ The dashboard belongs to your computer

- [✨ Added](#-added)
- [♻️ Changed](#️-changed)
- [🔒 Security](#-security)

#### ✨ Added

- ✨ Barbarik serves the dashboard in the background, always at the same address of your device. No repo is needed
- ✨ The page no longer stands still while Barbarik asks GitHub for work

#### ♻️ Changed

- ♻️ brk ui only opens the browser, and starts Barbarik when it does not run. It asks before it turns it on
- ♻️ The page offers the repos on your watch list. The folder where you run brk ui no longer counts
- ♻️ Close the tab when you are done. There is no Ctrl+C any more

#### 🔒 Security

- 🔒 The browser signs in with an address that works once, within a minute, and each tab gets its own key
- 🔒 brk ui checks that the page really is Barbarik before it opens the browser
