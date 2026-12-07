/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The Ability Studio's turn board in the real editor in a headless Chrome (ability-studio-flow-layout.mjs):
//  - layout, for every ability at 1280x800 and a sample at 1440x900 with the first card in the inspector: no card
//    spills out of its column, nothing under the inspector, the palette fully on screen, the page never scrolls;
//  - placing an effect by click and by drag (glowing columns, the reason on the dim ones), the inspector's controls,
//    the Checks pill, Try it, moving a rule to another moment and saving it, and a new ability's save round trip;
//  - reduced motion: no animation with it, the glow and the playhead without it.
//
// Opt-in because it needs a Chrome or Playwright browser:
//   ER_BROWSER=1 npx vitest run test/tests/elite-redux/editor/ability-studio-flow.browser.test.ts
// ER_SCREENSHOTS=<dir> also writes screenshots of each step at 1440x900 and 1280x800.
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

interface LayoutResult {
  readonly checked: Record<string, number>;
  readonly problems: string[];
}

describe.skipIf(process.env.ER_BROWSER !== "1")("Ability Studio turn board in the real editor", () => {
  it("lays out every ability, places, edits, tries and saves on the board, and honours reduced motion", () => {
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
    expect(result.checked.motion).toBe(1);
    expect(result.problems).toEqual([]);
  }, 1_800_000);
});
