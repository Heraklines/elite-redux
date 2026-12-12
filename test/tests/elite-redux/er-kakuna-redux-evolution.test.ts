/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Redux Kakuna evolves into Redux Beedrill (the Redux form), never a Mega or the plain form.

import { pokemonEvolutions } from "#balance/pokemon-evolutions";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Redux Kakuna evolution", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("Redux Kakuna at level 10 evolves into Redux Beedrill, not a Mega", async () => {
    await game.classicMode.runToSummon(SpeciesId.KAKUNA);
    const kakuna = game.field.getPlayerPokemon();
    const reduxIdx = kakuna.species.forms.findIndex(f => f.formKey === "redux");
    expect(reduxIdx, "Kakuna has a redux form").toBeGreaterThan(0);
    kakuna.formIndex = reduxIdx;
    kakuna.level = 10;

    const edges = (pokemonEvolutions[SpeciesId.KAKUNA] ?? []).filter(e => e.validate(kakuna));
    expect(edges.map(e => e.speciesId)).toEqual([SpeciesId.BEEDRILL]);

    await kakuna.evolve(edges[0], kakuna.species);
    expect(kakuna.species.speciesId).toBe(SpeciesId.BEEDRILL);
    expect(kakuna.getFormKey()).toBe("redux");
  });
});
