// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, UpdateState } from "../types/index.js";
import { notify } from "../util/notify.js";
import { launchVk } from "../vk/call.js";
import { findVk, isAtLeast, MIN_VK_UPDATES } from "../vk/find.js";
import { changeUpdates, isLater, openUpdates, readUpdates, showUpdate } from "./state.js";

const LOOK_MS = 5 * 60_000;
const SHOWN = 3;

const listSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      kind: z.enum(["tool", "app"]),
      version: z.string().nullable(),
      latest: z.string().nullable(),
      hasUpdate: z.boolean(),
    }),
  ),
});

/** Asks vk which tools and apps have a newer version, and keeps the answer. It installs nothing. */
export async function checkUpdates(context: CliContext): Promise<UpdateState> {
  const { version } = findVk(context.home, context);
  if (!isAtLeast(version, MIN_VK_UPDATES)) {
    throw new CliError(
      `Updates need vk ${MIN_VK_UPDATES} or newer. Get it with: npm install --global @itsaorg/vishwakarma@latest`,
    );
  }
  const args = ["machine", "list", "--updates"];
  const { data } = await launchVk(context.home, args, listSchema, context, { timeoutMs: LOOK_MS });
  const updates = data.items.flatMap(({ id, title, kind, version, latest, hasUpdate }) =>
    hasUpdate && latest !== null ? [{ id, title, kind, version, latest }] : [],
  );
  return changeUpdates(context.home, () => ({ checkedAt: new Date().toISOString(), updates }));
}

/** Tells the person about updates that are new to them, or that they wanted to hear about now. */
export function tellUpdates(context: CliContext): void {
  const state = readUpdates(context.home);
  if (isLater(state)) {
    return;
  }
  const open = openUpdates(state);
  const isNew = open.some(({ id, latest }) => state.told[id] !== latest);
  if (open.length === 0 || (!isNew && state.laterUntil === null)) {
    return;
  }
  const names = open.slice(0, SHOWN).map(showUpdate).join(", ");
  const more = open.length > SHOWN ? ` and ${String(open.length - SHOWN)} more` : "";
  notify(
    open.length === 1 ? "An update is ready" : `${String(open.length)} updates are ready`,
    `${names}${more}. Nothing is installed without you. Choose with: brk ui`,
    context,
  );
  changeUpdates(context.home, () => ({
    told: Object.fromEntries(open.map(({ id, latest }) => [id, latest])),
    laterUntil: null,
  }));
}
