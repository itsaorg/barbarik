---
name: check-deploy
description: "Checks whether a release or a deploy really arrived and works, with commands that only read. Use it after a release, a publish or a deploy, or when somebody asks whether a version is live."
argument-hint: "[version or environment]"
---

Prove that what was shipped is live and works. Only read. Never deploy, roll back, publish, restart, or change a setting, also when something is broken.

1. Say what should be live: the version, the commit, and where. Take it from the tag and the changelog, not from memory.
2. Check the workflow with `vk gh:release:status <tag>` or `vk gh:run:watch <workflow> <branch>`. A green run alone is no proof.
3. Look at the real thing. For a package, compare `npm view <name> version` and run it in an empty temp folder, which you remove afterwards. For a service, ask its health address and compare the version or the commit that it reports.
4. Try the most important change of this version once, in a way that changes no data.
5. Compare with the time before: new errors in the logs, slower answers, a missing file.
6. Check that `main` is back in `develop`, and that the docs name the new version.

Stop at once when production is broken. Say what you see, since when, and how to go back, and let the person decide. `/safe-ops` is for the way back.

End with works, works with problems, or broken, and one proof for each claim. Name what you could not check.
