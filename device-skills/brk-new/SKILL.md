---
name: brk-new
description: "Starts a new project with Vishwakarma and Barbarik set up from the first commit. Use it when somebody wants to begin an app, a library or an API."
argument-hint: "[what you want to build]"
---

Start a new project that people and agents can work in from the first commit.

1. Ask what it is for, its name, and where the folder goes, unless the person already said so.
2. Choose a blueprint and say why: `@itsaorg/ts-blueprint` for a TypeScript library, `@itsaorg/hono-blueprint` for an API, `@itsaorg/expo-blueprint` for a phone app, and `@itsaorg/electron-blueprint` for a desktop app. When none fits, use an empty folder.
3. Show the plan with every command and wait for a yes.
4. With a blueprint, run `npx <blueprint> init <name>`. In an empty folder, run `vk config init` and then `brk config init`.
5. Inside the new folder, run `brk init --dry-run`, show it, and then run `brk init --yes`.
6. Run the checks with `vk check` and fix what fails.
7. Ask before you put it on GitHub, and ask whether it should be public or private. Then run `vk gh:repo:create` with `--dry-run` first.

Never replace a file that is already there. End with the folder, what works, and what the person has to do next.
