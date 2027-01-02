// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { useInventory } from "@/lib/inventory";
import { askAgain } from "@/lib/store";
import { Inventory } from "@/components/inventory";
import { PageHead, Waiting } from "@/components/ui";

export default function Apps() {
  const { data, problem, isLoading } = useInventory();
  return (
    <>
      <PageHead
        title="Apps"
        about="Popular apps that vk can install here. Nothing is installed or updated without your click."
      >
        <button type="button" className="plain" onClick={askAgain} disabled={isLoading}>
          {isLoading ? "Looking..." : "Look again"}
        </button>
      </PageHead>
      {data ? (
        <Inventory items={data.items.filter(({ kind }) => kind === "app")} what="apps" />
      ) : (
        <Waiting
          problem={problem}
          text="Asking your package managers what is installed. This takes up to half a minute."
        />
      )}
    </>
  );
}
