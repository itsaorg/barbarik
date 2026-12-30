---
name: write-tests
description: "How to write tests for behavior and edge cases that fail for the right reason. Always use it before you write a test, when somebody asks to add tests or raise coverage, or when new code has none."
argument-hint: "[file, function or feature]"
---

Write tests that would catch a real mistake.

1. Look at the tests that are there, and use the same runner, layout and helpers.
2. List what can go wrong: the normal case, each error that the code reports, the limits such as empty, one, too many and zero, and each bug that was fixed before.
3. Name each test after the behavior, such as "rejects a negative amount".
4. Test through the public way in, and compare exact values. Fake only what is slow or outside, such as the network, the clock or another program.
5. Break the code on purpose for a moment, and see the test fail. Then put the code back. A test that cannot fail is worth nothing.
6. Whatever a test creates, it removes, also when it fails: files, folders, processes and records.

Never change the expected value to what the code happens to return. When the code is wrong, say so.

End with the cases that are covered now, the ones you left out and why, and the result of `vk check`.
