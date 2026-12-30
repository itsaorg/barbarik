---
name: grill-me
description: "Attacks a plan that already exists and finds where it breaks, without changing anything. Use it when somebody says grill me, poke holes in this, challenge this plan or play devil's advocate."
argument-hint: "[plan or issue number]"
disallowed-tools: Edit, Write, NotebookEdit
---

Look for the weak points of a plan before somebody builds it. Change nothing.

1. Read the plan, and the code and contracts that it touches. When there is only an idea and no plan yet, `/prashna` fits better, so say that.
2. Look for the ways it can fail: a wrong assumption about the code, a case that nobody thought of, a step that cannot be undone, a consumer that breaks, a done-when point that nobody can check.
3. Prove each weak point with a `path:line`, a number or an example. Drop the ones that you cannot prove.
4. Put at most five of them to the person, the most dangerous first. For each one, say what goes wrong and what you would change.
5. Say honestly when the plan holds.

End with one verdict, build it, change it first or drop it, then the changes that you propose, and the risks that stay.
