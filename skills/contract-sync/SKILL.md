---
name: contract-sync
description: "How to change an API, event, schema, DTO, ABI or shared type together with everything that uses it. Always use it before the first edit when a field or type changes that two sides share, a producer and a consumer, in one repo or in several."
argument-hint: "[contract]"
---

Change a contract without leaving one side behind.

1. Find the one place that defines the contract, such as a shared package, a schema file, an ABI or an OpenAPI file. When two places define it, say so before you change anything.
2. Map who uses it, as in `/blast-radius`.
3. Decide whether old users keep working. When they do not, look for a way in two steps: add the new form, move everybody, and remove the old form later.
4. Change the definition first and create generated code again with the script of the repo. Never edit generated code by hand.
5. Change the users one by one. Test both sides with the same example: one side writes it, and the other side reads it.
6. Run `vk check` in every repo that changed.

Amounts and ids keep their exact type on both sides, such as `bigint` or a decimal string. Never loosen a type to make a user compile.

End with what changed on each side, whether it breaks somebody, and which repos have to be released together or in which order.
