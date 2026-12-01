/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The Flow view's layout in the real editor in a headless Chrome (ability-studio-flow-layout.mjs): with a rule open
// in the side panel, no rule row, diagram node or wire end and not the "What players read" box may be clipped or
// under the panel, and the page may not scroll sideways, as sentences and as the diagram, for every ability at
// 1280x800 and a sample at 1440x900.
//
// Opt-in because it needs a Chrome or Playwright browser:
//   ER_BROWSER=1 npx vitest run test/tests/elite-redux/editor/ability-studio-flow.browser.test.ts
// ER_SCREENSHOTS=<dir> also writes screenshots of Intimidate, Archmage and Multiscale both ways at both sizes.
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

interface LayoutResult {
  readonly checked: Record<string, number>;
  readonly problems: string[];
}

describe.skipIf(process.env.ER_BROWSER !== "1")("Ability Studio Flow view layout in the real editor", () => {
  it("never clips a rule or puts it under the side panel, and never scrolls sideways", () => {
    const output = execFileSync(
      process.execPath,
      ["test/tests/elite-redux/editor/ability-studio-flow-layout.mjs", process.env.ER_SCREENSHOTS ?? ""],
      { cwd: process.cwd(), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    );
    const line = output.split("\n").find(text => text.startsWith("RESULT:"));
    expect(line, "the layout driver printed no RESULT line").toBeDefined();
    const result = JSON.parse((line as string).slice("RESULT:".length)) as LayoutResult;
    expect(result.checked["1280x800"]).toBeGreaterThan(1000);
    expect(result.checked["1440x900"]).toBeGreaterThan(50);
    expect(result.problems).toEqual([]);
  }, 1_800_000);
});
