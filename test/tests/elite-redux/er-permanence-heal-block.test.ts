/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ER Permanence (532): "Foes can't heal in any way." It is a live check on the foe's side, so a foe
// that was never tagged (sent in later) or whose Heal Block lapsed still cannot heal. Gated ER_SCENARIO=1.

import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { AbilityId } from "#enums/ability-id";
import { BattlerTagType } from "#enums/battler-tag-type";
import { BerryType } from "#enums/berry-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";
const PERMANENCE = ER_ID_MAP.abilities[532] as AbilityId;

describe.skipIf(!RUN)("ER Permanence heal block", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .criticalHits(false)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.CELEBRATE)
      .enemyHeldItems([{ name: "BERRY", type: BerryType.SITRUS, count: 1 }]);
  });

  it("the foe's Sitrus Berry heals nothing even after its Heal Block tag is gone", async () => {
    game.override.ability(PERMANENCE);
    await game.classicMode.startBattle(SpeciesId.ALAKAZAM);
    const enemy = game.field.getEnemyPokemon();
    enemy.removeTag(BattlerTagType.HEAL_BLOCK);
    enemy.hp = Math.floor(enemy.getMaxHp() * 0.4);
    const hp = enemy.hp;

    game.move.use(MoveId.CELEBRATE);
    await game.toEndOfTurn();

    expect(enemy.hp).toBe(hp);
  });

  it("control: without Permanence the Sitrus Berry heals", async () => {
    game.override.ability(AbilityId.BALL_FETCH);
    await game.classicMode.startBattle(SpeciesId.ALAKAZAM);
    const enemy = game.field.getEnemyPokemon();
    enemy.hp = Math.floor(enemy.getMaxHp() * 0.4);
    const hp = enemy.hp;

    game.move.use(MoveId.CELEBRATE);
    await game.toEndOfTurn();

    expect(enemy.hp).toBeGreaterThan(hp);
  });
});
