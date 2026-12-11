/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { speciesEggMoves } from "#balance/moves/egg-moves";
import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import { allMoves } from "#data/data-lists";
import {
  ER_BRUTAL_TALON_SPECIES_ID,
  ER_CLOCKWORK_LEAVANNY_SPECIES_ID,
  ER_FRENZIED_JAWS_SPECIES_ID,
  ER_GHOLDENDOUGH_SPECIES_ID,
  ER_MANIDAMOTH_SPECIES_ID,
} from "#data/elite-redux/er-fakemon-pitch-species";
import { isErLockedForm } from "#data/elite-redux/er-locked-species";
import { getRegisteredCustomMoveBySlug } from "#data/elite-redux/move-studio/init-custom-moves";
import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveCategory } from "#enums/move-category";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

const T = PokemonType;
const ECHO_STEP = 7002;
const TULIP_TWIRL = 7003;
const MARTIAL_TANGO = 7004;
const MOSHPIT_THRASH = 7005;
const BAKE_IT_RAIN = 7006;
const DRAGOON_TALON = 7007;
const SILK_THRUST = 7008;
const VISCOUS_REND = 7009;
const GRAVE_GLIMPSE = 7010;

const MOVE_ROWS: Array<[number, string, PokemonType, MoveCategory, number, number, number, number]> = [
  [ECHO_STEP, "Echo Step", T.NORMAL, MoveCategory.SPECIAL, 80, 100, 10, 50],
  [TULIP_TWIRL, "Tulip Twirl", T.FAIRY, MoveCategory.SPECIAL, 80, 100, 10, 50],
  [MARTIAL_TANGO, "Martial Tango", T.FIGHTING, MoveCategory.SPECIAL, 80, 100, 10, 50],
  [MOSHPIT_THRASH, "Moshpit Thrash", T.DARK, MoveCategory.SPECIAL, 80, 100, 10, 50],
  [BAKE_IT_RAIN, "Bake it Rain", T.FAIRY, MoveCategory.SPECIAL, 95, 100, 10, -1],
  [DRAGOON_TALON, "Dragoon Talon", T.DRAGON, MoveCategory.PHYSICAL, 90, 100, 15, 20],
  [SILK_THRUST, "Silk Thrust", T.BUG, MoveCategory.PHYSICAL, 90, 100, 15, 30],
  [VISCOUS_REND, "Viscous Rend", T.WATER, MoveCategory.PHYSICAL, 90, 100, 10, 20],
  [GRAVE_GLIMPSE, "Grave Glimpse", T.DARK, MoveCategory.SPECIAL, 100, 100, 10, -1],
];

const levelMoves = (id: number) => (pokemonSpeciesLevelMoves as Record<number, [number, number][]>)[id] ?? [];

describe("Gigatriage answers: signature moves", () => {
  it.each(MOVE_ROWS)("move %i %s has the posted numbers", (id, name, type, category, power, accuracy, pp, chance) => {
    const move = allMoves[id];
    expect(move.name).toBe(name);
    expect(move.type).toBe(type);
    expect(move.category).toBe(category);
    expect(move.power).toBe(power);
    expect(move.accuracy).toBe(accuracy);
    expect(move.pp).toBe(pp);
    expect(move.chance).toBe(chance);
    expect(move.priority).toBe(0);
  });

  it("flags match the specs", () => {
    expect(allMoves[ECHO_STEP].hasFlag(MoveFlags.DANCE_MOVE)).toBe(true);
    expect(allMoves[ECHO_STEP].hasFlag(MoveFlags.SOUND_BASED)).toBe(true);
    for (const id of [TULIP_TWIRL, MARTIAL_TANGO, MOSHPIT_THRASH]) {
      expect(allMoves[id].hasFlag(MoveFlags.DANCE_MOVE)).toBe(true);
    }
    expect(allMoves[DRAGOON_TALON].hasFlag(MoveFlags.KICKING_MOVE)).toBe(true);
    expect(allMoves[DRAGOON_TALON].hasFlag(MoveFlags.MAKES_CONTACT)).toBe(true);
    expect(allMoves[SILK_THRUST].hasFlag(MoveFlags.MAKES_CONTACT)).toBe(true);
    expect(allMoves[VISCOUS_REND].hasFlag(MoveFlags.BITING_MOVE)).toBe(true);
    expect(allMoves[GRAVE_GLIMPSE].hasFlag(MoveFlags.IGNORE_PROTECT)).toBe(true);
    expect(allMoves[GRAVE_GLIMPSE].hasAttr("DelayedAttackAttr")).toBe(true);
    expect(allMoves[BAKE_IT_RAIN].hasAttr("StatusCategoryOnAllyAttr")).toBe(true);
    expect(allMoves[BAKE_IT_RAIN].hasAttr("HealOnAllyAttr")).toBe(true);
    expect(getRegisteredCustomMoveBySlug("grave_glimpse")?.id).toBe(GRAVE_GLIMPSE);
  });

  it("species learn them as the drafts say", () => {
    for (const id of [ECHO_STEP, TULIP_TWIRL, MARTIAL_TANGO, MOSHPIT_THRASH]) {
      expect(levelMoves(SpeciesId.ORICORIO)).toContainEqual([56, id]);
    }
    expect(levelMoves(ER_GHOLDENDOUGH_SPECIES_ID)).toContainEqual([1, BAKE_IT_RAIN]);
    expect(levelMoves(ER_BRUTAL_TALON_SPECIES_ID)).toContainEqual([1, DRAGOON_TALON]);
    expect(levelMoves(ER_CLOCKWORK_LEAVANNY_SPECIES_ID)).toContainEqual([1, SILK_THRUST]);
    expect(levelMoves(ER_MANIDAMOTH_SPECIES_ID)).toContainEqual([1, GRAVE_GLIMPSE]);
    const egg = (speciesEggMoves as Record<number, number[]>)[ER_FRENZIED_JAWS_SPECIES_ID];
    expect(egg).toEqual([MoveId.FIRE_FANG, MoveId.CURSE, MoveId.FOLLOW_ME, VISCOUS_REND]);
  });

  it("Oricorio Punk Style is unlocked", () => {
    expect(isErLockedForm(SpeciesId.ORICORIO, "punk")).toBe(false);
  });
});

