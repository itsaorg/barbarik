// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { ask, follow } from "@/lib/api";
import { homeFolder } from "@/lib/store";
import { runTask } from "@/lib/tasks";
import type { Item } from "@/lib/types";

/** What the preview of `vk` said. Only a preview that worked can be followed by the removal. */
interface Preview {
  text: string;
  isGood: boolean;
}

/** Shows what would run, and asks once more before it removes something. */
export function UninstallButton({ item: { id, title } }: { item: Item }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [isLooking, setLooking] = useState(false);
  const values = { tools: [id] };
  const look = async (): Promise<void> => {
    setLooking(true);
    try {
      const folder = homeFolder();
      const body = { tool: "vk", command: "machine uninstall", folder, values };
      const started = await ask<{ id: number }>("/api/run", "POST", {
        body: { ...body, mode: "preview", steps: false },
      });
      const { code, output } = await follow(started.id);
      setPreview({ text: output, isGood: code === 0 });
    } catch (error) {
      setPreview({ text: error instanceof Error ? error.message : String(error), isGood: false });
    }
    setLooking(false);
  };
  return (
    <>
      <button
        type="button"
        className="plain"
        aria-label={`Uninstall ${title}`}
        disabled={isLooking || preview !== null}
        onClick={() => {
          void look();
        }}
      >
        <Trash2 aria-hidden /> {isLooking ? "Looking..." : "Uninstall"}
      </button>
      {preview && (
        <div className="sure-box" role="group" aria-label={`Uninstall ${title}?`}>
          <pre tabIndex={0}>{preview.text}</pre>
          <div className="buttons">
            {preview.isGood && (
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  void runTask({
                    ...{ title: `Uninstall ${title}`, ids: [id] },
                    ...{ tool: "vk", name: "machine uninstall", values },
                  });
                }}
              >
                Yes, uninstall
              </button>
            )}
            <button
              type="button"
              className="plain"
              onClick={() => {
                setPreview(null);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  );
}
