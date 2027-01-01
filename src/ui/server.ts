// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type { PageActions, PageServer } from "../types/index.js";

const HOST = "127.0.0.1";
const TICKET_MS = 60_000;
const MAX_BODY = 1024 * 1024;
const PAGES: Record<string, [file: string, type: string]> = {
  "/": ["index.html", "text/html"],
  "/page.css": ["page.css", "text/css"],
  "/page.js": ["page.js", "text/javascript"],
  "/shared.js": ["shared.js", "text/javascript"],
  "/work.js": ["work.js", "text/javascript"],
  "/commands.js": ["commands.js", "text/javascript"],
};
const HEADERS = {
  "cache-control": "no-store",
  "content-security-policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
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

const newKey = (): string => randomBytes(32).toString("base64url");
const digest = (text: string): Buffer => createHash("sha256").update(text).digest();
/** Takes the same time for every wrong key. */
const isSame = (a: string, b: string): boolean => timingSafeEqual(digest(a), digest(b));

/**
 * Serves the page to this device only, because it can run commands. Three things keep others out: the address `127.0.0.1`, a
 * key that is new at every start, and a check that the browser asks for this page itself. A
 * website can neither send the header with the key nor take over the name of this address.
 */
export async function servePage(actions: PageActions): Promise<PageServer> {
  const key = newKey();
  const tickets = new Map<string, number>();
  let origin = "";

  const reply = async (
    request: http.IncomingMessage,
  ): Promise<[code: number, type: string, body: string]> => {
    const json = (code: number, body: object): [number, string, string] => [
      code,
      "application/json",
      JSON.stringify(body),
    ];
    const { method = "", url = "", headers } = request;
    const site = headers["sec-fetch-site"];
    if (
      `http://${headers.host ?? ""}` !== origin ||
      (headers.origin !== undefined && headers.origin !== origin) ||
      (site !== undefined && site !== "same-origin" && site !== "none")
    ) {
      return json(403, { error: "Only the page of brk ui may ask here." });
    }
    const page = Object.hasOwn(PAGES, url) ? PAGES[url] : undefined;
    if (page && method === "GET") {
      const [file, type] = page;
      return [200, type, readFileSync(new URL(`../../ui/${file}`, import.meta.url), "utf8")];
    }
    const given = String(headers["x-brk-key"] ?? "");
    if (method === "POST" && url === "/api/enter") {
      const ends = tickets.get(given) ?? 0;
      tickets.delete(given);
      return ends > Date.now()
        ? json(200, { key })
        : json(401, { error: "This address worked only once. Open the one in the terminal." });
    }
    if (!isSame(given, key)) {
      return json(401, { error: "The key is missing or old. Open the address in the terminal." });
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
        return [isWrong ? 400 : 500, "application/json", JSON.stringify({ error: text })];
      })
      .then(([code, type, body]) => {
        request.resume();
        response
          .writeHead(code, { ...HEADERS, "content-type": `${type}; charset=utf-8` })
          .end(body);
      });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, HOST, resolve);
  });
  origin = `http://${HOST}:${String((server.address() as AddressInfo).port)}`;
  return {
    address: `${origin}/#key=${key}`,
    ticketAddress: () => {
      const ticket = newKey();
      tickets.set(ticket, Date.now() + TICKET_MS);
      return `${origin}/#ticket=${ticket}`;
    },
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      }),
  };
}
