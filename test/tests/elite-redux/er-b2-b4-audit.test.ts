/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { TRIPLE_BATTLE_RARITY } from "#data/battle-format";
import { allMoves, modifierTypes } from "#data/data-lists";
import { BattlerIndex } from "#enums/battler-index";
import { ModifierTier } from "#enums/modifier-tier";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { BaseStatModifier, TripleBattleChanceBoosterModifier } from "#modifiers/modifier";
import { modifierPool } from "#modifiers/modifier-pools";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("B2 Battle changes & B4 Moves/Meta audit", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("B2: 1% base triple chance, 5-round Triple Lure, and Triple Charm gates duplicate lures/charms to weight 0", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    expect(TRIPLE_BATTLE_RARITY).toBe(100);

    const party = game.scene.getPlayerParty();
    const lureEntry = modifierPool[ModifierTier.ULTRA].find(w => w.modifierType?.id === "TRIPLE_LURE");
    const charmEntry = modifierPool[ModifierTier.ULTRA].find(w => w.modifierType?.id === "TRIPLE_CHARM");
    expect(lureEntry).toBeDefined();
    expect(charmEntry).toBeDefined();

    const lure = lureEntry!.modifierType.newModifier() as TripleBattleChanceBoosterModifier;
    expect(lure.getMaxBattles()).toBe(5);

    const getW = (entry: NonNullable<typeof lureEntry>) =>
      typeof entry.weight === "function" ? entry.weight(party, 0) : entry.weight;

    expect(getW(lureEntry!)).toBe(2);
    expect(getW(charmEntry!)).toBe(1);

    // Once player owns permanent Triple Charm, neither Triple Lure nor another Triple Charm should be offered
    game.scene.addModifier(charmEntry!.modifierType.newModifier()!, true, false, false, true);
    expect(getW(lureEntry!)).toBe(0);
    expect(getW(charmEntry!)).toBe(0);
  });

  it("B2: multi-battle auto-retarget redirects Ally B to live Foe 1 when Ally A KOs Foe 0", async () => {
    game.override
      .battleStyle("double")
      .startingLevel(50)
      .enemyLevel(5)
      .enemySpecies(SpeciesId.MAGIKARP)
      .moveset([MoveId.TACKLE])
      .enemyMoveset([MoveId.CELEBRATE])
      .criticalHits(false);

    await game.classicMode.startBattle(SpeciesId.CHARIZARD, SpeciesId.SNORLAX);
    const [foe0, foe1] = game.scene.getEnemyField();
    expect(foe0).toBeDefined();
    expect(foe1).toBeDefined();
    const foe1HpBefore = foe1.hp;

    // Both allies target ENEMY (foe0); Charizard KOs foe0, Snorlax must auto-retarget foe1
    game.move.select(MoveId.TACKLE, BattlerIndex.PLAYER, BattlerIndex.ENEMY);
    game.move.select(MoveId.TACKLE, BattlerIndex.PLAYER_2, BattlerIndex.ENEMY);
    await game.toEndOfTurn();

    expect(foe0.isFainted()).toBe(true);
    expect(foe1.hp).toBeLessThan(foe1HpBefore);
  });

  it("B4: Happy Hour has +4 priority, Tera Blast has 90 BP, and Vitamins give +15%/stack with min cap 10", async () => {
    game.override
      .battleStyle("single")
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.HAPPY_HOUR])
      .enemyMoveset([MoveId.QUICK_ATTACK]);

    await game.classicMode.startBattle(SpeciesId.SNORLAX);

    // Happy Hour +4 priority
    expect(allMoves[MoveId.HAPPY_HOUR].priority).toBe(4);
    // Slow Snorlax using Happy Hour (+4) must act BEFORE fast Pikachu using Quick Attack (+1)
    const moveOrder: string[] = [];
    const origLog = console.log;
    console.log = (...args: unknown[]) => {
      const line = args.map(String).join(" ");
      if (line.includes("Move: HAPPY_HOUR") || line.includes("Move: QUICK_ATTACK")) {
        moveOrder.push(line);
      }
      origLog.call(console, ...args);
    };
    try {
      game.move.select(MoveId.HAPPY_HOUR);
      await game.toNextTurn();
    } finally {
      console.log = origLog;
    }
    const hhIdx = moveOrder.findIndex(l => l.includes("HAPPY_HOUR"));
    const qaIdx = moveOrder.findIndex(l => l.includes("QUICK_ATTACK"));
    expect(hhIdx).toBeGreaterThanOrEqual(0);
    expect(qaIdx).toBeGreaterThan(hhIdx);

    // Tera Blast 90 BP
    expect(allMoves[MoveId.TERA_BLAST].power).toBe(90);

    // Vitamin rework: +15% per stack, min cap 10 even with 0 IV
    const snorlax = game.field.getPlayerPokemon();
    snorlax.ivs[Stat.ATK] = 0;
    const vitEntry = modifierPool[ModifierTier.ULTRA].find(w => w.modifierType?.id === "BASE_STAT_BOOSTER");
    expect(vitEntry).toBeDefined();
    const vitType = (vitEntry!.modifierType as unknown as { generateType: (p: unknown[], args: unknown[]) => unknown }).generateType(
      game.scene.getPlayerParty(),
      [Stat.ATK],
    ) as typeof vitEntry extends undefined ? never : NonNullable<typeof vitEntry>["modifierType"];
    const vit = new BaseStatModifier(vitType, snorlax.id, Stat.ATK, 2);
    expect(vit.getMaxHeldItemCount(snorlax)).toBe(10);
    const stats = [100, 100, 100, 100, 100, 100];
    vit.apply(snorlax, stats);
    // 2 stacks * 15% = 1.30x -> 130
    expect(stats[Stat.ATK]).toBe(130);
  });
});
