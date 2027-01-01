// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, Said, Talk } from "../types/index.js";

const LAST = 30;
/** Notes that vk keeps on a card. They say nothing about the task. */
const VK_NOTE = /<!-- vk-(?:claim|release)/;
const QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issueOrPullRequest(number: $number) {
      ... on Issue { title body author { login } comments(last: ${String(LAST)}) { nodes { author { login } body isMinimized } } }
      ... on PullRequest { title body author { login } comments(last: ${String(LAST)}) { nodes { author { login } body isMinimized } } }
    }
  }
}`;

const author = z.object({ login: z.string() }).nullable();
const shape = z.object({
  data: z.object({
    repository: z.object({
      issueOrPullRequest: z.object({
        title: z.string(),
        body: z.string(),
        author,
        comments: z.object({
          nodes: z.array(z.object({ author, body: z.string(), isMinimized: z.boolean() })),
        }),
      }),
    }),
  }),
});

/** Whether somebody may change a repo. Without a clear answer, they may not. */
export function canWrite(repo: string, login: string, root: string, context: CliContext): boolean {
  const address = `repos/${repo}/collaborators/${encodeURIComponent(login)}/permission`;
  const { code, stdout } = context.exec("gh", ["api", address, "--jq", ".permission"], root);
  return code === 0 && ["admin", "write"].includes(stdout.trim());
}

/** Reads what people wrote on a card, and who of them may change the repo. */
export function readTalk(root: string, repo: string, number: number, context: CliContext): Talk {
  const [owner = "", name = ""] = repo.split("/");
  const { code, stdout, stderr } = context.exec(
    "gh",
    [
      ...["api", "graphql", "-f", `query=${QUERY}`],
      ...["-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `number=${String(number)}`],
    ],
    root,
  );
  let raw: unknown = null;
  try {
    raw = JSON.parse(stdout);
  } catch {
    // The check below says what is wrong.
  }
  const reply = shape.safeParse(raw);
  if (code !== 0 || !reply.success) {
    throw new CliError(`Could not read ${repo}#${String(number)} from GitHub. ${stderr.trim()}`);
  }
  const { title, body, author: writer, comments } = reply.data.data.repository.issueOrPullRequest;
  const known = new Map<string, boolean>();
  const said = (who: { login: string } | null, text: string): Said => {
    const login = who?.login ?? null;
    if (login !== null && !known.has(login)) {
      known.set(login, canWrite(repo, login, root, context));
    }
    return { login, canWrite: login !== null && known.get(login) === true, text };
  };
  return {
    title,
    card: said(writer, body),
    comments: comments.nodes
      .filter((item) => !item.isMinimized && !VK_NOTE.test(item.body))
      .map((item) => said(item.author, item.body)),
  };
}
