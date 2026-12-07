/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Partner forms are already final-stage strength: a form-agnostic evolution (Rowlet -> Dartrix)
// must not turn a Partner mon into the plain next stage. Explicit partner evolutions still work.

import { EvolutionItem, pokemonEvolutions } from "#balance/pokemon-evolutions";
import { findCrossEvolution, findUnconditionalEvolution } from "#data/elite-redux/er-phase2-consumables";
import { SpeciesId } from "#enums/species-id";
import { getLuckString, MAX_PARTY_LUCK } from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("ER Partner forms never evolve into the plain next stage", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  const make = (id: SpeciesId, formKey: string) => {
    const species = getPokemonSpecies(id);
    return game.scene.addPlayerPokemon(species, 60, 0, species.forms.findIndex(f => f.formKey === formKey));
  };

  it.each([SpeciesId.ROWLET, SpeciesId.FIDOUGH])("%s: partner form stays, base form evolves", async id => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    expect(make(id, "partner").getEvolution()).toBeNull();
    expect(make(id, "").getEvolution()).not.toBeNull();
  });

  it("Partner Pikachu keeps its stone evolutions", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const pikachu = make(SpeciesId.PIKACHU, "partner");
    const evos = pokemonEvolutions[SpeciesId.PIKACHU].filter(e => e.validate(pikachu, false, EvolutionItem.THUNDER_STONE));
    expect(evos.length).toBe(1);
  });

  it("Stone of Evolution and Evo Splicer can't force a Partner form either", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    for (const id of [SpeciesId.ROWLET, SpeciesId.EEVEE]) {
      const partner = make(id, "partner");
      expect(findUnconditionalEvolution(partner)).toBeNull();
      expect(findCrossEvolution(partner)).toBeNull();
    }
    expect(findCrossEvolution(make(SpeciesId.KIRLIA, ""))?.speciesId).toBe(SpeciesId.GALLADE);
  });
});

describe("Ultra Luck label", () => {
  it("shows luck past EX as Ultra plus a roman numeral", () => {
    expect(getLuckString(MAX_PARTY_LUCK + 1)).toBe("Ultra I");
    expect(getLuckString(MAX_PARTY_LUCK + 12)).toBe("Ultra XII");
  });
});
