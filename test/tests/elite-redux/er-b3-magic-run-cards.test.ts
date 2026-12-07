/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getGameMode } from "#app/game-mode";
import { allMoves } from "#data/data-lists";
import { getFunModeConfig, resetFunModeConfig, setFunModeConfig } from "#data/elite-redux/er-fun-mode";
import {
  drawMagicCardChoices,
  getMagicCardLevel,
  isMagicRunDraftWave,
  pickMagicCard,
  resetMagicRunState,
} from "#data/elite-redux/er-magic-run";
import { AbilityId } from "#enums/ability-id";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("B3 — Magic Run cards live battle audit", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    resetMagicRunState();
    resetFunModeConfig();
    game = new GameManager(phaserGame);
  });

  afterEach(() => {
    resetMagicRunState();
    resetFunModeConfig();
  });

  it("wires Golden Greed, Hyper Focus, Swift Tailwind, Vampiric Edge, and Resilient Spirit in Fun Mode Magic Run", async () => {
    setFunModeConfig({ ...getFunModeConfig(), magicRun: true });
    game.override
      .battleStyle("single")
      .startingWave(31)
      .ability(AbilityId.LIMBER)
      .enemyAbility(AbilityId.LIMBER)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.SNORLAX)
      .moveset([MoveId.TACKLE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    // Activate Fun Mode + Magic Run on the running scene
    game.scene.gameMode = getGameMode(GameModes.FUN);
    setFunModeConfig({ ...getFunModeConfig(), magicRun: true });
    expect(game.scene.gameMode.isFun).toBe(true);

    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    // Draft cadence & duplicate fusion
    expect(isMagicRunDraftWave(5)).toBe(true);
    expect(isMagicRunDraftWave(4)).toBe(false);
    expect(drawMagicCardChoices(5).length).toBe(3);

    const baseSpeed = player.getEffectiveStat(Stat.SPD);
    const baseCrit = enemy.getCritStage(player, allMoves[MoveId.TACKLE]);
    const baseAcc = player.getAccuracyMultiplier(enemy, allMoves[MoveId.TACKLE]);

    // Pick & fuse Golden Greed to Lv.2 (+60% money)
    expect(pickMagicCard("golden_greed")).toEqual({ level: 1, fused: false });
    expect(pickMagicCard("golden_greed")).toEqual({ level: 2, fused: true });
    expect(getMagicCardLevel("golden_greed")).toBe(2);

    const moneyBefore = game.scene.money;
    game.scene.addMoney(1000);
    expect(game.scene.money - moneyBefore).toBe(1600);

    // Hyper Focus (+1 crit, +10% accuracy) & Swift Tailwind (+15% Speed)
    pickMagicCard("hyper_focus");
    pickMagicCard("swift_tailwind");
    expect(enemy.getCritStage(player, allMoves[MoveId.TACKLE])).toBe(baseCrit + 1);
    expect(player.getAccuracyMultiplier(enemy, allMoves[MoveId.TACKLE])).toBeCloseTo(baseAcc * 1.1, 4);
    expect(player.getEffectiveStat(Stat.SPD)).toBe(Math.floor(baseSpeed * 1.15));

    // Vampiric Edge (8% lifesteal) + Resilient Spirit (6% end-of-turn heal)
    pickMagicCard("vampiric_edge");
    pickMagicCard("resilient_spirit");
    player.hp = Math.floor(player.getMaxHp() / 2);
    const hpBeforeTurn = player.hp;

    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();

    expect(player.hp).toBeGreaterThan(hpBeforeTurn);
  });
});