describe("Gigatriage answers: signature move behaviour", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  const savedChance = new Map<number, number>();

  /** Make a secondary effect certain so the test is not random. */
  const certain = (id: number) => {
    savedChance.set(id, allMoves[id].chance);
    allMoves[id].chance = 100;
  };

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .criticalHits(false)
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyMoveset(MoveId.SPLASH)
      .startingLevel(100)
      .enemyLevel(100);
  });

  afterEach(() => {
    for (const [id, chance] of savedChance) {
      allMoves[id].chance = chance;
    }
    savedChance.clear();
  });

  it.each([
    [ECHO_STEP, Stat.SPD],
    [TULIP_TWIRL, Stat.SPD],
    [MARTIAL_TANGO, Stat.SPATK],
    [MOSHPIT_THRASH, Stat.SPATK],
  ])("move %i raises the user's stat by one stage", async (id, stat) => {
    certain(id);
    game.override.moveset([id as MoveId]);
    await game.classicMode.startBattle(SpeciesId.ORICORIO);
    const player = game.field.getPlayerPokemon();
    game.move.select(id as MoveId);
    await game.toEndOfTurn();
    expect(game.field.getEnemyPokemon().hp).toBeLessThan(game.field.getEnemyPokemon().getMaxHp());
    expect(player.getStatStage(stat)).toBe(1);
  }, 40000);

  it("Dragoon Talon confuses the target", async () => {
    certain(DRAGOON_TALON);
    game.override.moveset([DRAGOON_TALON as MoveId]);
    await game.classicMode.startBattle(SpeciesId.DRAGONITE);
    game.move.select(DRAGOON_TALON as MoveId);
    await game.toEndOfTurn();
    expect(game.field.getEnemyPokemon().getTag(BattlerTagType.CONFUSED)).toBeDefined();
  }, 40000);

  it("Silk Thrust lowers the target's Speed", async () => {
    certain(SILK_THRUST);
    game.override.moveset([SILK_THRUST as MoveId]);
    await game.classicMode.startBattle(SpeciesId.LEAVANNY);
    game.move.select(SILK_THRUST as MoveId);
    await game.toEndOfTurn();
    expect(game.field.getEnemyPokemon().getStatStage(Stat.SPD)).toBe(-1);
  }, 40000);

  it("Viscous Rend lowers the target's Defense", async () => {
    certain(VISCOUS_REND);
    // Use a plain target (Snorlax resists the drop).
    game.override.moveset([VISCOUS_REND as MoveId]).enemySpecies(SpeciesId.MAGIKARP);
    await game.classicMode.startBattle(SpeciesId.FERALIGATR);
    game.move.select(VISCOUS_REND as MoveId);
    await game.toEndOfTurn();
    expect(game.field.getEnemyPokemon().getStatStage(Stat.DEF)).toBe(-1);
  }, 40000);

  it("Bake it Rain damages both foes and heals the ally by 25%", async () => {
    game.override.battleStyle("double").moveset([BAKE_IT_RAIN as MoveId, MoveId.SPLASH]).enemyLevel(50);
    await game.classicMode.startBattle(SpeciesId.GHOLDENGO, SpeciesId.SNORLAX);
    const [, ally] = game.scene.getPlayerField();
    const foes = game.scene.getEnemyField();
    ally.hp = 1;
    game.move.select(BAKE_IT_RAIN as MoveId, 0);
    game.move.select(MoveId.SPLASH, 1);
    await game.setTurnOrder([BattlerIndex.PLAYER, BattlerIndex.PLAYER_2, BattlerIndex.ENEMY, BattlerIndex.ENEMY_2]);
    await game.phaseInterceptor.to("MoveEndPhase");
    for (const foe of foes) {
      expect(foe.hp).toBeLessThan(foe.getMaxHp());
    }
    expect(ally.hp).toBe(1 + Math.floor(ally.getMaxHp() * 0.25));
  }, 40000);

  it("Grave Glimpse lands two turns after use and ignores Protect", async () => {
    game.override.moveset([GRAVE_GLIMPSE as MoveId, MoveId.SPLASH]).enemyMoveset(MoveId.PROTECT);
    await game.classicMode.startBattle(SpeciesId.MACHAMP);
    const enemy = game.field.getEnemyPokemon();
    game.move.select(GRAVE_GLIMPSE as MoveId);
    await game.toNextTurn();
    expect(enemy.hp).toBe(enemy.getMaxHp());
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    // Same timing as Future Sight: the hit lands at the end of the second turn after use.
    expect(enemy.hp).toBeLessThan(enemy.getMaxHp());
  }, 60000);
});
