// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { renewClaim } from "../cards/vk-cards.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { Card, CliContext } from "../types/index.js";

/** How long a claim lasts without a sign of life. */
export const LEASE_MINUTES = 30;
const LEASE_MS = LEASE_MINUTES * 60_000;

/**
 * Renews a claim while the work goes on. `signal` comes when the claim no longer counts, or when
 * GitHub could not be reached for so long that it may have ended.
 */
export function keepClaim(
  root: string,
  card: Card,
  claim: string,
  context: CliContext,
): { signal: AbortSignal; end: () => void } {
  const controller = new AbortController();
  let renewed = Date.now();
  const timer = setInterval(() => {
    const now = Date.now();
    try {
      renewClaim(root, card, claim, context);
      renewed = now;
    } catch (error) {
      const isLost = error instanceof CliError && error.exitCode === ExitCode.blocked;
      if (isLost || Date.now() - renewed > LEASE_MS) {
        controller.abort();
      }
    }
  }, LEASE_MS / 3);
  return {
    signal: controller.signal,
    end: () => {
      clearInterval(timer);
    },
  };
}
