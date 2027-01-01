// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, PullState, PullTalk } from "../types/index.js";
import { callVk } from "../vk/call.js";
import { association, whoSaid } from "./talk.js";

const listSchema = z.object({
  pulls: z.array(
    z.object({
      number: z.int(),
      title: z.string(),
      url: z.string(),
      branch: z.string(),
      base: z.string(),
      commit: z.string(),
      draft: z.boolean(),
      checks: z.enum(["green", "failed", "pending", "none"]),
      conflict: z.boolean().nullable(),
    }),
  ),
});

/** The open pull requests that this person opened, or was asked to review. */
export const listPulls = (
  root: string,
  filter: "--author" | "--reviewer",
  context: CliContext,
): PullState[] => callVk(root, ["gh:pr:list", filter, "@me"], listSchema, context).data.pulls;

const QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      title body authorAssociation author { login }
      comments(last: 50) { nodes { author { login } authorAssociation body createdAt isMinimized } }
      reviews(last: 30) { nodes {
        author { login } authorAssociation body state submittedAt isMinimized
        comments(first: 50) { nodes { path line body } }
      } }
    }
  }
}`;
const author = z.object({ login: z.string() }).nullable();
const talkSchema = z.object({
  data: z.object({
    repository: z.object({
      pullRequest: z.object({
        title: z.string(),
        body: z.string(),
        author,
        authorAssociation: association,
        comments: z.object({
          nodes: z.array(
            z.object({
              author,
              authorAssociation: association,
              body: z.string(),
              createdAt: z.string(),
              isMinimized: z.boolean(),
            }),
          ),
        }),
        reviews: z.object({
          nodes: z.array(
            z.object({
              author,
              authorAssociation: association,
              body: z.string(),
              state: z.string(),
              submittedAt: z.string().nullable(),
              isMinimized: z.boolean(),
              comments: z.object({
                nodes: z.array(
                  z.object({ path: z.string(), line: z.int().nullable(), body: z.string() }),
                ),
              }),
            }),
          ),
        }),
      }),
    }),
  }),
});

/** A comment with this start is a request, also from the person who opened the pull request. */
const REQUEST = /^\s*brk:/i;

/** Reads what people wrote on a pull request, the oldest first. */
export function readPullTalk(
  root: string,
  repo: string,
  number: number,
  context: CliContext,
): PullTalk {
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
  const reply = talkSchema.safeParse(raw);
  if (code !== 0 || !reply.success) {
    throw new CliError(`Could not read ${repo}#${String(number)} from GitHub. ${stderr.trim()}`);
  }
  const pull = reply.data.data.repository.pullRequest;
  const said = whoSaid(repo, root, context);
  const comments = pull.comments.nodes
    .filter(({ isMinimized }) => !isMinimized)
    .map(({ author: who, authorAssociation: from, body, createdAt: at }) => {
      const note = said(who, from, body);
      return { ...note, at, asks: note.canWrite && REQUEST.test(body) };
    });
  const reviews = pull.reviews.nodes
    .filter(({ isMinimized, submittedAt }) => !isMinimized && submittedAt !== null)
    .map(({ author: who, authorAssociation: from, body, state, submittedAt, comments: lines }) => {
      const places = lines.nodes.map(
        ({ path, line, body: text }) =>
          `\n${path}${line === null ? "" : `:${String(line)}`}\n${text}`,
      );
      const note = said(who, from, [body, ...places].join("\n").trim());
      const asks = note.canWrite && (state === "CHANGES_REQUESTED" || REQUEST.test(body));
      return { ...note, at: submittedAt ?? "", asks };
    });
  return {
    title: pull.title,
    text: said(pull.author, pull.authorAssociation, pull.body),
    notes: [...comments, ...reviews].sort((a, b) => a.at.localeCompare(b.at)),
  };
}
