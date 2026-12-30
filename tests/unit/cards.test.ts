// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { branchOf, fits } from "../../src/cards/match.js";
import { card } from "../cards.js";

describe("cards", () => {
  it("fit an agent and a role", () => {
    expect(fits(card, {})).toBe(true);
    expect(fits(card, { agent: "claude", role: "shilpi" })).toBe(true);
    expect(fits({ ...card, agent: "agy" }, { agent: "claude" })).toBe(false);
    expect(fits({ ...card, role: "chari" }, { role: "shilpi" })).toBe(false);
    expect(fits({ ...card, status: "blocked" }, {})).toBe(false);
  });

  it("get a branch name that vk accepts", () => {
    const name = (title: string) => branchOf({ ...card, title }).name;
    expect(name("✨ FR: Add login")).toBe("7-add-login");
    expect(name("Über die Brücke: Teil 2!")).toBe("7-uber-die-brucke-teil-2");
    expect(name("प्रश्न")).toBe("7-card");
    expect(name(`a ${"long ".repeat(20)}`)).toMatch(/^.{1,50}(?<!-)$/);
    expect(branchOf({ ...card, labels: ["✨ type:bug"] }).type).toBe("bugfix");
  });
});
