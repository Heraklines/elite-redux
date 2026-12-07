/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// ER 869-873 cluster — cross-wiring FIX (wiring + runtime behavior).
//
// These five abilities were CROSS-WIRED: each implemented a NEIGHBOUR's dex
// effect (a 5-way rotation). After the fix each implements ITS OWN ER 2.65 dex
// entry and NO two share an effect. This file locks that shut:
//   - a WIRING test asserting the resolved AbAttr composition of each runtime
//     ability (the cross-check: each has its own signature attrs, and lacks the
//     neighbours' signature attrs), and
//   - BEHAVIOR tests driving the real battle engine for each ability's effect.
//
// Dex (src/data/elite-redux/er-abilities.ts:5230-5258):
//   869 Blistering Sun — "Desolate Land + Air Blower."
//   870 Molten Core    — "Furnace + Absorbs Rock-moves/Stealth Rocks."
//   871 Fire Aspect    — "Absorbs fire moves and always burns with fire."
//   872 Aurora's Gale  — "Majestic Bird + North Wind."
//   873 Ice Plumes     — "Halves damage taken by Special moves. Does NOT double SpDef."
//
// Gated behind ER_SCENARIO=1.
// =============================================================================

import { allAbilities } from "#data/data-lists";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";

const BLISTERING_SUN = ER_ID_MAP.abilities[869] as AbilityId; // 5572
const MOLTEN_CORE = ER_ID_MAP.abilities[870] as AbilityId; // 5573
const FIRE_ASPECT = ER_ID_MAP.abilities[871] as AbilityId; // 5570
const AURORAS_GALE = ER_ID_MAP.abilities[872] as AbilityId; // 5574
const ICE_PLUMES = ER_ID_MAP.abilities[873] as AbilityId; // 5571

/** constructor.name set of a runtime ability's resolved AbAttrs. */
function attrNames(abilityId: number): string[] {
  return allAbilities[abilityId].attrs.map(a => a.constructor.name);
}

