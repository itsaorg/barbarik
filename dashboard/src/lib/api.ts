// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { JobDetail } from "./types";

const POLL_MS = 400;
const KEY = "key";

export const setKey = (key: string): void => {
  sessionStorage.setItem(KEY, key);
};

/** Asks brk. The key goes into a header, which no other website can send. */
export async function ask<T>(
  path: string,
  method: "GET" | "POST" = "GET",
  { secret, body }: { secret?: string; body?: unknown } = {},
): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: { "x-brk-key": secret ?? sessionStorage.getItem(KEY) ?? "" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const answer = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(answer.error ?? "brk refused this.");
  }
  return answer;
}

/** Waits for a command that runs. `onChange` sees it after each look, and can end the wait. */
export async function follow(
  id: number,
  onChange: (job: JobDetail) => boolean = () => true,
): Promise<JobDetail> {
  for (;;) {
    const job = await ask<JobDetail>(`/api/job/${String(id)}`);
    if (!onChange(job) || !job.isRunning) {
      return job;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
