/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ER multi-hit passives (Multi-Headed, Minion Control) also add strikes to spread moves in doubles,
// unlike vanilla Parental Bond. Gated ER_SCENARIO=1.

import { allMoves } from "#data/data-lists";
import { ErMultiHeadedAbAttr } from "#data/elite-redux/archetypes/multi-headed";
import { PartyCountMultiHitAbAttr } from "#data/elite-redux/archetypes/party-count-multi-hit";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import { NumberHolder } from "#utils/common";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";

describe.skipIf(!RUN)("ER multi-hit passives on spread moves", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("double")
      .criticalHits(false)
      .ability(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyAbility(AbilityId.BALL_FETCH);
  });

  it("Multi-Headed and Minion Control apply to a spread move with two foes, but still not to status moves", async () => {
    await game.classicMode.startBattle(SpeciesId.DODUO, SpeciesId.MAGIKARP);
    const [user] = game.scene.getPlayerField();
    const opponent = game.field.getEnemyPokemon();
    for (const attr of [new ErMultiHeadedAbAttr(), new PartyCountMultiHitAbAttr()]) {
      const params = (move: MoveId) => ({
        pokemon: user,
        opponent,
        move: allMoves[move],
        hitCount: new NumberHolder(1),
      });
      expect(attr.canApply(params(MoveId.HYPER_VOICE))).toBe(true);
      expect(attr.canApply(params(MoveId.TACKLE))).toBe(true);
      expect(attr.canApply(params(MoveId.HARDEN))).toBe(false);
    }
  });
});
