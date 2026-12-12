/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  GIGATRIAGE_REVIEW_LABELS,
  GIGATRIAGE_REVIEW_SCENARIOS,
  gigatriageLineLabel,
  gigatriageLineScenario,
} from "#app/dev-tools/test-suite/gigatriage-review";
import { GIGATRIAGE_REVIEW_LINES } from "#app/dev-tools/test-suite/gigatriage-review-lines";
import { DEV_MENU_SCENARIOS, DEV_SCENARIOS, resetDevOverrides } from "#app/dev-tools/test-suite/scenarios";
import Overrides from "#app/overrides";
import { ER_LICKILICKING_SPECIES_ID } from "#data/elite-redux/er-fakemon-pitch-species";
import { isErLockedForm } from "#data/elite-redux/er-locked-species";
import { SpeciesId } from "#enums/species-id";
import "#test/framework/game-manager";
import { afterEach, describe, expect, it } from "vitest";

describe("gigatriage review scenarios", () => {
  afterEach(() => resetDevOverrides());

  it("registers two scenarios per line plus spawn-any, all repeatable and in the title menu", () => {
    expect(GIGATRIAGE_REVIEW_SCENARIOS).toHaveLength(GIGATRIAGE_REVIEW_LINES.length * 2 + 1);
    expect(GIGATRIAGE_REVIEW_LABELS).toContain("Gigatriage: Lickilicking (locked)");
    expect(GIGATRIAGE_REVIEW_LABELS).toContain("Gigatriage: Lickilicking (locked) (shiny)");
    expect(GIGATRIAGE_REVIEW_LABELS).toContain("Gigatriage: spawn any");
    for (const scenario of GIGATRIAGE_REVIEW_SCENARIOS) {
      expect(scenario.repeatable).toBe(true);
      expect(DEV_SCENARIOS).toContain(scenario);
      expect(DEV_MENU_SCENARIOS).toContain(scenario);
    }
  });

  it("(locked) in a label matches the lock registry", () => {
    for (const line of GIGATRIAGE_REVIEW_LINES) {
      const locked = line.members.some(m => isErLockedForm(m.speciesId, m.formKey ?? ""));
      expect(gigatriageLineLabel(line).endsWith(" (locked)"), line.label).toBe(locked);
    }
    expect(GIGATRIAGE_REVIEW_LABELS).toContain("Gigatriage: Typhlosion Mega Y (locked)");
    expect(GIGATRIAGE_REVIEW_LABELS).toContain("Gigatriage: Savage Snap");
  });

  it("every scenario builds its starters without throwing", () => {
    for (const scenario of GIGATRIAGE_REVIEW_SCENARIOS) {
      const starters = scenario.setup();
      expect(starters.length).toBeGreaterThan(0);
      expect(scenario.startingLevels).toHaveLength(starters.length);
    }
  });

  it("pins the foe to the first member and gives the shiny variant tiers across the party", () => {
    const line = {
      label: "Test line",
      members: [
        { speciesId: ER_LICKILICKING_SPECIES_ID, name: "Lickilicking" },
        { speciesId: SpeciesId.CRYOGONAL, formKey: "mega", name: "Mega Cryogonal" },
        { speciesId: ER_LICKILICKING_SPECIES_ID, name: "a" },
        { speciesId: ER_LICKILICKING_SPECIES_ID, name: "b" },
        { speciesId: ER_LICKILICKING_SPECIES_ID, name: "c" },
        { speciesId: ER_LICKILICKING_SPECIES_ID, name: "d" },
        { speciesId: ER_LICKILICKING_SPECIES_ID, name: "too many" },
      ],
    };
    const plain = gigatriageLineScenario(line, false).setup();
    expect(plain).toHaveLength(6);
    expect(plain.some(s => s.shiny)).toBe(false);
    expect(plain[1].formIndex).toBeGreaterThan(0);
    expect(Overrides.ENEMY_SPECIES_OVERRIDE).toBe(ER_LICKILICKING_SPECIES_ID);

    const shiny = gigatriageLineScenario(line, true).setup();
    expect(shiny.every(s => s.shiny)).toBe(true);
    expect(shiny.map(s => s.variant)).toEqual([0, 1, 2, 0, 1, 2]);
    expect(Overrides.ENEMY_SHINY_OVERRIDE).toBe(true);
  });
});
