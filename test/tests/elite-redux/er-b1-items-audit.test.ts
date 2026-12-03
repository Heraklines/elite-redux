/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { modifierTypes } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagType } from "#enums/arena-tag-type";
import { ModifierTier } from "#enums/modifier-tier";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { WeatherType } from "#enums/weather-type";
import { modifierPool } from "#modifiers/modifier-pools";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("B1 Phase 2 items audit (shop pools, usability gates, and battle effects)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("wires all B1 items into their expected shop tiers and gates unusable consumables to weight 0", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const party = game.scene.getPlayerParty();
    const snorlax = party[0];

    const findEntry = (tier: ModifierTier, id: string) =>
      modifierPool[tier].find(w => {
        const t = w.type;
        return t?.id === id;
      });

    // ULTRA tier items
    expect(findEntry(ModifierTier.ULTRA, "ER_LUCKY_HEART")).toBeDefined();
    expect(findEntry(ModifierTier.ULTRA, "ER_POWER_HERB")).toBeDefined();
    expect(findEntry(ModifierTier.ULTRA, "ER_CHECK_IN_KEY")).toBeDefined();
    const stoneEntry = findEntry(ModifierTier.ULTRA, "ER_STONE_OF_EVOLUTION");
    expect(stoneEntry).toBeDefined();
    // Snorlax has no further evolution -> weight MUST be 0 (never offered wasted)
    expect(stoneEntry!.getWeight(party)).toBe(0);

    // ROGUE tier items
    expect(findEntry(ModifierTier.ROGUE, "ER_LIFE_ORB")).toBeDefined();
    expect(findEntry(ModifierTier.ROGUE, "ER_ANTI_THEFT_LOCK")).toBeDefined();
    expect(findEntry(ModifierTier.ROGUE, "ER_DUSK_MASK")).toBeDefined();
    expect(findEntry(ModifierTier.ROGUE, "ER_SHINING_GLASSES")).toBeDefined();

    // MASTER tier items
    expect(findEntry(ModifierTier.MASTER, "ER_LUCKY_CLOVER")).toBeDefined();
    const evoSplicerEntry = findEntry(ModifierTier.MASTER, "ER_EVO_SPLICER");
    const primalEntry = findEntry(ModifierTier.MASTER, "ER_PRIMAL_ORB");
    const prodigalEntry = findEntry(ModifierTier.MASTER, "ER_PRODIGAL_ABILITY_CAPSULE");
    const ultEntry = findEntry(ModifierTier.MASTER, "ER_ULTIMATE_ABILITY_CAPSULE");
    expect(evoSplicerEntry).toBeDefined();
    expect(primalEntry).toBeDefined();
    expect(prodigalEntry).toBeDefined();
    expect(ultEntry).toBeDefined();

    // Snorlax has no cross-evolution -> Evo Splicer weight MUST be 0
    expect(evoSplicerEntry!.getWeight(party)).toBe(0);
    // Snorlax IS Primal-compatible -> Primal Orb weight > 0
    expect(primalEntry!.getWeight(party)).toBeGreaterThan(0);
    // Snorlax hasn't used Ultimate Capsule yet -> weight > 0
    expect(ultEntry!.getWeight(party)).toBeGreaterThan(0);
    (snorlax.customPokemonData as unknown as { erUltimateCapsuleUsed?: boolean }).erUltimateCapsuleUsed = true;
    expect(ultEntry!.getWeight(party)).toBe(0);
  });

  it("Dusk Mask blocks ER Fog stat-boost decay and lets Normal moves hit Ghost types", async () => {
    game.override
      .battleStyle("single")
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.GASTLY)
      .enemyAbility(AbilityId.LEVITATE)
      .moveset([MoveId.TACKLE])
      .enemyMoveset([MoveId.CELEBRATE])
      .criticalHits(false);

    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    // Give Dusk Mask to Snorlax and set Eerie Fog + +2 ATK stage
    game.scene.addModifier(modifierTypes.ER_DUSK_MASK().newModifier(player)!, true, false, false, true);
    game.scene.arena.trySetWeather(WeatherType.EERIE_FOG);
    player.setStatStage(Stat.ATK, 2);

    const enemyHpBefore = enemy.hp;
    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();

    // Normal move (Tackle) hit Ghost-type Gastly!
    expect(enemy.hp).toBeLessThan(enemyHpBefore);
    // ER Fog did NOT decay Snorlax's +2 ATK stage because of Dusk Mask!
    expect(player.getStatStage(Stat.ATK)).toBe(2);
  });

  it("Check-In Key extends Trick Room duration by +2 turns (5 -> 7)", async () => {
    game.override
      .battleStyle("single")
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.MAGIKARP)
      .moveset([MoveId.TRICK_ROOM])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();
    game.scene.addModifier(modifierTypes.ER_CHECK_IN_KEY().newModifier(player)!, true, false, false, true);

    game.move.select(MoveId.TRICK_ROOM);
    await game.toNextTurn();

    const tr = game.scene.arena.getTag(ArenaTagType.TRICK_ROOM);
    expect(tr).toBeDefined();
    // Base 5 + 2 from Check-In Key = 7, minus 1 at end of turn 1 = 6 remaining
    expect(tr!.turnCount).toBe(6);
  });

  it("Shining Glasses ignores accuracy drops, foe evasion boosts, and raises accuracy by 20%", async () => {
    game.override
      .battleStyle("single")
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.SNORLAX)
      .moveset([MoveId.TACKLE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    player.setStatStage(Stat.ACC, -2);
    enemy.setStatStage(Stat.EVA, 2);

    const move = player.getMoveset()[0].getMove();
    const accWithout = player.getAccuracyMultiplier(enemy, move);
    game.scene.addModifier(modifierTypes.ER_SHINING_GLASSES().newModifier(player)!, true, false, false, true);
    const accWith = player.getAccuracyMultiplier(enemy, move);

    expect(accWithout).toBeLessThan(1);
    expect(accWith).toBeCloseTo(1.2, 2);
  });
});
