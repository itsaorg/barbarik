---
name: root-cause-debug
description: "Finds the real cause of a failure with proof, and only then fixes it. Use it when something fails, crashes, hangs, is flaky or gives a wrong result, also in CI."
argument-hint: "[error, test or run]"
---

Prove what causes a failure before you change anything.

1. Make it fail again with the smallest command you can find. For a failed run on GitHub, read `vk gh:run:logs <run>` first. When it does not fail again, say so, and find out what is different there.
2. Read the first error, not the last one. Let `chari` go through a long log.
3. Write down at most three possible causes, and for each one what you would see if it were true. Test the cheapest one first.
4. When it worked before, compare with the last good commit.
5. Fix the cause. Add a test that fails without the fix. Then run the command from step 1 again.

Never hide a failure with a retry, a longer wait, a wide catch or a skipped test. After three wrong guesses, stop and say what you know and what you ruled out.

End with the cause, what proves it, the fix and the test. Say when you only found where it fails, and not why.
