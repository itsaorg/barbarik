// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { openCommand } from "@/lib/store";
import type { CommandInfo, ToolName } from "@/lib/types";
import { Empty } from "./ui";

const KINDS = { look: "Looks", change: "Changes", terminal: "Terminal" };

/** Commands as buttons that open their form. */
export const CommandList = ({
  items,
  empty,
}: {
  items: { tool: ToolName; command: CommandInfo }[];
  empty: string;
}) =>
  items.length === 0 ? (
    <Empty>{empty}</Empty>
  ) : (
    <ul className="command-list">
      {items.map(({ tool, command: { name, description, kind } }) => (
        <li key={`${tool} ${name}`}>
          <button
            type="button"
            onClick={() => {
              openCommand(tool, name);
            }}
          >
            <code>
              {tool} {name}
            </code>
            <span className="kind" data-kind={kind}>
              {KINDS[kind]}
            </span>
            <span className="quiet">{description}</span>
          </button>
        </li>
      ))}
    </ul>
  );