describe.skipIf(!RUN)("ER 869-873 cluster — cross-wiring fix", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.battleStyle("single").criticalHits(false).enemyLevel(100).startingLevel(100);
  });

  // ---------------------------------------------------------------------------
  // WIRING — the whole point of the fix: each ability resolves to ITS OWN attrs,
  // and lacks every neighbour's signature attr. (One battle to force ER init.)
  // ---------------------------------------------------------------------------
  it("WIRING: each ability dispatches to its OWN attrs — no two are swapped", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);

    const blistering = attrNames(BLISTERING_SUN);
    const molten = attrNames(MOLTEN_CORE);
    const aspect = attrNames(FIRE_ASPECT);
    const gale = attrNames(AURORAS_GALE);
    const ice = attrNames(ICE_PLUMES);

    // 869 Blistering Sun — Desolate Land + Air Blower (er-abilities.ts:5242).
    expect(blistering).toContain("EntryEffectAbAttr");
    expect(blistering).toContain("PostSummonWeatherChangeAbAttr");
    expect(blistering).not.toContain("TypeAbsorbHealAbAttr"); // Fire Aspect / Molten Core
    expect(blistering).not.toContain("ChanceStatusOnAttackAbAttr"); // Fire Aspect
    expect(blistering).not.toContain("StealthRockImmunityAbAttr"); // Molten Core
    expect(blistering).not.toContain("DamageReductionAbAttr"); // Ice Plumes
    expect(blistering).not.toContain("StatMultiplierAbAttr"); // Aurora's Gale

    // 870 Molten Core — Furnace + Absorbs Rock-moves/Stealth Rocks (er-abilities.ts:5248).
    expect(molten).toEqual(
      expect.arrayContaining([
        "StatTriggerOnHitAbAttr",
        "PostSummonStatStageChangeAbAttr",
        "TypeAbsorbHealAbAttr",
        "StealthRockImmunityAbAttr",
      ]),
    );
    expect(molten).not.toContain("ChanceStatusOnAttackAbAttr"); // Fire Aspect
    expect(molten).not.toContain("PostSummonScriptedMoveAbAttr"); // Blistering Sun
    expect(molten).not.toContain("DamageReductionAbAttr"); // Ice Plumes

    // 871 Fire Aspect — Absorbs fire moves and always burns with fire (er-abilities.ts:5230).
    expect(aspect).toEqual(expect.arrayContaining(["TypeAbsorbHealAbAttr", "ChanceStatusOnAttackAbAttr"]));
    expect(aspect).not.toContain("StealthRockImmunityAbAttr"); // Molten Core
    expect(aspect).not.toContain("PostSummonScriptedMoveAbAttr"); // Blistering Sun
    expect(aspect).not.toContain("DamageReductionAbAttr"); // Ice Plumes
    expect(aspect).not.toContain("StatMultiplierAbAttr"); // Aurora's Gale

    // 872 Aurora's Gale — Majestic Bird + North Wind (er-abilities.ts:5254).
    expect(gale).toEqual(
      expect.arrayContaining(["StatMultiplierAbAttr", "EntryEffectAbAttr", "BlockWeatherDamageAttr"]),
    );
    expect(gale).not.toContain("TypeAbsorbHealAbAttr"); // Fire Aspect / Molten Core
    expect(gale).not.toContain("ChanceStatusOnAttackAbAttr"); // Fire Aspect
    expect(gale).not.toContain("StealthRockImmunityAbAttr"); // Molten Core
    expect(gale).not.toContain("DamageReductionAbAttr"); // Ice Plumes
    expect(gale).not.toContain("PostSummonScriptedMoveAbAttr"); // Blistering Sun

    // 873 Ice Plumes — Halves damage taken by Special moves (er-abilities.ts:5236).
    expect(ice).toContain("DamageReductionAbAttr");
    expect(ice).not.toContain("StatMultiplierAbAttr"); // Aurora's Gale
    expect(ice).not.toContain("EntryEffectAbAttr"); // Aurora's Gale
    expect(ice).not.toContain("TypeAbsorbHealAbAttr"); // Fire Aspect / Molten Core
    expect(ice).not.toContain("PostSummonScriptedMoveAbAttr"); // Blistering Sun
    expect(ice).not.toContain("StealthRockImmunityAbAttr"); // Molten Core
  });

  // ---------------------------------------------------------------------------
  // BEHAVIOR — real engine proofs that each shows ITS OWN dex effect.
  // ---------------------------------------------------------------------------

  it("871 Fire Aspect: absorbs a Fire move (no damage, heals) and always burns with Fire moves", async () => {
    game.override
      .ability(FIRE_ASPECT)
      .moveset(MoveId.EMBER)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.EMBER);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    // Dent the holder so the 25% Fire-absorb heal is observable.
    player.hp = Math.floor(player.getMaxHp() * 0.5);
    const hpBefore = player.hp;

    game.move.use(MoveId.EMBER); // holder attacks with Fire → 100% BURN; enemy Embers back → absorbed + heal
    await game.toEndOfTurn();

    expect(player.hp).toBeGreaterThan(hpBefore); // Fire absorbed (no damage) + healed 25%
    expect(enemy.status?.effect).toBe(StatusEffect.BURN); // always-burn with Fire
  });

  it("872 Aurora's Gale: sets Aurora Veil on its own side on entry and boosts SpAtk x1.5", async () => {
    game.override.ability(AURORAS_GALE).enemySpecies(SpeciesId.SNORLAX).enemyAbility(AbilityId.BALL_FETCH);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();

    // Aurora Veil on the HOLDER's side.
    expect(game.scene.arena.getTagOnSide(ArenaTagType.AURORA_VEIL, ArenaTagSide.PLAYER)).toBeDefined();
    // SpAtk multiplied x1.5 (raw stat → effective, no stages/items).
    const raw = player.getStat(Stat.SPATK, false);
    expect(player.getEffectiveStat(Stat.SPATK)).toBe(Math.floor(raw * 1.5));
  });

  it("869 Blistering Sun: sets Desolate Land weather and Tailwind on its own side on entry", async () => {
    game.override.ability(BLISTERING_SUN).enemySpecies(SpeciesId.SNORLAX).enemyAbility(AbilityId.BALL_FETCH);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);

    expect(game.scene.arena.weather?.weatherType).toBe(WeatherType.HARSH_SUN);
    expect(game.scene.arena.getTagOnSide(ArenaTagType.TAILWIND, ArenaTagSide.PLAYER)).toBeDefined();
    expect(allAbilities[BLISTERING_SUN].bypassFaint).toBe(true);
  });

  // 873 Ice Plumes halves incoming Special damage.
  let icePlumesControlSpecialDamage = 0;

  async function measureIncomingSpecialDamage(ability: AbilityId): Promise<number> {
    game.override
      .ability(ability)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.WATER_GUN); // special move
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();
    const before = player.hp;
    game.move.use(MoveId.CELEBRATE);
    await game.toEndOfTurn();
    return before - player.hp;
  }

  it("873 control: records unreduced Special damage (Limber holder)", async () => {
    icePlumesControlSpecialDamage = await measureIncomingSpecialDamage(AbilityId.LIMBER);
    expect(icePlumesControlSpecialDamage).toBeGreaterThan(0);
  });

  it("873 Ice Plumes: halves incoming Special damage (x0.5)", async () => {
    const withPlumes = await measureIncomingSpecialDamage(ICE_PLUMES);
    expect(withPlumes).toBeGreaterThan(0);
    expect(withPlumes).toBeLessThan(icePlumesControlSpecialDamage);
    const ratio = withPlumes / icePlumesControlSpecialDamage;
    expect(ratio).toBeGreaterThan(0.45);
    expect(ratio).toBeLessThan(0.55);
  });

  it("870 Molten Core: absorbs a Rock move (no damage, heals 25%)", async () => {
    game.override
      .ability(MOLTEN_CORE)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.ROCK_THROW);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();

    player.hp = Math.floor(player.getMaxHp() * 0.5);
    const hpBefore = player.hp;

    game.move.use(MoveId.CELEBRATE); // enemy Rock Throws → absorbed + heal
    await game.toEndOfTurn();

    expect(player.hp).toBeGreaterThan(hpBefore); // Rock absorbed (no damage) + healed 25%
  });

  it("870 Molten Core: rises +2 Speed when switching in with Stealth Rock on its own side", async () => {
    game.override
      .ability(MOLTEN_CORE)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.CELEBRATE);
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.MAGCARGO);
    const arena = game.scene.arena;
    const enemyId = game.scene.getEnemyPokemon()!.id;
    // Lay Stealth Rock on the PLAYER side, then switch the benched Molten Core mon in.
    arena.addTag(ArenaTagType.STEALTH_ROCK, 0, undefined, enemyId, ArenaTagSide.PLAYER);
    const bench = game.scene.getPlayerParty()[1];
    expect(bench.getStatStage(Stat.SPD)).toBe(0);

    game.doSwitchPokemon(1);
    await game.toNextTurn();

    const active = game.scene.getPlayerPokemon()!;
    expect(active.species.speciesId).toBe(SpeciesId.MAGCARGO);
    expect(active.getStatStage(Stat.SPD)).toBe(2); // +2 Speed on the SR-present entry
  });
});
