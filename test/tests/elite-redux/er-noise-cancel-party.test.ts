/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ER Noise Cancel protects the whole party from foe sound moves, on both the holder and its allies, and stops
// while the holder's ability is suppressed. The real ability is used; nothing is mocked.

import { allMoves } from "#data/data-lists";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import type { Pokemon } from "#field/pokemon";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const NOISE_CANCEL = ER_ID_MAP.abilities[595] as AbilityId;

describe("ER Noise Cancel - party sound immunity", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .criticalHits(false)
      .startingWave(2)
      .ability(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyAbility(AbilityId.BALL_FETCH);
  });

  /** Effectiveness of a foe's move on each target: 0 means the move does nothing. */
  const effect = (target: Pokemon, foe: Pokemon, move: MoveId) =>
    target.getMoveEffectiveness(foe, allMoves[move], false, true);

  async function setup(
    style: "double" | "triple",
    ...species: [SpeciesId, SpeciesId] | [SpeciesId, SpeciesId, SpeciesId]
  ) {
    game.override.battleStyle(style);
    await game.classicMode.startBattle(...species);
    const field = game.scene.getPlayerField();
    game.field.mockAbility(field[0], NOISE_CANCEL);
    return { field, foe: game.field.getEnemyPokemon() };
  }

  it("blocks a foe's sound move (damaging and status) on the holder and its partner, not other moves", async () => {
    const { field, foe } = await setup("double", SpeciesId.REGICE, SpeciesId.REGIROCK);
    for (const target of field) {
      expect(effect(target, foe, MoveId.HYPER_VOICE)).toBe(0);
      expect(effect(target, foe, MoveId.GROWL)).toBe(0);
      expect(effect(target, foe, MoveId.TACKLE)).toBeGreaterThan(0);
    }
  });

  it("does not block the holder's own sound move on itself", async () => {
    const { field } = await setup("double", SpeciesId.REGICE, SpeciesId.REGIROCK);
    expect(effect(field[0], field[0], MoveId.HEAL_BELL)).toBeGreaterThan(0);
  });

  it("covers all three Pokemon of a triple battle", async () => {
    const { field, foe } = await setup("triple", SpeciesId.REGICE, SpeciesId.REGIROCK, SpeciesId.REGISTEEL);
    for (const target of field) {
      expect(effect(target, foe, MoveId.HYPER_VOICE)).toBe(0);
    }
  });

  it("protects nobody while the holder's ability is suppressed", async () => {
    const { field, foe } = await setup("double", SpeciesId.REGICE, SpeciesId.REGIROCK);
    field[0].summonData.abilitySuppressed = true;
    for (const target of field) {
      expect(effect(target, foe, MoveId.HYPER_VOICE)).toBeGreaterThan(0);
    }
  });
});
