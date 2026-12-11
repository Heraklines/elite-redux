/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { speciesEggMoves } from "#balance/moves/egg-moves";
import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import { allAbilities, allMoves } from "#data/data-lists";
import { ER_UNIMPLEMENTED_STUB_ABILITY_IDS } from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import {
  ER_BRUTAL_TALON_SPECIES_ID,
  ER_CLOCKWORK_LEAVANNY_SPECIES_ID,
  ER_FAKEMON_PITCH_SPECIES,
  ER_FRENZIED_JAWS_SPECIES_ID,
  ER_GHOLDENDOUGH_SPECIES_ID,
  ER_MANIDAMOTH_SPECIES_ID,
} from "#data/elite-redux/er-fakemon-pitch-species";
import { isErLockedForm } from "#data/elite-redux/er-locked-species";
import { ER_NEWCOMER_FORMS } from "#data/elite-redux/er-newcomer-forms";
import { getRegisteredCustomMoveBySlug } from "#data/elite-redux/move-studio/init-custom-moves";
import { pokemonFormChanges } from "#data/pokemon-forms";
import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { BattlerTagType } from "#enums/battler-tag-type";
import { FormChangeItem } from "#enums/form-change-item";
import { MoveCategory } from "#enums/move-category";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { WeatherType } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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

const MOVE_ROWS: [number, string, PokemonType, MoveCategory, number, number, number, number][] = [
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
  ])(
    "move %i raises the user's stat by one stage",
    async (id, stat) => {
      certain(id);
      game.override.moveset([id as MoveId]);
      await game.classicMode.startBattle(SpeciesId.ORICORIO);
      const player = game.field.getPlayerPokemon();
      game.move.select(id as MoveId);
      await game.toEndOfTurn();
      expect(game.field.getEnemyPokemon().hp).toBeLessThan(game.field.getEnemyPokemon().getMaxHp());
      expect(player.getStatStage(stat)).toBe(1);
    },
    40000,
  );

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
    game.override
      .battleStyle("double")
      .moveset([BAKE_IT_RAIN as MoveId, MoveId.SPLASH])
      .enemyLevel(50);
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

