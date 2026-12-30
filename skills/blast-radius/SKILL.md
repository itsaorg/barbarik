---
name: blast-radius
description: "Finds everything that a change can break, before anybody makes it. Use it before a shared type, API, schema, script or setting changes, or when somebody asks what breaks if X changes or who uses X."
argument-hint: "[symbol, file, endpoint or setting]"
disallowed-tools: Edit, Write, NotebookEdit
---

Map what depends on one thing, and change nothing.

1. Name exactly what changes: the symbol, file, endpoint, schema, script or setting.
2. Let `chari` search this repo for imports, for the name in strings, and for generated code, docs, CI and scripts. A search for imports alone misses the most dangerous ones.
3. When this folder belongs to a workspace, `brk ws:status` lists its other repos. Search the ones that use this repo too.
4. Sort each hit: it breaks when it is built, it breaks only when it runs, or only the text gets old. Open the code when the name alone does not tell you.
5. Put the edits in an order in which the checks can pass after each step.

Answer with a table of `path:line`, kind and what goes wrong, the ones that only break at runtime first. Then give the order of the edits and the test that proves each one. Say where you did not look.
