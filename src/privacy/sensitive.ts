// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { BranchChange } from "../types/index.js";

/** Words that show a change is about money, contracts, sign-in or secrets. */
const TOPICS: Record<string, string[]> = {
  money: [
    "money price pricing payment payments pay payout billing invoice invoices checkout refund",
    "refunds currency tax wallet stripe paypal razorpay subscription balance ledger",
  ],
  contracts: ["contract contracts agreement solidity escrow"],
  "sign-in": [
    "auth authn authz authenticate authentication authorize authorization login logout signin",
    "signup oauth oidc saml sso jwt session sessions password passwords passkey permission",
    "permissions role roles rbac csrf cors cookie cookies",
  ],
  secrets: [
    "secret secrets credential credentials token tokens apikey encrypt encryption decrypt cipher",
    "crypto hmac signature certificate keystore",
  ],
};
const TOPIC_OF = new Map(
  Object.entries(TOPICS).flatMap(([topic, lines]) =>
    lines.flatMap((line) => line.split(" ").map((word) => [word, topic] as const)),
  ),
);

/** Finds the first word about a sensitive topic. `userLogin` and `user_login` both have two words. */
function findTopic(text: string): { word: string; topic: string } | null {
  const words = text.replace(/([a-z0-9])([A-Z])/g, "$1 $2").match(/[A-Za-z]+/g) ?? [];
  for (const word of words) {
    const topic = TOPIC_OF.get(word.toLowerCase());
    if (topic) {
      return { word, topic };
    }
  }
  return null;
}

/**
 * Says why a change needs a cloud reviewer, or null. It looks at the names of the files and at
 * the lines that changed. One harmless match too many is better than one that is missed.
 */
export function whySensitive({ files, untracked, text }: BranchChange): string | null {
  for (const file of [...files, ...untracked]) {
    const found = findTopic(file);
    if (found) {
      return `${file} is about ${found.topic}`;
    }
  }
  // Only counts lines below a `@@`. The lines above it start with + and - too, but are names.
  let inside = false;
  for (const line of text.split("\n")) {
    if (line.startsWith("diff --git ") || line.startsWith("@@")) {
      inside = line.startsWith("@@");
      continue;
    }
    const found = inside && /^[+-]/.test(line) ? findTopic(line) : null;
    if (found) {
      return `a changed line has the word "${found.word}", which is about ${found.topic}`;
    }
  }
  return untracked.length > 0
    ? `Git does not track ${untracked[0] ?? ""} yet, so nobody checked what is in it`
    : null;
}
