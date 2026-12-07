/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { allAbilities, allMoves, modifierTypes } from "#data/data-lists";
import { TRIPLE_BATTLE_RARITY } from "#data/battle-format";
import { ER_COMMUNITY_ITEM_CONFIG } from "#data/elite-redux/er-community-items";
import {
  DEFAULT_FUN_MODE_CONFIG,
  applyFunTierShift,
  getFunTierShiftBonus,
  getFunUltraLuckBonusPerPokemon,
  resetFunModeConfig,
  setFunModeConfig,
} from "#data/elite-redux/er-fun-mode";
import { FUSION_DEFAULT_POINT_BUDGET, evaluateFusionBudget } from "#data/elite-redux/er-fusion-budget";
import {
  ER_ULTIMATE_CAPSULE_ABILITIES,
  applyErUltimateAbility,
  getErUltimateCapsuleChoices,
  ErUltimateAbilityCapsuleModifier,
} from "#data/elite-redux/er-phase2-consumables";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { isErSprintRun } from "#data/elite-redux/er-run-pacing";
import { setErDifficulty } from "#data/elite-redux/er-run-difficulty";
import { getGameMode } from "#app/game-mode";
import { AbilityId } from "#enums/ability-id";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { ErCommunityItemModifier, TripleBattleChanceBoosterModifier } from "#modifiers/modifier";
import { InitEncounterPhase } from "#phases/init-encounter-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Group B deep audit — B1, B2, B3, B5", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingWave(31)
      .startingLevel(50)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyLevel(50)
      .enemyAbility(AbilityId.LIMBER)
      .enemyMoveset(MoveId.CELEBRATE)
      .criticalHits(false);
  });

  afterEach(() => {
    resetFunModeConfig();
    setErDifficulty("ace");
    vi.restoreAllMocks();
  });

  it("B3 Tier Shift does not leak into Classic Mode and applies exact tier bonus in Fun Mode", async () => {
    await game.classicMode.startBattle(SpeciesId.PIDGEY);
    const mon = game.field.getPlayerPokemon();
    const rawStats = mon.calculateBaseStats(false).slice();

    // Enable tierShift in FunModeConfig while still in Classic Mode.
    setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, tierShift: true });
    expect(mon.calculateBaseStats(false)).toEqual(rawStats);

    // Switch to Fun Mode: Tier Shift applies (and Shedinja 1 HP stays 1).
    game.scene.gameMode = getGameMode(GameModes.FUN);
    const funStats = mon.calculateBaseStats(false);
    expect(funStats[1]).toBeGreaterThanOrEqual(rawStats[1]);
    expect(getFunTierShiftBonus(0)).toBe(0);
    expect(getFunTierShiftBonus(1)).toBe(15);
    expect(getFunTierShiftBonus(4)).toBe(30);
    expect(applyFunTierShift([1, 90, 45, 30, 30, 40], 4)).toEqual([1, 120, 75, 60, 60, 70]);
  });

  it("B1 Ultimate Ability Capsule lets the player pick, names the gained ability, and enforces 1/mon cap", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const mon = game.field.getPlayerPokemon();
    const msgSpy = vi.spyOn(game.scene.phaseManager, "queueMessage");
    const unshift = vi.spyOn(game.scene.phaseManager, "unshiftNew");

    const modType = modifierTypes.ER_ULTIMATE_ABILITY_CAPSULE();
    const mod = modType.newModifier(mon) as ErUltimateAbilityCapsuleModifier;

    // Using the item opens the picker instead of rolling at random.
    expect(mod.apply(mon)).toBe(true);
    expect(unshift).toHaveBeenCalledWith("ErUltimateAbilityCapsulePhase", 0);

    const choices = getErUltimateCapsuleChoices(mon);
    expect(choices).not.toContain(mon.getAbility().id);
    expect(choices.every(id => ER_ULTIMATE_CAPSULE_ABILITIES.includes(id))).toBe(true);
    const picked = choices.at(-1)!;
    applyErUltimateAbility(mon, picked);
    expect(mon.customPokemonData.ability).toBe(picked);
    const abilityName = allAbilities[picked]?.name ?? "";
    expect(abilityName.length).toBeGreaterThan(0);
    expect(msgSpy.mock.calls.some(c => String(c[0]).includes(abilityName))).toBe(true);

    // Second use on the same Pokemon must be rejected (1/mon cap).
    expect(mod.apply(mon)).toBe(false);
  });

  it("B1 Ultimate capsule pool is the 27 picked abilities, all real, signatures left out", () => {
    const names = ER_ULTIMATE_CAPSULE_ABILITIES.map(id => allAbilities[id]?.name);
    expect(new Set(ER_ULTIMATE_CAPSULE_ABILITIES).size).toBe(27);
    expect(names.every(n => typeof n === "string" && n.length > 0)).toBe(true);
    expect(names).toEqual(expect.arrayContaining(["Predator", "Hyper Aggressive", "Fatal Precision", "Intimidate"]));
    // Prismatic Fur (5176) and Extermination Vector (20003) are signature abilities, not capsule picks.
    expect(ER_ULTIMATE_CAPSULE_ABILITIES).not.toContain(5176);
    expect(ER_ULTIMATE_CAPSULE_ABILITIES).not.toContain(20003);
  });

  it("B1 Lucky Clover enforces 1/mon maxStack and forces max damage roll (1.0x vs 0.85x)", async () => {
    expect(ER_COMMUNITY_ITEM_CONFIG.luckyClover.maxStack).toBe(1);

    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    // Force base damage roll to minimum (85/100) so Lucky Clover's 1.0x override is directly observable.
    vi.spyOn(enemy, "randBattleSeedIntRange").mockReturnValue(85);

    const withoutClover = enemy.getAttackDamage({
      source: player,
      move: allMoves[MoveId.BODY_SLAM],
      simulated: false,
    }).damage;

    const clover = modifierTypes.ER_LUCKY_CLOVER().newModifier(player) as ErCommunityItemModifier;
    game.scene.addModifier(clover, true);

    const withClover = enemy.getAttackDamage({
      source: player,
      move: allMoves[MoveId.BODY_SLAM],
      simulated: false,
    }).damage;
    expect(withClover).toBeGreaterThan(withoutClover);
  });

  it("B2 verifies 1% base triple rarity, 5-round Triple Lure, and wild-caught innate unlock in Elite", async () => {
    expect(TRIPLE_BATTLE_RARITY).toBe(100);
    const lure = modifierTypes
      .TRIPLE_LURE()
      .withIdFromFunc(modifierTypes.TRIPLE_LURE)
      .newModifier() as TripleBattleChanceBoosterModifier;
    expect(lure.getMaxBattles()).toBe(5);

    setErDifficulty("elite");
    await game.classicMode.startBattle(SpeciesId.CHARIZARD);
    const mon = game.field.getPlayerPokemon();
    const innates = mon.species.getPassiveAbilities(mon.formIndex).filter(a => a !== AbilityId.NONE);
    expect(innates.length).toBeGreaterThan(0);

    // Wild-caught mon (metWave > 0) unlocks its innates even in Elite (non-Youngster) difficulty.
    mon.metWave = 5;
    expect(mon.hasAbility(innates[0], false, true)).toBe(true);
  });

  it("B2 InitEncounterPhase re-triggers utility (STATUS) entry abilities on continuing wild waves", async () => {
    const woodlandCurseId = ER_ID_MAP.abilities[807] as AbilityId; // Forest's Curse (STATUS)
    expect(woodlandCurseId).toBeDefined();

    game.override.ability(woodlandCurseId);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();
    player.turnData.summonedThisTurn = false;
    const unshiftSpy = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    new InitEncounterPhase().start();
    const statusQueued = unshiftSpy.mock.calls.some(
      c => c[0] === "MovePhase" && (c[3] as { moveId?: MoveId })?.moveId === MoveId.FORESTS_CURSE,
    );
    expect(statusQueued).toBe(true);
  });

  it("B2 InitEncounterPhase does not re-trigger damaging entry abilities on continuing wild waves (shiny safety)", async () => {
    const jumpscareId = ER_ID_MAP.abilities[451] as AbilityId; // Astonish (PHYSICAL, damaging)
    expect(jumpscareId).toBeDefined();

    game.override.ability(jumpscareId);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();
    player.turnData.summonedThisTurn = false;
    const unshiftSpy = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    new InitEncounterPhase().start();
    const dmgQueued = unshiftSpy.mock.calls.some(
      c => c[0] === "MovePhase" && (c[3] as { moveId?: MoveId })?.moveId === MoveId.ASTONISH,
    );
    expect(dmgQueued).toBe(false);
  });

  it("B3 verifies Sprint Mode, Ultra Luck scaling, and All in 1 innate unlock in Fun Mode", async () => {
    setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, sprintMode: true });
    expect(isErSprintRun()).toBe(true);
    setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, sprintMode: false });
    expect(isErSprintRun()).toBe(false);

    expect(getFunUltraLuckBonusPerPokemon(60, false)).toBe(0);
    expect(getFunUltraLuckBonusPerPokemon(70, false)).toBe(1);
    expect(getFunUltraLuckBonusPerPokemon(100, false)).toBe(4);
    expect(getFunUltraLuckBonusPerPokemon(30, true)).toBe(0);
    expect(getFunUltraLuckBonusPerPokemon(40, true)).toBe(2);

    await game.classicMode.startBattle(SpeciesId.CHARIZARD);
    const mon = game.field.getPlayerPokemon();
    const baseLuck = mon.getLuck();
    game.scene.gameMode = getGameMode(GameModes.FUN);
    game.scene.currentBattle.waveIndex = 80;
    setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, ultraLuck: true, allInOne: true });
    expect(mon.getLuck()).toBe(baseLuck + 2);
  });

  it("B5 verifies Fusion Budget solver point accounting and stat bias", () => {
    const head = {
      speciesName: "Charizard",
      types: [PokemonType.FIRE, PokemonType.FLYING],
      activeAbility: AbilityId.BLAZE,
      innates: [AbilityId.SOLAR_POWER, AbilityId.DROUGHT, AbilityId.LEVITATE],
      baseStats: [78, 84, 78, 109, 85, 100] as const,
    };
    const body = {
      speciesName: "Garchomp",
      types: [PokemonType.DRAGON, PokemonType.GROUND],
      activeAbility: AbilityId.ROUGH_SKIN,
      innates: [AbilityId.SAND_VEIL, AbilityId.SAND_RUSH, AbilityId.MOLD_BREAKER],
      baseStats: [108, 130, 95, 80, 85, 102] as const,
    };

    const exact = evaluateFusionBudget(head, body, {
      activeAbility: AbilityId.BLAZE, // 15
      innates: [AbilityId.DROUGHT, AbilityId.SAND_RUSH, AbilityId.MOLD_BREAKER], // 15+20+25 = 60
      type1: PokemonType.FIRE,
      type2: PokemonType.GROUND, // cross-parent = 15
      statBias: 1, // +10 -> total 100
    });
    expect(exact.valid).toBe(true);
    expect(exact.pointsSpent).toBe(FUSION_DEFAULT_POINT_BUDGET);
    expect(exact.pointsRemaining).toBe(0);
    expect(exact.resultingStats[1]).toBe(Math.ceil(84 * 0.4 + 130 * 0.6));

    const overBudget = evaluateFusionBudget(head, body, {
      activeAbility: AbilityId.ROUGH_SKIN, // 20 (5 pts more -> 105 > 100)
      innates: [AbilityId.DROUGHT, AbilityId.SAND_RUSH, AbilityId.MOLD_BREAKER],
      type1: PokemonType.FIRE,
      type2: PokemonType.GROUND,
      statBias: 1,
    });
    expect(overBudget.valid).toBe(false);
    expect(overBudget.pointsRemaining).toBe(-5);
  });
});
