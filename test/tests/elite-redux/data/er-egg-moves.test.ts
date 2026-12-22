/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Integrity + wiring test for the hand-audited ER egg moves.

import { speciesEggMoves } from "#balance/moves/egg-moves";
import { allMoves } from "#data/data-lists";
import { resolveErEditorSpeciesId } from "#data/elite-redux/er-editor-species-resolver";
import { ER_EGG_MOVES } from "#data/elite-redux/er-egg-moves";
import { ER_REGITUBE_SPECIES_ID, ER_WEBBED_BRUISER_SPECIES_ID } from "#data/elite-redux/er-newcomer-species";
import { ER_SPECIES } from "#data/elite-redux/er-species";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { describe, expect, it } from "vitest";
import rawEggMoves from "../../../../src/data/elite-redux/er-egg-moves.json";

describe("ER egg moves", () => {
  const draftIdByConst = new Map<string, number>();
  for (const d of ER_SPECIES) {
    draftIdByConst.set(d.speciesConst, d.id);
  }
  const resolve = (speciesConst: string): number | undefined => resolveErEditorSpeciesId(speciesConst, draftIdByConst);

  it("every entry has 1-4 distinct, real moves", () => {
    for (const [speciesConst, moves] of Object.entries(ER_EGG_MOVES)) {
      // An unknown move name is dropped at load, so count against the file.
      const names = (rawEggMoves as Record<string, string[]>)[speciesConst];
      expect(moves.length, `${speciesConst} has an unknown move in ${names}`).toBe(names.length);
      expect(moves.length, speciesConst).toBeGreaterThanOrEqual(1);
      expect(moves.length, speciesConst).toBeLessThanOrEqual(4);
      expect(new Set(moves).size, `${speciesConst} has duplicate egg moves`).toBe(moves.length);
      for (const m of moves) {
        expect(m, `${speciesConst} -> ${MoveId[m]}`).not.toBe(MoveId.NONE);
        expect(allMoves[m], `${speciesConst} -> move ${m} not in allMoves`).toBeDefined();
      }
    }
  });

  it("every entry's speciesConst resolves to a pokerogue species id (vanilla, ER, newcomer, or pitch)", () => {
    for (const speciesConst of Object.keys(ER_EGG_MOVES)) {
      expect(resolve(speciesConst), `${speciesConst} has no pokerogue id`).toBeDefined();
    }
  });

  it("egg moves are applied to speciesEggMoves at init (including 70000+ newcomer species)", () => {
    // ER custom: Corm wired through the id-map.
    const cormPkrgId = resolve("SPECIES_CORM")!;
    expect(speciesEggMoves[cormPkrgId]).toEqual(ER_EGG_MOVES.SPECIES_CORM);
    // Vanilla: Bulbasaur present + overridden in place from the table.
    expect(speciesEggMoves[SpeciesId.BULBASAUR]).toEqual(ER_EGG_MOVES.SPECIES_BULBASAUR);
    // 70000+ newcomer species: Regitube & Webbed Bruiser editor overrides survive boot.
    expect(speciesEggMoves[ER_REGITUBE_SPECIES_ID as SpeciesId]).toEqual(ER_EGG_MOVES.SPECIES_REGITUBE);
    expect(speciesEggMoves[ER_WEBBED_BRUISER_SPECIES_ID as SpeciesId]).toEqual(ER_EGG_MOVES.SPECIES_WEBBED_BRUISER);
  });
});