describe("Gigatriage answers: abilities A", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  // Splash is a real attack in Elite Redux, so Celebrate is the do-nothing move here.
  const power = (user: Pokemon, target: Pokemon, move: MoveId) =>
    allMoves[move].calculateBattlePower(user, target, true);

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
      .enemyMoveset(MoveId.CELEBRATE)
      .moveset([MoveId.CELEBRATE])
      .startingLevel(100)
      .enemyLevel(100);
  });

  it("every ability in this stage is built, not a stub", () => {
    for (const id of [6122, 6123, 6128, 6145, 6151, 6152, 6157, 6159, 6160, 6171]) {
      expect(ER_UNIMPLEMENTED_STUB_ABILITY_IDS).not.toContain(id);
      expect(allAbilities[id].unimplemented, `ability ${id}`).toBe(false);
      expect(allAbilities[id].description).not.toMatch(/Not implemented/);
    }
    expect(allAbilities[6142].name).toBe("Thunderstruck");
  });

  it.each([
    [WeatherType.SUNNY, 50, true],
    [WeatherType.HARSH_SUN, 50, true],
    [WeatherType.RAIN, 50, false],
    [WeatherType.NONE, 50, false],
    [WeatherType.SUNNY, 100, false], // full HP: nothing to heal
  ])(
    "Photosynthesis in weather %i at %i%% HP heals 1/8 at turn end: %s",
    async (weather, hpPercent, heals) => {
      game.override.ability(6159 as AbilityId).weather(weather);
      await game.classicMode.startBattle(SpeciesId.BLISSEY);
      const player = game.field.getPlayerPokemon();
      player.hp = Math.floor((player.getMaxHp() * hpPercent) / 100);
      const before = player.hp;
      game.move.select(MoveId.CELEBRATE);
      await game.toEndOfTurn();
      expect(player.hp - before).toBe(heals ? Math.floor(player.getMaxHp() / 8) : 0);
    },
    40000,
  );

  it("False Cuteness negates the first hit, infatuates a same-gender attacker, and not the second", async () => {
    game.override.ability(6157 as AbilityId).enemyMoveset(MoveId.TACKLE);
    await game.classicMode.startBattle(SpeciesId.BLISSEY);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    vi.spyOn(enemy, "isOppositeGender").mockReturnValue(false);
    game.move.select(MoveId.CELEBRATE);
    await game.toNextTurn();
    expect(player.hp).toBe(player.getMaxHp());
    expect(enemy.getTag(BattlerTagType.INFATUATED)).toBeDefined();
    enemy.removeTag(BattlerTagType.INFATUATED);
    game.move.select(MoveId.CELEBRATE);
    await game.toNextTurn();
    expect(player.hp).toBeLessThan(player.getMaxHp());
    expect(enemy.getTag(BattlerTagType.INFATUATED)).toBeUndefined();
  }, 40000);

  it("Dragon's Jaws boosts biting moves like Strong Jaw and Frenzied-Jaws is Dragon", async () => {
    game.override.ability(6160 as AbilityId);
    await game.classicMode.startBattle(SpeciesId.FERALIGATR);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const withAbility = power(player, enemy, MoveId.BITE);
    game.override.ability(AbilityId.BALL_FETCH);
    expect(withAbility / power(player, enemy, MoveId.BITE)).toBeCloseTo(1.3, 5);
    expect(ER_FAKEMON_PITCH_SPECIES.find(d => d.id === ER_FRENZIED_JAWS_SPECIES_ID)!.types).toContain(T.DRAGON);
  }, 40000);

  it("Enchantress turns Normal sound moves Fairy and boosts every sound move 1.2x", async () => {
    game.override.ability(6122 as AbilityId);
    await game.classicMode.startBattle(SpeciesId.BLISSEY);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    expect(player.getMoveType(allMoves[MoveId.HYPER_VOICE])).toBe(T.FAIRY);
    expect(player.getMoveType(allMoves[MoveId.BUG_BUZZ])).toBe(T.BUG);
    expect(player.getMoveType(allMoves[MoveId.TACKLE])).toBe(T.NORMAL);
    const hyper = power(player, enemy, MoveId.HYPER_VOICE);
    const buzz = power(player, enemy, MoveId.BUG_BUZZ);
    game.override.ability(AbilityId.BALL_FETCH);
    expect(hyper / power(player, enemy, MoveId.HYPER_VOICE)).toBeCloseTo(1.2, 5);
    expect(buzz / power(player, enemy, MoveId.BUG_BUZZ)).toBeCloseTo(1.2, 5);
  }, 40000);

  it("Turret boosts ball and bomb moves 1.3x and blocks forced switches", async () => {
    game.override.ability(6145 as AbilityId);
    await game.classicMode.startBattle(SpeciesId.MAGMORTAR);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    expect(allMoves[MoveId.SHADOW_BALL].hasFlag(MoveFlags.BALLBOMB_MOVE)).toBe(true);
    const boosted = power(player, enemy, MoveId.SHADOW_BALL);
    const plainMove = power(player, enemy, MoveId.TACKLE);
    game.override.ability(AbilityId.BALL_FETCH);
    expect(boosted / power(player, enemy, MoveId.SHADOW_BALL)).toBeCloseTo(1.3, 5);
    expect(plainMove).toBe(power(player, enemy, MoveId.TACKLE));
    const suction = allAbilities[AbilityId.SUCTION_CUPS].attrs.map(a => a.constructor.name);
    expect(allAbilities[6145].attrs.map(a => a.constructor.name)).toEqual(expect.arrayContaining(suction));
  }, 40000);

  it("Magmortar Mega Y and Ariados Mega are open with their own stones", () => {
    const edge = (species: SpeciesId, key: string) =>
      (pokemonFormChanges[species] ?? []).filter(fc => fc.formKey === key);
    expect(isErLockedForm(SpeciesId.MAGMORTAR, "mega-y")).toBe(false);
    expect(isErLockedForm(SpeciesId.ARIADOS, "mega")).toBe(false);
    expect((edge(SpeciesId.MAGMORTAR, "mega-y")[0].trigger as unknown as { item: FormChangeItem }).item).toBe(
      FormChangeItem.MAGMORTARITE_Y,
    );
    expect((edge(SpeciesId.ARIADOS, "mega")[0].trigger as unknown as { item: FormChangeItem }).item).toBe(
      FormChangeItem.ARIADOSITE,
    );
    expect(FormChangeItem.ARIADOSITE).not.toBe(FormChangeItem.MAGMORTARITE_Y);
  });

  it("Mimikyu Mega no longer relies on the inert Disguise", () => {
    const def = ER_NEWCOMER_FORMS.find(d => d.slug === "mimikyu_mega")!;
    expect([...def.innates]).toEqual([5292, 6152, 6143]);
  });

  it("Ensnare traps both sides, except Ghost types", async () => {
    game.override.ability(6128 as AbilityId);
    await game.classicMode.startBattle(SpeciesId.ARIADOS);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    expect(enemy.isTrapped()).toBe(true);
    expect(player.isTrapped()).toBe(true);
    vi.spyOn(enemy, "isOfType").mockImplementation((type: PokemonType) => type === T.GHOST);
    expect(enemy.isTrapped()).toBe(false);
    vi.restoreAllMocks();
    vi.spyOn(player, "isOfType").mockImplementation((type: PokemonType) => type === T.GHOST);
    expect(player.isTrapped()).toBe(false);
    vi.restoreAllMocks();
    // Control: with no Ensnare nobody is trapped.
    game.override.ability(AbilityId.BALL_FETCH);
    expect(player.isTrapped()).toBe(false);
    expect(enemy.isTrapped()).toBe(false);
  }, 40000);

  it("Jinx curses the lowest-HP foe on entry, which then loses 1/4 per turn, at no cost to the holder", async () => {
    game.override.battleStyle("double").startingWave(2).ability(AbilityId.BALL_FETCH);
    await game.classicMode.startBattle(SpeciesId.BLISSEY, SpeciesId.CHANSEY);
    const [holder] = game.scene.getPlayerField();
    const [foeA, foeB] = game.scene.getEnemyField();
    foeA.hp = foeA.getMaxHp();
    foeB.hp = Math.floor(foeB.getMaxHp() / 2);
    game.field.mockAbility(holder, 6123 as AbilityId);
    const attr = allAbilities[6123].attrs[0];
    const before = holder.hp;
    attr.apply({ pokemon: holder, simulated: false } as never);
    expect(foeB.getTag(BattlerTagType.CURSED)).toBeDefined();
    expect(foeA.getTag(BattlerTagType.CURSED)).toBeUndefined();
    expect(holder.hp).toBe(before);
    // An already-cursed foe is skipped: the next entry curses the other one.
    attr.apply({ pokemon: holder, simulated: false } as never);
    expect(foeA.getTag(BattlerTagType.CURSED)).toBeDefined();
    const hpBefore = foeB.hp;
    game.move.select(MoveId.CELEBRATE, 0);
    game.move.select(MoveId.CELEBRATE, 1);
    await game.toEndOfTurn();
    expect(hpBefore - foeB.hp).toBe(Math.floor(foeB.getMaxHp() / 4));
  }, 40000);

  describe("Snuggle Forever", () => {
    const procs = (pokemon: Pokemon, pick: number) =>
      vi.spyOn(pokemon, "randBattleSeedInt").mockImplementation((range: number) => (range === 100 ? 0 : pick));

    it.each([
      [0, BattlerTagType.ER_FEAR],
      [1, BattlerTagType.INFATUATED],
    ])("a foe's contact hit on pick %i leaves %i on the attacker, even a same-gender one", async (pick, tag) => {
      game.override.ability(6152 as AbilityId).enemyMoveset(MoveId.TACKLE);
      await game.classicMode.startBattle(SpeciesId.BLISSEY);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      vi.spyOn(enemy, "isOppositeGender").mockReturnValue(false);
      procs(player, pick);
      game.move.select(MoveId.CELEBRATE);
      await game.toNextTurn();
      expect(enemy.getTag(tag)).toBeDefined();
    }, 40000);

    it("the holder's own contact move procs it, and a non-contact move never does", async () => {
      game.override.ability(6152 as AbilityId).moveset([MoveId.TACKLE, MoveId.SWIFT]);
      await game.classicMode.startBattle(SpeciesId.BLISSEY);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      procs(player, 0);
      game.move.select(MoveId.SWIFT);
      await game.toNextTurn();
      expect(enemy.getTag(BattlerTagType.ER_FEAR)).toBeUndefined();
      game.move.select(MoveId.TACKLE);
      await game.toNextTurn();
      expect(enemy.getTag(BattlerTagType.ER_FEAR)).toBeDefined();
    }, 40000);
  });

  describe("Swampborn", () => {
    const damage = (user: Pokemon, target: Pokemon, move: MoveId) =>
      target.getAttackDamage({ source: user, move: allMoves[move], simulated: true, isCritical: false }).damage;

    it("the holder's Water moves are 1.5x and Fire 0.5x with no weather, against the same mon without it", async () => {
      await game.classicMode.startBattle(SpeciesId.FERALIGATR);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      const plainSurf = damage(player, enemy, MoveId.SURF);
      const plainFlame = damage(player, enemy, MoveId.FLAMETHROWER);
      game.field.mockAbility(player, 6151 as AbilityId);
      expect(damage(player, enemy, MoveId.SURF) / plainSurf).toBeCloseTo(1.5, 1);
      expect(damage(player, enemy, MoveId.FLAMETHROWER) / plainFlame).toBeCloseTo(0.5, 1);
    }, 40000);

    it("real sun does not boost the holder's Fire moves and the foe's moves are untouched", async () => {
      game.override.weather(WeatherType.SUNNY);
      await game.classicMode.startBattle(SpeciesId.FERALIGATR);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      const sunFlame = damage(player, enemy, MoveId.FLAMETHROWER);
      const foeFlame = damage(enemy, player, MoveId.FLAMETHROWER);
      game.field.mockAbility(player, 6151 as AbilityId);
      expect(damage(player, enemy, MoveId.FLAMETHROWER) / sunFlame).toBeCloseTo(0.5 / 1.5, 1);
      expect(damage(enemy, player, MoveId.FLAMETHROWER)).toBe(foeFlame);
    }, 40000);

    it("Thunder never misses, Weather Ball is Water and doubles, Solar Beam is halved", async () => {
      await game.classicMode.startBattle(SpeciesId.FERALIGATR);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      const plainThunder = allMoves[MoveId.THUNDER].calculateBattleAccuracy(player, enemy, true);
      const plainBall = power(player, enemy, MoveId.WEATHER_BALL);
      const plainBeam = power(player, enemy, MoveId.SOLAR_BEAM);
      expect(plainThunder).toBeGreaterThan(0);
      game.field.mockAbility(player, 6151 as AbilityId);
      expect(allMoves[MoveId.THUNDER].calculateBattleAccuracy(player, enemy, true)).toBe(-1);
      expect(player.getMoveType(allMoves[MoveId.WEATHER_BALL])).toBe(T.WATER);
      expect(power(player, enemy, MoveId.WEATHER_BALL) / plainBall).toBeCloseTo(2, 5);
      expect(power(player, enemy, MoveId.SOLAR_BEAM) / plainBeam).toBeCloseTo(0.5, 5);
    }, 40000);
  });

  describe("Detach", () => {
    it("every damaging move strikes three times", async () => {
      game.override
        .ability(6171 as AbilityId)
        .moveset([MoveId.TACKLE])
        .enemySpecies(SpeciesId.BLISSEY);
      await game.classicMode.startBattle(SpeciesId.SNORLAX);
      const player = game.field.getPlayerPokemon();
      game.move.select(MoveId.TACKLE);
      await game.setTurnOrder([BattlerIndex.PLAYER, BattlerIndex.ENEMY]);
      await game.phaseInterceptor.to("MoveEndPhase");
      expect(player.turnData.hitCount).toBe(3);
    }, 40000);

    it("leftover strikes reach the other foe when the target faints", async () => {
      game.override
        .battleStyle("double")
        .startingWave(2)
        .ability(6171 as AbilityId)
        .enemySpecies(SpeciesId.BLISSEY)
        .moveset([MoveId.TACKLE, MoveId.CELEBRATE]);
      await game.classicMode.startBattle(SpeciesId.FEEBAS, SpeciesId.FEEBAS);
      const [weakFoe, otherFoe] = game.scene.getEnemyField();
      weakFoe.hp = 1;
      const before = otherFoe.hp;
      game.move.select(MoveId.TACKLE, 0, BattlerIndex.ENEMY);
      game.move.select(MoveId.CELEBRATE, 1);
      await game.toEndOfTurn();
      expect(weakFoe.isFainted()).toBe(true);
      expect(otherFoe.hp).toBeLessThan(before);
    }, 40000);
  });
});
