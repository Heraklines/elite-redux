/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Group D — PokeRogue Group 11 hand-ports", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("D1: Pokemon.getWeight uses current form weight instead of base species weight", async () => {
    game.override
      .battleStyle("single")
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.GIRATINA);
    const mon = game.field.getPlayerPokemon();

    // Giratina Altered (form 0) is 750.0 kg; Giratina Origin (form 1) is 650.0 kg
    mon.formIndex = 0;
    const alteredWeight = mon.getWeight();
    mon.formIndex = 1;
    const originWeight = mon.getWeight();

    expect(alteredWeight).toBe(750);
    expect(originWeight).toBe(650);
    expect(originWeight).not.toBe(alteredWeight);
  });
});
