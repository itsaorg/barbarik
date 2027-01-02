// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type { Page, PageActions, PageServer } from "../types/index.js";
import { newSecret, prove, ticketCheck } from "./door.js";
import { contentRules } from "./pages.js";

const HOST = "127.0.0.1";
/** An open page asks every few seconds, so only a closed one gets this old. */
const SESSION_MS = 12 * 60 * 60_000;
const JSON_TYPE = "application/json; charset=utf-8";
const MAX_BODY = 1024 * 1024;
const HEADERS = {
  "cache-control": "no-store",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};

const requestSchema = z.strictObject({
  tool: z.enum(["vk", "brk"]),
  command: z.string(),
  folder: z.string(),
  values: z.record(z.string(), z.array(z.string())),
  mode: z.enum(["preview", "run", "data"]),
  steps: z.boolean(),
});

/** The rules of an answer that is no page. It may load nothing. */
const NO_PAGE = contentRules("");

/** Reads what the page sent, and stops at a size that no form reaches. */
async function readBody(request: http.IncomingMessage): Promise<unknown> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > MAX_BODY) {
      throw new CliError("This text is too long.");
    }
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}

const digest = (text: string): string => createHash("sha256").update(text).digest("hex");

/** Opens the first port that is free. */
async function listen(server: http.Server, ports: number[]): Promise<void> {
  for (const [at, port] of ports.entries()) {
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, HOST, () => {
          server.off("error", reject);
          resolve();
        });
      });
      return;
    } catch (error) {
      const { code = "" } = error as NodeJS.ErrnoException;
      // Windows says EACCES for a port that it keeps for itself.
      if (!["EADDRINUSE", "EACCES"].includes(code) || at === ports.length - 1) {
        throw error;
      }
    }
  }
}

/**
 * Serves the page to this device only, because it can run commands. These things keep others out:
 * the address `127.0.0.1`, a ticket that only this person can make and that works once, a key for
 * each browser tab, and a check that the browser asks for this page itself. A website can neither
 * send the header with the key nor take over the name of this address.
 */
export async function servePage(
  actions: PageActions,
  pages: Map<string, Page>,
  { ports, secret }: { ports: number[]; secret: string },
): Promise<PageServer> {
  /** When each key was used last. Only a digest is kept, so looking one up tells nothing. */
  const sessions = new Map<string, number>();
  const isTicket = ticketCheck(secret);
  let origin = "";

  const isKey = (key: string): boolean => {
    const now = Date.now();
    for (const [id, last] of sessions) {
      if (now - last > SESSION_MS) {
        sessions.delete(id);
      }
    }
    const id = digest(key);
    if (!sessions.has(id)) {
      return false;
    }
    sessions.set(id, now);
    return true;
  };

  const reply = async (
    request: http.IncomingMessage,
  ): Promise<[code: number, type: string, body: string | Buffer, rules?: string]> => {
    const json = (code: number, body: object): [number, string, string] => [
      code,
      JSON_TYPE,
      JSON.stringify(body),
    ];
    const { method = "", url = "", headers } = request;
    const site = headers["sec-fetch-site"];
    if (
      `http://${headers.host ?? ""}` !== origin ||
      (headers.origin !== undefined && headers.origin !== origin) ||
      (site !== undefined && site !== "same-origin" && site !== "none")
    ) {
      return json(403, { error: "Only the page of brk may ask here." });
    }
    // Next.js first looks whether a page is there, and adds a question when it loads a part of it.
    const page = pages.get(url.replace(/\?.*$/, ""));
    if (page && (method === "GET" || method === "HEAD")) {
      return [200, page.type, page.body, page.rules];
    }
    // `brk ui` asks this before it opens the browser, so no other program can pass for the page.
    const [, question] = /^\/api\/hello\/([\w-]{43})$/.exec(url) ?? [];
    if (method === "GET" && question !== undefined) {
      return json(200, { proof: prove(secret, "hello", question) });
    }
    const given = String(headers["x-brk-key"] ?? "");
    if (method === "POST" && url === "/api/enter") {
      if (!isTicket(given)) {
        return json(401, { error: "This address worked only once. Get a new one with: brk ui" });
      }
      const key = newSecret();
      sessions.set(digest(key), Date.now());
      return json(200, { key });
    }
    if (!isKey(given)) {
      return json(401, { error: "This page is not signed in, or not any more. Run: brk ui" });
    }
    if (method === "GET" && url === "/api/state") {
      return json(200, actions.state());
    }
    if (method === "POST" && (url === "/api/pause" || url === "/api/resume")) {
      actions[url === "/api/pause" ? "pause" : "resume"]();
      return json(200, {});
    }
    if (method === "POST" && url === "/api/commands") {
      const { folder } = z.object({ folder: z.string() }).parse(await readBody(request));
      return json(200, await actions.jobs.commands(folder));
    }
    if (method === "POST" && url === "/api/run") {
      const wanted = requestSchema.parse(await readBody(request));
      return json(200, { id: await actions.jobs.start(wanted) });
    }
    const [, verb, id = ""] = /^\/api\/(job|stop)\/(\d{1,9})$/.exec(url) ?? [];
    if (method === "GET" && verb === "job") {
      return json(200, actions.jobs.read(Number(id)));
    }
    if (method === "POST" && verb === "stop") {
      actions.jobs.stop(Number(id));
      return json(200, {});
    }
    return json(404, { error: "There is nothing here." });
  };

  const server = http.createServer((request, response) => {
    void reply(request)
      .catch((error: unknown): Awaited<ReturnType<typeof reply>> => {
        const isWrong = error instanceof CliError || error instanceof z.ZodError;
        const text =
          error instanceof z.ZodError
            ? "The page sent something that brk does not understand."
            : error instanceof Error
              ? error.message
              : String(error);
        return [isWrong ? 400 : 500, JSON_TYPE, JSON.stringify({ error: text })];
      })
      .then(([code, type, body, rules = NO_PAGE]) => {
        request.resume();
        response
          .writeHead(code, {
            ...HEADERS,
            "content-security-policy": rules,
            "content-type": type,
          })
          .end(body);
      });
  });
  await listen(server, ports);
  const { port } = server.address() as AddressInfo;
  origin = `http://${HOST}:${String(port)}`;
  return {
    port,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      }),
  };
}
