// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { rmSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { BRK_FOLDER } from "../config/files.js";
import type { PageDoor } from "../types/index.js";
import { readJson } from "../util/read-json.js";
import { writeJson } from "../util/write-json.js";

const TICKET_MS = 60_000;
const FIRST_PORT = 20_000;
const PORTS = 10_000;
const TRIES = 5;

const schema = z.object({ port: z.int().min(1).max(65_535), secret: z.string().min(40) });

const fileOf = (home: string): string => path.join(home, BRK_FOLDER, "page.json");

export const newSecret = (): string => randomBytes(32).toString("base64url");

/**
 * The ports for the page of one person. It is always the first one, and the others are there for
 * when another program has it. They come from the home folder, so two people on one computer do not
 * meet. Systems give these numbers to nobody by themselves.
 */
export function portsOf(home: string): number[] {
  const number = createHash("sha256").update(path.resolve(home)).digest().readUInt32BE(0);
  return Array.from({ length: TRIES }, (_, at) => FIRST_PORT + ((number + at) % PORTS));
}

/** Where the page is, and the secret that proves it. Only this person can read the file. */
export const writeDoor = (home: string, door: PageDoor): void => {
  writeJson(fileOf(home), door);
};

export function readDoor(home: string): PageDoor | null {
  const found = schema.safeParse(readJson(fileOf(home)));
  return found.success ? found.data : null;
}

export const removeDoor = (home: string): void => {
  rmSync(fileOf(home), { force: true });
};

/** Proves that somebody knows the secret, without saying it. Each purpose has proofs of its own. */
export const prove = (secret: string, purpose: "hello" | "ticket", text: string): string =>
  createHmac("sha256", secret).update(`${purpose}:${text}`).digest("base64url");

/** Takes the same time for every wrong answer. */
export const isSame = (a: string, b: string): boolean =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** A word that opens the page once, within a minute. */
export function makeTicket(secret: string, now = Date.now()): string {
  const text = `${newSecret()}.${String(now + TICKET_MS)}`;
  return `${text}.${prove(secret, "ticket", text)}`;
}

/** Checks tickets, and remembers the used ones for as long as they would be good. */
export function ticketCheck(secret: string): (ticket: string) => boolean {
  const used = new Map<string, number>();
  return (ticket) => {
    const now = Date.now();
    for (const [old, until] of used) {
      if (until <= now) {
        used.delete(old);
      }
    }
    const [, text = "", word = "", until = "", proof = ""] =
      /^(([\w-]{43})\.(\d{13}))\.([\w-]{43})$/.exec(ticket) ?? [];
    const ends = Number(until);
    if (
      !isSame(proof, prove(secret, "ticket", text)) ||
      ends <= now ||
      ends > now + TICKET_MS ||
      used.has(word)
    ) {
      return false;
    }
    used.set(word, ends);
    return true;
  };
}
