// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

const HIDDEN = "[hidden]";
/** The shapes of the tokens that the programs `brk` runs can print. */
const TOKENS = [
  /\bgh[a-z]_\w{16,}/g,
  /\bgithub_pat_\w{16,}/g,
  /\bnpm_\w{16,}/g,
  /\b(?:sk|xai|hf|glpat|xox[a-z])[-_][\w-]{16,}/g,
  /\bAIza[\w-]{30,}/g,
  /\bAKIA[A-Z\d]{16}\b/g,
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
];

/** Takes only what looks like a real token out, so that a text about tokens stays readable. */
export const hideTokens = (text: string): string =>
  TOKENS.reduce((result, token) => result.replace(token, HIDDEN), text);

/** Takes tokens and passwords out of a text that people will see. */
export function redact(text: string): string {
  return hideTokens(text)
    .replace(/(:\/\/)[^\s/@]+@/g, `$1${HIDDEN}@`)
    .replace(/\b(bearer|basic)\s+[\w+/=.~-]{8,}/gi, `$1 ${HIDDEN}`)
    .replace(
      /(["']?[\w-]*(?:_authToken|token|password|passwd|secret|api_?key)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s"',;&]+)/gi,
      `$1${HIDDEN}`,
    );
}
