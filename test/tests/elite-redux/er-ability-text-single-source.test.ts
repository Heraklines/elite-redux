/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { allAbilities } from "#data/data-lists";
import { MANUAL_COMPOSITE_PARTS, manualCompositeRider } from "#data/elite-redux/abilities/composite-newcomers";
import {
  ER_AIM_ASSIST_ABILITY_ID,
  ER_CRYOGENESIS_ABILITY_ID,
  ER_FAKEMON_PITCH_ABILITIES,
  ER_SILK_SHELL_ABILITY_ID,
} from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { getErCompositeDetailedDescription } from "#data/elite-redux/er-ability-descriptions";
import { ER_FAKEMON_PITCH_SPECIES } from "#data/elite-redux/er-fakemon-pitch-species";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, describe, expect, it } from "vitest";

describe("ability text has one source", () => {
  beforeAll(() => {
    new GameManager(new Phaser.Game({ type: Phaser.HEADLESS }));
  });

  it("a composite that is also a pitch ability has exactly the pitch name and description", () => {
    const pitch = new Map(ER_FAKEMON_PITCH_ABILITIES.map(a => [a.pokerogueId, a.draft]));
    const shared = Object.values(MANUAL_COMPOSITE_PARTS).filter(c => pitch.has(c.id));
    expect(shared.length).toBeGreaterThan(70);
    for (const c of shared) {
      expect(c.name, `${c.id} name`).toBe(pitch.get(c.id)?.name);
      expect(c.description, `${c.id} description`).toBe(pitch.get(c.id)?.description);
      expect(allAbilities[c.id].description, `${c.id} live`).toBe(c.description);
    }
  });

  it("joins parts with '+', spells Pokémon with the accent, and shows riders in the detail text", () => {
    for (const c of Object.values(MANUAL_COMPOSITE_PARTS)) {
      expect(c.description, c.name).not.toMatch(/^Combines |;|Pokemon/);
    }
    expect(ER_FAKEMON_PITCH_SPECIES.filter(d => d.category?.includes("Pokemon"))).toEqual([]);
    expect(manualCompositeRider(MANUAL_COMPOSITE_PARTS[ER_CRYOGENESIS_ABILITY_ID])).toBeNull();
    expect(getErCompositeDetailedDescription(ER_AIM_ASSIST_ABILITY_ID)).toContain(
      "Aim-Assist: Dual Wield. Leftover strikes move to the other foe when the target faints.",
    );
    expect(getErCompositeDetailedDescription(ER_SILK_SHELL_ABILITY_ID)).toContain(
      "Silk Shell: Shell Armor. Takes 20% less damage from attacks.",
    );
  });
});
