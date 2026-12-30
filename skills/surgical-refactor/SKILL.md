---
name: surgical-refactor
description: "How to change the structure of code and keep its behavior exactly the same. Always use it before the first edit when somebody asks to refactor, rename, extract, move, inline or simplify code, also for a small change."
argument-hint: "[code and what should be better]"
---

Improve the structure of code, and prove that it still does the same.

1. Run the tests that cover this code. When there are none, first write a test for what the code does today, also when that looks wrong.
2. Do one kind of change at a time: rename, extract, move or inline. Run the tests after each one.
3. Before you delete code, prove that nobody uses it, also not by its name in a string.
4. Keep the public exports, error messages and file formats as they are, unless the person asked for something else.
5. When you find a bug, leave it as it is and report it. A fix is a change of its own.

Leave code that has nothing to do with this alone, and do not format it.

End with what is simpler now, the size of the diff, the tests that prove the same behavior, and the bugs you saw.
