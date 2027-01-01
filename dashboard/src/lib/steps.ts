// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/** From an idea to a release, in the order of the guide. */
export const STEPS: {
  title: string;
  name: string;
  about: string;
  values?: Record<string, string>;
}[] = [
  { title: "Write an issue", name: "gh:issue:create", about: "Say what should change" },
  { title: "Start a branch", name: "gf:feature:start", about: "From the newest develop" },
  { title: "Run the checks", name: "check", about: "The ones that GitHub runs" },
  { title: "Commit", name: "git:commit", about: "Save your work", values: { "--all": "" } },
  { title: "Describe it", name: "changeset:add", about: "For the changelog" },
  { title: "Ask for a review", name: "gf:feature:publish", about: "Push and open the request" },
  { title: "Merge", name: "gh:pr:review:merge", about: "When its checks are green" },
  { title: "Release", name: "gf:release:start", about: "A new version, from develop" },
];
