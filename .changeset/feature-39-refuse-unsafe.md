---
"@itsaorg/barbarik": minor
---

🔒 Keep agents in their place

- [🔒 Security](#-security)

#### 🔒 Security

- 🔒 An agent runs without your tokens, and with `git push`, `gh` and npm signed out
- 🔒 Git settings and hooks that an agent changed are put back, and nothing is published
- 🔒 Each text from GitHub is marked with its author, and only people with write access can ask for something
- 🔒 Changes to workflows, hooks and rules open as a draft that names the files
- 🔒 `brk run` does not start in a repo whose `main` or `develop` takes direct pushes, unless you run `brk watch add --unprotected`
