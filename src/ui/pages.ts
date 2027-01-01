// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import type { Page } from "../types/index.js";
import { ownRoot } from "../util/own-package.js";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
};

export const PAGES_FOLDER = path.join(ownRoot, "dashboard", "out");

/**
 * What a page may load: only its own files, and the scripts that were in it when it was built.
 * Next.js writes those into the page, so each one is allowed by its hash and nothing else is.
 */
export function contentRules(html: string): string {
  const scripts = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)];
  const hashes = new Set(
    scripts.map(
      ([, text = ""]) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`,
    ),
  );
  return [
    "default-src 'none'",
    ["script-src 'self'", ...hashes].join(" "),
    "style-src 'self'",
    "connect-src 'self'",
    "img-src 'self' data:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * Reads every file that Next.js built, by its address. Only these addresses exist, so no request
 * can name another file of this device.
 */
export function readPages(folder = PAGES_FOLDER): Map<string, Page> {
  if (!existsSync(path.join(folder, "index.html"))) {
    throw new CliError(
      `The pages of brk ui are missing in ${folder}. Build them with: npm run dashboard:build`,
    );
  }
  const pages = new Map<string, Page>();
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    const type = TYPES[path.extname(entry.name)];
    if (!entry.isFile() || type === undefined) {
      continue;
    }
    const file = path.join(entry.parentPath, entry.name);
    const address = `/${path.relative(folder, file).replaceAll(path.sep, "/")}`;
    const body = readFileSync(file);
    const page = {
      type,
      body,
      rules: contentRules(type.startsWith("text/html") ? body.toString() : ""),
    };
    pages.set(address, page);
    // On Windows, Next.js makes folders out of these names, and the browser asks with dots.
    pages.set(
      address.replace(/(?<=\/)__next\..*$/, (name) => name.replaceAll("/", ".")),
      page,
    );
    if (address.endsWith("/index.html")) {
      const short = address.slice(0, -"index.html".length);
      pages.set(short, page);
      if (short !== "/") {
        pages.set(short.slice(0, -1), page);
      }
    }
  }
  return pages;
}
