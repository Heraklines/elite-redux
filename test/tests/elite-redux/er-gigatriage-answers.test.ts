/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import Overrides from "#app/overrides";
import { speciesEggMoves } from "#balance/moves/egg-moves";
import { EvolutionItem, pokemonEvolutions } from "#balance/pokemon-evolutions";
import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import { speciesEggTiers } from "#balance/species-egg-tiers";
import { speciesStarterCosts } from "#balance/starters";
import { allAbilities, allMoves } from "#data/data-lists";
import { ER_UNIMPLEMENTED_STUB_ABILITY_IDS } from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { HornswoggleAbAttr, RUMBLING_FORM_KEY } from "#data/elite-redux/abilities/gigatriage-batch4-mechanics";
import { DEATH_OMEN_GRAVE_GLIMPSE_ID } from "#data/elite-redux/abilities/gigatriage-batch5-mechanics";
import { PostFaintSpreadDetonateAbAttr } from "#data/elite-redux/archetypes/post-faint-spread-detonate";
import {
  ER_BRUTAL_TALON_SPECIES_ID,
  ER_CLOCKWORK_LEAVANNY_SPECIES_ID,
  ER_CLOCKWORK_SEWADDLE_SPECIES_ID,
  ER_CLOCKWORK_SWADLOON_SPECIES_ID,
  ER_FAKEMON_PITCH_SPECIES,
  ER_FRENZIED_JAWS_SPECIES_ID,
  ER_GHOLDENDOUGH_SPECIES_ID,
  ER_GOROCHU_SPECIES_ID,
  ER_KAMIGUTORA_SPECIES_ID,
  ER_MANIDAMOTH_SPECIES_ID,
  ER_MISSINGNO_REDUX_SPECIES_ID,
  ER_SAVAGE_SNAP_SPECIES_ID,
  MISSINGNO_STRIPPED_LEGEND_MOVES,
} from "#data/elite-redux/er-fakemon-pitch-species";
import { movePool } from "#data/elite-redux/er-fun-mode";
import { isErLockedForm, isErLockedSpecies } from "#data/elite-redux/er-locked-species";
import { getMoveRandomizerCandidates } from "#data/elite-redux/er-move-randomizer";
import { ER_NEWCOMER_FORMS } from "#data/elite-redux/er-newcomer-forms";
import { ErTacticalItemModifier, erTacticalItemType } from "#data/elite-redux/er-tactical-items";
import { getRegisteredCustomMoveBySlug } from "#data/elite-redux/move-studio/init-custom-moves";
import { getMoveTargets } from "#data/moves/move-utils";
import { pokemonFormChanges } from "#data/pokemon-forms";
import { TerrainType } from "#data/terrain";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerIndex } from "#enums/battler-index";
import { BattlerTagType } from "#enums/battler-tag-type";
import { EggTier } from "#enums/egg-type";
import { FormChangeItem } from "#enums/form-change-item";
import { HitResult } from "#enums/hit-result";
import { MoveCategory } from "#enums/move-category";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { MoveTarget } from "#enums/move-target";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";
import { EvolutionItemModifier } from "#modifiers/modifier";
import { EvolutionItemModifierType, ModifierTypeOption } from "#modifiers/modifier-type";
import { LevelUpPhase } from "#phases/level-up-phase";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { sortInSpeedOrder } from "#utils/speed-order";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const T = PokemonType;
const ECHO_STEP = 7100;
const TULIP_TWIRL = 7101;
const MARTIAL_TANGO = 7102;
const MOSHPIT_THRASH = 7103;
const BAKE_IT_RAIN = 7104;
const DRAGOON_TALON = 7105;
const SILK_THRUST = 7106;
const VISCOUS_REND = 7107;
const GRAVE_GLIMPSE = 7108;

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
    expect(levelMoves(ER_CLOCKWORK_LEAVANNY_SPECIES_ID)).toContainEqual([36, SILK_THRUST]);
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
  ] as const)(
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
    ])(
      "a foe's contact hit on pick %i leaves %i on the attacker, even a same-gender one",
      async (pick, tag) => {
        game.override.ability(6152 as AbilityId).enemyMoveset(MoveId.TACKLE);
        await game.classicMode.startBattle(SpeciesId.BLISSEY);
        const player = game.field.getPlayerPokemon();
        const enemy = game.field.getEnemyPokemon();
        vi.spyOn(enemy, "isOppositeGender").mockReturnValue(false);
        procs(player, pick);
        game.move.select(MoveId.CELEBRATE);
        await game.toNextTurn();
        expect(enemy.getTag(tag)).toBeDefined();
      },
      40000,
    );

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

// ---------------------------------------------------------------------------------------------------------------
// Stage 3: abilities B (Tinkerer, Pinstress, the Clockwork line, Tinkaton Mega Y, Hornswoggle, Gorochu, Kamigutora).
// ---------------------------------------------------------------------------------------------------------------

const RUMBLING = RUMBLING_FORM_KEY;

const ABILITIES_B = [6146, 6147, 6148, 6149, 6168, 6178, 6179, 6180, 6181, 6182, 6187, 6188];

/** A single-target, single-hit, damaging Hammer move that ER flags HAMMER_BASED. */
const hammerMove = () =>
  Object.values(allMoves).find(
    m =>
      m != null
      && m.hasFlag(MoveFlags.HAMMER_BASED)
      && m.category === MoveCategory.PHYSICAL
      && !m.hasAttr("MultiHitAttr")
      && m.power > 0
      && m.moveTarget === MoveTarget.NEAR_OTHER,
  )!;

describe("Gigatriage answers: abilities B", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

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

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("every ability in this stage is built, not a stub, and has real text", () => {
    for (const id of ABILITIES_B) {
      expect(ER_UNIMPLEMENTED_STUB_ABILITY_IDS).not.toContain(id);
      expect(allAbilities[id].unimplemented, `ability ${id}`).toBe(false);
      expect(allAbilities[id].description).not.toMatch(/Not implemented/);
      expect(allAbilities[id].attrs.length, `ability ${id}`).toBeGreaterThan(0);
    }
  });

  describe("Tinkerer", () => {
    const def = (p: Pokemon) => p.getEffectiveStat(Stat.DEF);

    it("the holder gets 1.2x Defense, in singles too", async () => {
      await game.classicMode.startBattle(SpeciesId.BLISSEY);
      const player = game.field.getPlayerPokemon();
      const plain = def(player);
      game.field.mockAbility(player, 6187 as AbilityId);
      expect(def(player) / plain).toBeCloseTo(1.2, 2);
    }, 40000);

    it("a Steel-type ally gets 1.2x Defense, a non-Steel ally gets none", async () => {
      game.override.battleStyle("double").startingWave(2);
      await game.classicMode.startBattle(SpeciesId.BLISSEY, SpeciesId.SKARMORY);
      const [holder, steelAlly] = game.scene.getPlayerField();
      const plain = def(steelAlly);
      game.field.mockAbility(holder, 6187 as AbilityId);
      expect(def(steelAlly) / plain).toBeCloseTo(1.2, 2);
      vi.spyOn(steelAlly, "isOfType").mockReturnValue(false);
      expect(def(steelAlly) / plain).toBeCloseTo(1, 2);
    }, 40000);
  });

  describe("Pinstress", () => {
    it("single foe: 1.2x power; two foes: both are hit at 0.6x of the plain hit; status moves are untouched", async () => {
      game.override.battleStyle("double").startingWave(2).enemySpecies(SpeciesId.BLISSEY);
      await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SNORLAX);
      const [holder] = game.scene.getPlayerField();
      const foes = game.scene.getEnemyField();
      const plain = power(holder, foes[0], MoveId.TACKLE);
      const plainSpore = getMoveTargets(holder, MoveId.SPORE);
      const plainSporePower = power(holder, foes[0], MoveId.SPORE);
      game.field.mockAbility(holder, 6188 as AbilityId);
      const both = getMoveTargets(holder, MoveId.TACKLE);
      expect(both.multiple).toBe(true);
      expect(both.targets).toHaveLength(2);
      // The 0.75 spread cut is applied on top by the damage formula: 0.8 * 0.75 = 0.6.
      expect(power(holder, foes[0], MoveId.TACKLE) / plain).toBeCloseTo(0.8, 5);
      expect(getMoveTargets(holder, MoveId.SPORE)).toEqual(plainSpore);
      expect(power(holder, foes[0], MoveId.SPORE)).toBe(plainSporePower);
      // One foe left: back to a plain single hit at 1.2x.
      foes[1].hp = 0;
      vi.spyOn(foes[1], "isActive").mockReturnValue(false);
      expect(getMoveTargets(holder, MoveId.TACKLE).targets).toHaveLength(1);
      expect(power(holder, foes[0], MoveId.TACKLE) / plain).toBeCloseTo(1.2, 5);
    }, 40000);

    it("Pollen Puff keeps its single target so it can still be aimed at the ally", async () => {
      game.override.battleStyle("double").startingWave(2).enemySpecies(SpeciesId.BLISSEY);
      await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SNORLAX);
      const [holder] = game.scene.getPlayerField();
      const plain = getMoveTargets(holder, MoveId.POLLEN_PUFF);
      game.field.mockAbility(holder, 6188 as AbilityId);
      expect(getMoveTargets(holder, MoveId.POLLEN_PUFF)).toEqual(plain);
      expect(getMoveTargets(holder, MoveId.POLLEN_PUFF).multiple).toBe(false);
    }, 40000);

    it("hits both foes for real, and a multi-hit move keeps one target at 1.2x", async () => {
      game.override.battleStyle("double").startingWave(2).enemySpecies(SpeciesId.BLISSEY);
      await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SNORLAX);
      const [holder] = game.scene.getPlayerField();
      const foes = game.scene.getEnemyField();
      const plainSlap = power(holder, foes[0], MoveId.DOUBLE_SLAP);
      game.field.mockAbility(holder, 6188 as AbilityId);
      expect(getMoveTargets(holder, MoveId.DOUBLE_SLAP).multiple).toBe(false);
      expect(power(holder, foes[0], MoveId.DOUBLE_SLAP) / plainSlap).toBeCloseTo(1.2, 5);
      game.override.moveset([MoveId.TACKLE, MoveId.CELEBRATE]);
      game.move.select(MoveId.TACKLE, 0);
      game.move.select(MoveId.CELEBRATE, 1);
      await game.toEndOfTurn();
      for (const foe of foes) {
        expect(foe.hp).toBeLessThan(foe.getMaxHp());
      }
    }, 40000);
  });

  describe("Tinkaton Mega Y kit", () => {
    it("Carpenter lays a Spikes layer on the foe's side per Hammer hit and lowers Defense; other moves do not", async () => {
      const hammer = hammerMove();
      expect(hammer, "some move is flagged HAMMER_BASED").toBeDefined();
      game.override
        .ability(6146 as AbilityId)
        .moveset([hammer.id, MoveId.TACKLE])
        .enemySpecies(SpeciesId.BLISSEY);
      await game.classicMode.startBattle(SpeciesId.TINKATON);
      const enemy = game.field.getEnemyPokemon();
      game.move.select(MoveId.TACKLE);
      await game.toNextTurn();
      expect(game.scene.arena.getTagOnSide(ArenaTagType.SPIKES, ArenaTagSide.ENEMY)).toBeUndefined();
      game.move.select(hammer.id);
      await game.toNextTurn();
      const spikes = game.scene.arena.getTagOnSide(ArenaTagType.SPIKES, ArenaTagSide.ENEMY) as unknown as {
        layers: number;
      };
      expect(spikes?.layers).toBe(1);
      expect(enemy.getStatStage(Stat.DEF)).toBeLessThan(0);
    }, 60000);

    it("Spin Smash makes a Hammer move hit both foes and leaves other moves single-target", async () => {
      const hammer = hammerMove();
      game.override.battleStyle("double").startingWave(2);
      await game.classicMode.startBattle(SpeciesId.TINKATON, SpeciesId.TINKATON);
      const [holder] = game.scene.getPlayerField();
      expect(getMoveTargets(holder, hammer.id).multiple).toBe(false);
      game.field.mockAbility(holder, 6147 as AbilityId);
      expect(getMoveTargets(holder, hammer.id).multiple).toBe(true);
      expect(getMoveTargets(holder, hammer.id).targets).toHaveLength(2);
      expect(getMoveTargets(holder, MoveId.TACKLE).multiple).toBe(false);
      // Super Slammer (1.3x on Hammer moves) is the other half.
      const foe = game.scene.getEnemyField()[0];
      expect(allAbilities[6147].attrs.length).toBeGreaterThan(1);
      expect(power(holder, foe, hammer.id)).toBeGreaterThan(0);
    }, 40000);

    it("Nimble Nymph orders a Fairy move as if Speed were 1.5x, other moves and a faster foe not", async () => {
      await game.classicMode.startBattle(SpeciesId.BLISSEY);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      const entry = (pokemon: Pokemon, move: MoveId) => ({
        getPokemon: () => pokemon,
        move: { getMove: () => allMoves[move] },
      });
      const order = (move: MoveId) => sortInSpeedOrder([entry(enemy, MoveId.TACKLE), entry(player, move)]);
      const foeSpeed = (spd: number) =>
        vi.spyOn(enemy, "getEffectiveStat").mockImplementation((stat: Stat) => (stat === Stat.SPD ? spd : 100));
      vi.spyOn(player, "getEffectiveStat").mockImplementation((stat: Stat) => (stat === Stat.SPD ? 100 : 100));
      foeSpeed(130);
      expect(order(MoveId.TACKLE)[0].getPokemon()).toBe(enemy);
      game.field.mockAbility(player, 6148 as AbilityId);
      // Pixilate turns Tackle into a Fairy move: 100 x 1.5 beats 130.
      expect(player.getMoveType(allMoves[MoveId.TACKLE])).toBe(T.FAIRY);
      expect(order(MoveId.TACKLE)[0].getPokemon()).toBe(player);
      // A non-Fairy move is not boosted, and 1.5x does not beat 160.
      expect(order(MoveId.BUG_BUZZ)[0].getPokemon()).toBe(enemy);
      foeSpeed(160);
      expect(order(MoveId.TACKLE)[0].getPokemon()).toBe(enemy);
      // The real stat is untouched.
      expect(player.getEffectiveStat(Stat.SPD)).toBe(100);
    }, 40000);

    it("Artificer: Steel moves 1.2x and ignore abilities, other moves neither", async () => {
      await game.classicMode.startBattle(SpeciesId.TINKATON);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      const plainSteel = power(player, enemy, MoveId.IRON_HEAD);
      const plainTackle = power(player, enemy, MoveId.TACKLE);
      game.field.mockAbility(player, 6149 as AbilityId);
      expect(power(player, enemy, MoveId.IRON_HEAD) / plainSteel).toBeCloseTo(1.2, 5);
      expect(power(player, enemy, MoveId.TACKLE)).toBe(plainTackle);
      const ignores = (move: MoveId) =>
        allMoves[move].doesFlagEffectApply({ flag: MoveFlags.IGNORE_ABILITIES, user: player, target: enemy });
      expect(ignores(MoveId.IRON_HEAD)).toBe(true);
      expect(ignores(MoveId.TACKLE)).toBe(false);
    }, 40000);

    it("Tinkaton Mega Y is open with TINKATONITE_Y and its posted abilities", () => {
      const def = ER_NEWCOMER_FORMS.find(d => d.slug === "tinkaton_mega_y")!;
      expect(def.locked).toBeUndefined();
      expect(def.item).toBe(FormChangeItem.TINKATONITE_Y);
      expect([...def.actives, ...def.innates]).toEqual([6146, 5320, 5013, 6147, 6148, 6149]);
      expect(isErLockedForm(SpeciesId.TINKATON, "mega-y")).toBe(false);
      const edge = (pokemonFormChanges[SpeciesId.TINKATON] ?? []).filter(fc => fc.formKey === "mega-y");
      expect((edge[0].trigger as unknown as { item: FormChangeItem }).item).toBe(FormChangeItem.TINKATONITE_Y);
    });
  });

  describe("Clockwork Sewaddle line", () => {
    const ids = [ER_CLOCKWORK_SEWADDLE_SPECIES_ID, ER_CLOCKWORK_SWADLOON_SPECIES_ID, ER_CLOCKWORK_LEAVANNY_SPECIES_ID];

    it("all three species and the Mega are open", () => {
      for (const id of ids) {
        expect(isErLockedSpecies(id)).toBe(false);
      }
      expect(isErLockedForm(ER_CLOCKWORK_LEAVANNY_SPECIES_ID, "mega")).toBe(false);
    });

    it("the first stage is a cost 3 Rare starter and the line evolves at 16 and 28", () => {
      expect((speciesStarterCosts as Record<number, number>)[ER_CLOCKWORK_SEWADDLE_SPECIES_ID]).toBe(3);
      expect((speciesEggTiers as Record<number, EggTier>)[ER_CLOCKWORK_SEWADDLE_SPECIES_ID]).toBe(EggTier.RARE);
      const edge = (from: number, to: number) =>
        (pokemonEvolutions as Record<number, { speciesId: number; level: number }[]>)[from]?.find(
          e => e.speciesId === to,
        );
      expect(edge(ER_CLOCKWORK_SEWADDLE_SPECIES_ID, ER_CLOCKWORK_SWADLOON_SPECIES_ID)?.level).toBe(16);
      expect(edge(ER_CLOCKWORK_SWADLOON_SPECIES_ID, ER_CLOCKWORK_LEAVANNY_SPECIES_ID)?.level).toBe(28);
    });

    it("the Mega uses its own stone, and the learnsets carry the Steel moves and Silk Thrust", () => {
      const edge = (pokemonFormChanges[ER_CLOCKWORK_LEAVANNY_SPECIES_ID] ?? []).filter(fc => fc.formKey === "mega");
      expect((edge[0].trigger as unknown as { item: FormChangeItem }).item).toBe(FormChangeItem.CLOCKWORK_LEAVANNITE);
      expect(levelMoves(ER_CLOCKWORK_SEWADDLE_SPECIES_ID)).toContainEqual([26, MoveId.GYRO_BALL]);
      expect(levelMoves(ER_CLOCKWORK_SWADLOON_SPECIES_ID)).toContainEqual([1, MoveId.IRON_DEFENSE]);
      expect(levelMoves(ER_CLOCKWORK_LEAVANNY_SPECIES_ID)).toContainEqual([34, MoveId.IRON_HEAD]);
      expect(levelMoves(ER_CLOCKWORK_LEAVANNY_SPECIES_ID)).toContainEqual([36, SILK_THRUST]);
    });
  });

  describe("Hornswoggle", () => {
    it("Gorochu: the type becomes the move's type after each hit, one move at a time", async () => {
      game.override.ability(6168 as AbilityId).moveset([MoveId.THUNDERBOLT, MoveId.CRUNCH]);
      await game.classicMode.startBattle(ER_GOROCHU_SPECIES_ID as unknown as SpeciesId);
      const player = game.field.getPlayerPokemon();
      expect(player.getTypes()).toEqual([T.ELECTRIC, T.DARK]);
      game.move.select(MoveId.THUNDERBOLT);
      await game.toNextTurn();
      expect(player.getTypes()).toEqual([T.ELECTRIC]);
      game.move.select(MoveId.CRUNCH);
      await game.toNextTurn();
      expect(player.getTypes()).toEqual([T.DARK]);
    }, 60000);

    it("only the last strike of a multi-hit move, and never a status move or a Struggle", async () => {
      await game.classicMode.startBattle(SpeciesId.BLISSEY);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      game.field.mockAbility(player, 6168 as AbilityId);
      const attr = allAbilities[6168].attrs.find(a => a instanceof HornswoggleAbAttr)!;
      const params = (move: MoveId) =>
        ({
          pokemon: player,
          opponent: enemy,
          move: allMoves[move],
          hitResult: HitResult.EFFECTIVE,
          damage: 10,
          simulated: false,
        }) as never;
      player.turnData.hitsLeft = 2;
      expect(attr.canApply(params(MoveId.DOUBLE_KICK))).toBe(false);
      player.turnData.hitsLeft = 1;
      expect(attr.canApply(params(MoveId.DOUBLE_KICK))).toBe(true);
      expect(attr.canApply(params(MoveId.CELEBRATE))).toBe(false);
      expect(attr.canApply(params(MoveId.STRUGGLE))).toBe(false);
      // Already exactly that type: no change.
      vi.spyOn(player, "getTypes").mockReturnValue([T.FIGHTING]);
      expect(attr.canApply(params(MoveId.DOUBLE_KICK))).toBe(false);
    }, 40000);
  });

  describe("Kamigutora kit", () => {
    const BITE_HOLDER = SpeciesId.SNORLAX;

    it("Shock and Aww: a bite infatuates (ignoring gender) and flinches the target", async () => {
      game.override.ability(6178 as AbilityId).moveset([MoveId.PSYCHIC_FANGS]);
      await game.classicMode.startBattle(BITE_HOLDER);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      vi.spyOn(enemy, "isOppositeGender").mockReturnValue(false);
      vi.spyOn(player, "randBattleSeedInt").mockReturnValue(0);
      game.move.select(MoveId.PSYCHIC_FANGS);
      await game.setTurnOrder([BattlerIndex.PLAYER, BattlerIndex.ENEMY]);
      await game.phaseInterceptor.to("MoveEndPhase");
      expect(enemy.getTag(BattlerTagType.INFATUATED)).toBeDefined();
      expect(enemy.getTag(BattlerTagType.FLINCHED)).toBeDefined();
    }, 40000);

    it("Shock and Aww: a non-biting move does nothing", async () => {
      game.override.ability(6178 as AbilityId).moveset([MoveId.TACKLE]);
      await game.classicMode.startBattle(BITE_HOLDER);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      vi.spyOn(enemy, "isOppositeGender").mockReturnValue(false);
      vi.spyOn(player, "randBattleSeedInt").mockReturnValue(0);
      game.move.select(MoveId.TACKLE);
      await game.setTurnOrder([BattlerIndex.PLAYER, BattlerIndex.ENEMY]);
      await game.phaseInterceptor.to("MoveEndPhase");
      expect(enemy.getTag(BattlerTagType.INFATUATED)).toBeUndefined();
      expect(enemy.getTag(BattlerTagType.FLINCHED)).toBeUndefined();
    }, 40000);

    it("Shock and Gnaw: a bite paralyzes and flinches, an Electric target is immune to both", async () => {
      game.override.ability(6182 as AbilityId).moveset([MoveId.PSYCHIC_FANGS]);
      await game.classicMode.startBattle(BITE_HOLDER);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      vi.spyOn(player, "randBattleSeedInt").mockReturnValue(0);
      game.move.select(MoveId.PSYCHIC_FANGS);
      await game.setTurnOrder([BattlerIndex.PLAYER, BattlerIndex.ENEMY]);
      await game.phaseInterceptor.to("MoveEndPhase");
      expect(enemy.status?.effect).toBe(StatusEffect.PARALYSIS);
      expect(enemy.getTag(BattlerTagType.FLINCHED)).toBeDefined();
    }, 40000);

    it("Shock and Gnaw: an Electric target is neither paralyzed nor flinched", async () => {
      game.override
        .ability(6182 as AbilityId)
        .moveset([MoveId.PSYCHIC_FANGS])
        .enemySpecies(SpeciesId.PIKACHU);
      await game.classicMode.startBattle(BITE_HOLDER);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      vi.spyOn(player, "randBattleSeedInt").mockReturnValue(0);
      game.move.select(MoveId.PSYCHIC_FANGS);
      await game.setTurnOrder([BattlerIndex.PLAYER, BattlerIndex.ENEMY]);
      await game.phaseInterceptor.to("MoveEndPhase");
      expect(enemy.status).toBeFalsy();
      expect(enemy.getTag(BattlerTagType.FLINCHED)).toBeUndefined();
    }, 40000);

    it("Cuteness Aggression answers a hit with a Thunderous Kick and keeps Multiscale", async () => {
      game.override.ability(6179 as AbilityId).enemyMoveset(MoveId.TACKLE);
      await game.classicMode.startBattle(SpeciesId.BLISSEY);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      const names = allAbilities[6179].attrs.map(a => a.constructor.name);
      expect(names).toEqual(
        expect.arrayContaining(allAbilities[AbilityId.MULTISCALE].attrs.map(a => a.constructor.name)),
      );
      expect(names).toContain("CounterAttackOnHitAbAttr");
      game.move.select(MoveId.CELEBRATE);
      await game.toNextTurn();
      expect(player.hp).toBeLessThan(player.getMaxHp());
      expect(enemy.hp).toBeLessThan(enemy.getMaxHp());
    }, 40000);

    it("Provoke: once per entry in doubles the ally uses Work Up at turn end, and not again", async () => {
      game.override.battleStyle("double").startingWave(2);
      await game.classicMode.startBattle(SpeciesId.BLISSEY, SpeciesId.CHANSEY);
      const [holder, ally] = game.scene.getPlayerField();
      game.field.mockAbility(holder, 6181 as AbilityId);
      game.move.select(MoveId.CELEBRATE, 0);
      game.move.select(MoveId.CELEBRATE, 1);
      await game.toNextTurn();
      expect(ally.getStatStage(Stat.ATK)).toBe(1);
      expect(ally.getStatStage(Stat.SPATK)).toBe(1);
      expect(holder.getStatStage(Stat.ATK)).toBe(0);
      game.move.select(MoveId.CELEBRATE, 0);
      game.move.select(MoveId.CELEBRATE, 1);
      await game.toNextTurn();
      expect(ally.getStatStage(Stat.ATK)).toBe(1);
    }, 60000);

    it("Provoke: in triples both allies use Work Up", async () => {
      game.override.battleStyle("triple").startingWave(2);
      await game.classicMode.startBattle(SpeciesId.BLISSEY, SpeciesId.CHANSEY, SpeciesId.SNORLAX);
      const [holder, ally1, ally2] = game.scene.getPlayerField();
      game.field.mockAbility(holder, 6181 as AbilityId);
      for (let i = 0; i < 3; i++) {
        game.move.select(MoveId.CELEBRATE, i);
      }
      await game.toNextTurn();
      expect(ally1.getStatStage(Stat.ATK)).toBe(1);
      expect(ally2.getStatStage(Stat.ATK)).toBe(1);
      expect(holder.getStatStage(Stat.ATK)).toBe(0);
    }, 60000);

    it("Provoke does nothing in singles", async () => {
      await game.classicMode.startBattle(SpeciesId.BLISSEY);
      const player = game.field.getPlayerPokemon();
      game.field.mockAbility(player, 6181 as AbilityId);
      game.move.select(MoveId.CELEBRATE);
      await game.toNextTurn();
      expect(player.getStatStage(Stat.ATK)).toBe(0);
    }, 40000);
  });

  describe("Kamigutora Playful and Rumbling", () => {
    const KAMIGUTORA = ER_KAMIGUTORA_SPECIES_ID as unknown as SpeciesId;
    const formKey = (p: Pokemon) => p.species.forms[p.formIndex]?.formKey ?? "";

    it("the species is a cost 5 Epic starter with the biting learnset, and Rumbling is open", () => {
      expect(isErLockedSpecies(ER_KAMIGUTORA_SPECIES_ID)).toBe(false);
      expect(isErLockedForm(ER_KAMIGUTORA_SPECIES_ID, RUMBLING)).toBe(false);
      expect((speciesStarterCosts as Record<number, number>)[ER_KAMIGUTORA_SPECIES_ID]).toBe(5);
      expect((speciesEggTiers as Record<number, EggTier>)[ER_KAMIGUTORA_SPECIES_ID]).toBe(EggTier.EPIC);
      for (const [level, move] of [
        [1, MoveId.BITE],
        [28, MoveId.CRUNCH],
        [36, MoveId.THUNDEROUS_KICK],
        [52, MoveId.ICE_FANG],
      ] as const) {
        expect(levelMoves(ER_KAMIGUTORA_SPECIES_ID)).toContainEqual([level, move]);
      }
      const edges = pokemonFormChanges[ER_KAMIGUTORA_SPECIES_ID] ?? [];
      expect(edges.some(fc => fc.preFormKey === "" && fc.formKey === RUMBLING)).toBe(true);
      expect(edges.filter(fc => fc.preFormKey === RUMBLING && fc.formKey === "")).toHaveLength(2);
    });

    it("a damaging hit turns Playful into Rumbling at the end of that turn, and it stays Rumbling", async () => {
      game.override.enemyMoveset(MoveId.TACKLE).moveset([MoveId.CELEBRATE]);
      await game.classicMode.startBattle(KAMIGUTORA);
      const player = game.field.getPlayerPokemon();
      expect(formKey(player)).toBe("");
      game.move.select(MoveId.CELEBRATE);
      await game.phaseInterceptor.to("MoveEndPhase");
      expect(formKey(player)).toBe("");
      await game.toNextTurn();
      expect(formKey(player)).toBe(RUMBLING);
      game.move.select(MoveId.CELEBRATE);
      await game.toNextTurn();
      expect(formKey(player)).toBe(RUMBLING);
    }, 60000);

    it("two turns unhit change it anyway, one does not", async () => {
      game.override.enemyMoveset(MoveId.CELEBRATE);
      await game.classicMode.startBattle(KAMIGUTORA);
      const player = game.field.getPlayerPokemon();
      game.move.select(MoveId.CELEBRATE);
      await game.toNextTurn();
      expect(formKey(player)).toBe("");
      game.move.select(MoveId.CELEBRATE);
      await game.toNextTurn();
      expect(formKey(player)).toBe(RUMBLING);
    }, 60000);

    it("healing to full changes nothing, and a hit-free Rumbling returns to Playful on switch-out", async () => {
      game.override.enemyMoveset(MoveId.CELEBRATE);
      await game.classicMode.startBattle(KAMIGUTORA, SpeciesId.BLISSEY);
      const player = game.field.getPlayerPokemon();
      player.hp = Math.floor(player.getMaxHp() / 2);
      game.move.select(MoveId.CELEBRATE);
      await game.toNextTurn();
      expect(formKey(player)).toBe("");
      game.move.select(MoveId.CELEBRATE);
      await game.toNextTurn();
      expect(formKey(player)).toBe(RUMBLING);
      game.doSwitchPokemon(1);
      await game.toNextTurn();
      expect(formKey(player)).toBe("");
    }, 90000);

    it("a Rumbling Kamigutora is Playful again when the next battle starts", async () => {
      game.override.enemyMoveset(MoveId.CELEBRATE);
      await game.classicMode.startBattle(KAMIGUTORA);
      const player = game.field.getPlayerPokemon();
      for (let turn = 0; turn < 2; turn++) {
        game.move.select(MoveId.CELEBRATE);
        await game.toNextTurn();
      }
      expect(formKey(player)).toBe(RUMBLING);
      game.move.use(MoveId.CELEBRATE);
      await game.doKillOpponents();
      await game.toNextWave();
      expect(formKey(player)).toBe("");
    }, 90000);
  });

  describe("Pikachu with a Thunder Stone offers Raichu or Gorochu", () => {
    const stoneApply = (pikachu: Pokemon) => {
      const spy = vi.spyOn(game.scene.phaseManager, "unshiftNew");
      const modifier = new EvolutionItemModifier(
        new EvolutionItemModifierType(EvolutionItem.THUNDER_STONE),
        pikachu.id,
      );
      const applied = modifier.apply(pikachu as never);
      const call = spy.mock.calls.find(c => c[0] === "EvolutionPhase");
      return {
        applied,
        choices: (call?.[5] ?? []) as { speciesId: number }[],
        first: call?.[2] as { speciesId: number },
      };
    };

    it("Pikachu and partner Pikachu get both edges, Gorochu is open", async () => {
      await game.classicMode.startBattle(SpeciesId.PIKACHU);
      expect(isErLockedSpecies(ER_GOROCHU_SPECIES_ID)).toBe(false);
      const edges = (
        pokemonEvolutions as Record<number, { speciesId: number; preFormKey: string | null; item: number | null }[]>
      )[SpeciesId.PIKACHU];
      for (const pre of ["", "partner"]) {
        const thunder = edges.filter(e => e.item === EvolutionItem.THUNDER_STONE && (e.preFormKey ?? "") === pre);
        expect(thunder.map(e => e.speciesId)).toEqual([SpeciesId.RAICHU, ER_GOROCHU_SPECIES_ID]);
      }
    }, 40000);

    it("the stone queues the evolution prompt with Raichu first and Gorochu second", async () => {
      await game.classicMode.startBattle(SpeciesId.PIKACHU);
      const pikachu = game.field.getPlayerPokemon();
      const { applied, choices, first } = stoneApply(pikachu);
      expect(applied).toBe(true);
      expect(choices.map(c => c.speciesId)).toEqual([SpeciesId.RAICHU, ER_GOROCHU_SPECIES_ID]);
      expect(first.speciesId).toBe(SpeciesId.RAICHU);
    }, 40000);

    it("a stone with a single valid edge (any other line) still goes straight through without a prompt", async () => {
      await game.classicMode.startBattle(SpeciesId.MAGIKARP);
      const all = pokemonEvolutions as Record<
        number,
        { speciesId: number; item: number | null; preFormKey: string | null; condition: unknown }[]
      >;
      const [fromId, edge] = Object.entries(all)
        .flatMap(([from, edges]) =>
          edges
            .filter(e => (e.item ?? 0) > 0 && e.condition == null && (e.preFormKey ?? "") === "")
            .filter(e => edges.filter(o => o.item === e.item && (o.preFormKey ?? "") === "").length === 1)
            .map(e => [Number(from), e] as const),
        )
        .find(([from]) => from < 1000)!;
      const mon = game.scene.addPlayerPokemon(getPokemonSpecies(fromId), 30);
      const spy = vi.spyOn(game.scene.phaseManager, "unshiftNew");
      const modifier = new EvolutionItemModifier(new EvolutionItemModifierType(edge.item as EvolutionItem), mon.id);
      expect(modifier.apply(mon as never)).toBe(true);
      const call = spy.mock.calls.find(c => c[0] === "EvolutionPhase");
      expect((call?.[5] as unknown[]).length).toBe(0);
    }, 40000);

    it("no other stone line offers two valid edges at once except the ones that always did", () => {
      const multi: string[] = [];
      for (const [from, edges] of Object.entries(
        pokemonEvolutions as Record<
          string,
          { speciesId: number; item: number | null; preFormKey: string | null; condition: unknown }[]
        >,
      )) {
        const byKey = new Map<string, typeof edges>();
        for (const e of edges.filter(x => (x.item ?? 0) > 0 && x.condition == null)) {
          const key = `${e.item}:${e.preFormKey ?? ""}`;
          byKey.set(key, [...(byKey.get(key) ?? []), e]);
        }
        for (const [key, list] of byKey) {
          if (list.length > 1) {
            multi.push(`${from}:${key}`);
          }
        }
      }
      expect(multi.filter(k => !k.startsWith(`${SpeciesId.PIKACHU}:`))).toEqual([]);
    });
  });

  describe("Jigglypuff level 20 evolutions", () => {
    it("every level-20 Fakemon evolution is offered together and goes through the prompt", async () => {
      await game.classicMode.startBattle(SpeciesId.MAGIKARP);
      const puff = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.JIGGLYPUFF), 20);
      const valid = puff.getValidEvolutions();
      const expected = (
        pokemonEvolutions as Record<number, { speciesId: number; level: number; item: number | null }[]>
      )[SpeciesId.JIGGLYPUFF].filter(e => !e.item && e.level === 20);
      expect(valid.map(e => e.speciesId).sort()).toEqual(expected.map(e => e.speciesId).sort());
      expect(valid.length).toBeGreaterThanOrEqual(2);
      const spy = vi.spyOn(game.scene.phaseManager, "unshiftNew");
      game.scene.getPlayerParty().push(puff);
      const phase = new LevelUpPhase(game.scene.getPlayerParty().indexOf(puff), 19, 20);
      phase.start();
      phase.end();
      const call = spy.mock.calls.find(c => c[0] === "EvolutionPhase");
      expect(call, "an evolution phase is queued").toBeDefined();
      expect((call?.[5] as unknown[]).length).toBe(valid.length);
    }, 60000);
  });
});

describe("Gigatriage answers: species and forms (stage 4)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  const power = (user: Pokemon, target: Pokemon, move: MoveId) =>
    allMoves[move].calculateBattlePower(user, target, true);
  const levels = (from: number, to: number) =>
    ((pokemonEvolutions as Record<number, { speciesId: number; level: number; item: number | null }[]>)[from] ?? [])
      .filter(e => e.speciesId === to && !e.item)
      .map(e => e.level);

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
    for (const id of [6125, 6126]) {
      expect(ER_UNIMPLEMENTED_STUB_ABILITY_IDS).toContain(id);
    }
    for (const id of [6131, 6150, 6153, 6154, 6155, 6156, 6170, 6185, 6130]) {
      expect(ER_UNIMPLEMENTED_STUB_ABILITY_IDS).not.toContain(id);
      expect(allAbilities[id].unimplemented, `ability ${id}`).toBe(false);
      expect(allAbilities[id].description).not.toMatch(/Not implemented/);
    }
    expect(allAbilities[6131].name).toBe("Death Omen");
  });

  it("Dynamight: ball, bomb and explosive moves hit 1.3x harder, other moves do not", async () => {
    game.override.ability(6155 as AbilityId);
    await game.classicMode.startBattle(SpeciesId.PUMPKABOO);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const moves = [MoveId.SHADOW_BALL, MoveId.EXPLOSION, MoveId.SELF_DESTRUCT, MoveId.MIND_BLOWN, MoveId.TACKLE];
    const boosted = moves.map(m => power(player, enemy, m));
    game.override.ability(AbilityId.BALL_FETCH);
    const plain = moves.map(m => power(player, enemy, m));
    for (let i = 0; i < 4; i++) {
      expect(boosted[i] / plain[i], MoveId[moves[i]]).toBeCloseTo(1.3, 5);
    }
    expect(boosted[4]).toBe(plain[4]);
  }, 40000);

  it("Cluster Bomb detonates twice on a KO", async () => {
    game.override.enemyAbility(6156 as AbilityId).enemyStatusEffect(StatusEffect.POISON);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const attr = allAbilities[6156].attrs.find(a => a instanceof PostFaintSpreadDetonateAbAttr);
    expect(attr).toBeDefined();
    expect(allAbilities[6156].bypassFaint).toBe(true);
    const hit = vi.spyOn(player, "damageAndUpdate");
    enemy.hp = 1;
    game.move.select(MoveId.CELEBRATE);
    await game.toEndOfTurn();
    expect(enemy.isFainted()).toBe(true);
    expect(hit.mock.calls.filter(c => (c[0] as number) > 0).length).toBe(2);
  }, 40000);

  it("Apparition keeps its stat boosts through Eerie Fog while a foe without it loses one stage", async () => {
    // Not a Ghost or Psychic type: those are exempt from the decay on their own.
    game.override.ability(6130 as AbilityId);
    await game.classicMode.startBattle(SpeciesId.RATTATA);
    const player = game.field.getPlayerPokemon();
    game.scene.arena.trySetWeather(WeatherType.EERIE_FOG);
    player.setStatStage(Stat.ATK, 2);
    game.move.select(MoveId.CELEBRATE);
    await game.toNextTurn();
    expect(player.getStatStage(Stat.ATK)).toBe(2);
    // Control: without Apparition the +2 decays by one stage.
    const control = game.field.getEnemyPokemon();
    control.setStatStage(Stat.ATK, 2);
    game.move.select(MoveId.CELEBRATE);
    await game.toNextTurn();
    expect(control.getStatStage(Stat.ATK)).toBe(1);
  }, 60000);

  it("Death Omen queues an 80 power Dark Grave Glimpse that lands later and ignores Protect", async () => {
    game.override.ability(6131 as AbilityId).enemyMoveset(MoveId.PROTECT);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const enemy = game.field.getEnemyPokemon();
    const clone = allMoves[DEATH_OMEN_GRAVE_GLIMPSE_ID];
    expect(clone.power).toBe(80);
    expect(clone.type).toBe(T.DARK);
    expect(clone.accuracy).toBe(-1);
    let landed = false;
    for (let i = 0; i < 3 && !landed; i++) {
      game.move.select(MoveId.CELEBRATE);
      await game.toNextTurn();
      landed = enemy.hp < enemy.getMaxHp();
    }
    expect(landed).toBe(true);
  }, 60000);

  it("no random move pool holds the internal Forewarn and Death Omen clones", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    expect(allMoves[DEATH_OMEN_GRAVE_GLIMPSE_ID]).toBeDefined();
    expect(movePool()).not.toContain(DEATH_OMEN_GRAVE_GLIMPSE_ID);
    expect(movePool()).not.toContain(9500);
    const dark = { getTypes: () => [T.DARK], getMoveset: () => [] } as unknown as Parameters<
      typeof getMoveRandomizerCandidates
    >[0];
    expect(getMoveRandomizerCandidates(dark)).not.toContain(DEATH_OMEN_GRAVE_GLIMPSE_ID);
  }, 60000);

  it("True Fear is Intimidate plus Unnerve", () => {
    const names = allAbilities[6185].attrs.map(a => a.constructor.name);
    for (const part of [AbilityId.INTIMIDATE, AbilityId.UNNERVE]) {
      for (const attr of allAbilities[part].attrs) {
        expect(names).toContain(attr.constructor.name);
      }
    }
  });

  it("Leg Sweep hits both foes with a kick every time, and a non-kick still has one target", async () => {
    game.override
      .ability(6153 as AbilityId)
      .battleStyle("double")
      .startingWave(2)
      .moveset([MoveId.HIGH_JUMP_KICK, MoveId.TACKLE]);
    await game.classicMode.startBattle(SpeciesId.HITMONLEE, SpeciesId.CHANSEY);
    const [holder] = game.scene.getPlayerField();
    const enemies = game.scene.getEnemyField();
    expect(getMoveTargets(holder, MoveId.HIGH_JUMP_KICK).targets.length).toBe(enemies.length);
    expect(getMoveTargets(holder, MoveId.HIGH_JUMP_KICK).multiple).toBe(true);
    expect(getMoveTargets(holder, MoveId.TACKLE).multiple).toBe(false);
    // +6 evasion leaves High Jump Kick (90 accuracy) about a 30% chance, so only the ability can make four turns all hit.
    for (const enemy of enemies) {
      enemy.setStatStage(Stat.EVA, 6);
    }
    for (let turn = 0; turn < 4; turn++) {
      for (const enemy of enemies) {
        enemy.hp = enemy.getMaxHp();
      }
      game.move.select(MoveId.HIGH_JUMP_KICK, 0);
      game.move.select(MoveId.TACKLE, 1, BattlerIndex.ENEMY);
      await game.toNextTurn();
      for (const enemy of enemies) {
        expect(enemy.hp, `turn ${turn}`).toBeLessThan(enemy.getMaxHp());
      }
    }
  }, 60000);

  it("Formless Kick makes a kick use Sp. Atk and deal 1.3x, other moves stay physical", async () => {
    game.override.ability(AbilityId.BALL_FETCH).enemySpecies(SpeciesId.CHANSEY);
    await game.classicMode.startBattle(SpeciesId.HITMONLEE);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const hit = (id: MoveId) =>
      enemy.getAttackDamage({ source: player, move: allMoves[id], simulated: true, isCritical: false }).damage;
    const kick = hit(MoveId.HIGH_JUMP_KICK);
    const tackle = hit(MoveId.TACKLE);
    game.field.mockAbility(player, 6154 as AbilityId);
    // Hitmonlee's Sp. Atk is far below its Attack, so the swap shows even through the 1.3x.
    const specialKick = hit(MoveId.HIGH_JUMP_KICK);
    expect(specialKick / kick).toBeCloseTo((1.3 * player.getStat(Stat.SPATK)) / player.getStat(Stat.ATK), 1);
    expect(hit(MoveId.TACKLE)).toBe(tackle);
  }, 40000);

  it("Cataclysm boosts Fire and Water 1.3x in Electric Terrain and Electric 1.5x in rain or sun", async () => {
    game.override.ability(6150 as AbilityId);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const base = (m: MoveId) => {
      game.override.ability(AbilityId.BALL_FETCH);
      const p = power(player, enemy, m);
      game.override.ability(6150 as AbilityId);
      return p;
    };
    const fire = base(MoveId.EMBER);
    const thunderbolt = base(MoveId.THUNDERBOLT);
    game.scene.arena.trySetTerrain(TerrainType.ELECTRIC, true);
    expect(power(player, enemy, MoveId.EMBER) / fire).toBeGreaterThan(1.2);
    game.scene.arena.trySetWeather(WeatherType.RAIN);
    expect(power(player, enemy, MoveId.THUNDERBOLT) / thunderbolt).toBeGreaterThan(1.4);
  }, 40000);

  describe("evolutions", () => {
    it("Crocalor offers Skeledirge and the regional Skeledirge at level 36", async () => {
      await game.classicMode.startBattle(SpeciesId.MAGIKARP);
      const mon = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.CROCALOR), 36);
      const ids = mon.getValidEvolutions().map(e => e.speciesId);
      expect(ids).toEqual(expect.arrayContaining([SpeciesId.SKELEDIRGE, 70100]));
      const spy = vi.spyOn(game.scene.phaseManager, "unshiftNew");
      game.scene.getPlayerParty().push(mon);
      const phase = new LevelUpPhase(game.scene.getPlayerParty().indexOf(mon), 35, 36);
      phase.start();
      phase.end();
      const call = spy.mock.calls.find(c => c[0] === "EvolutionPhase");
      expect((call?.[5] as unknown[]).length).toBeGreaterThanOrEqual(2);
    }, 60000);

    it("the new lines evolve at their posted levels and Scarow stands alone", () => {
      expect(levels(70109, ER_MANIDAMOTH_SPECIES_ID)).toEqual([31]);
      expect(levels(70121, 70122)).toEqual([36]);
      expect(levels(70131, 70132)).toEqual([32]);
      expect(levels(70138, 70139)).toEqual([44]);
      expect(levels(SpeciesId.DRAGONAIR, 70135)).toEqual([50]);
      expect(levels(SpeciesId.JIGGLYPUFF, 70123)).toEqual([20]);
      const scarow = ER_FAKEMON_PITCH_SPECIES.find(d => d.id === 70110)!;
      expect(scarow.evolvesFrom).toBeUndefined();
      expect(levels(SpeciesId.SPEAROW, 70110)).toEqual([]);
    });

    it("Pumpkaboo of any size becomes Pumpkaboom with a Fire Stone, and Gourgeist's Linking Cord edge is untouched", async () => {
      await game.classicMode.startBattle(SpeciesId.MAGIKARP);
      const edges = (pokemonEvolutions as Record<number, { speciesId: number; item: number | null }[]>)[
        SpeciesId.PUMPKABOO
      ];
      expect(edges.find(e => e.speciesId === 70111)?.item).toBe(EvolutionItem.FIRE_STONE);
      expect(edges.some(e => e.speciesId === SpeciesId.GOURGEIST)).toBe(true);
      const pumpkaboo = getPokemonSpecies(SpeciesId.PUMPKABOO);
      const sizeForm = pumpkaboo.forms.length > 1 ? 2 : 0;
      const mon = game.scene.addPlayerPokemon(pumpkaboo, 30, undefined, sizeForm);
      const spy = vi.spyOn(game.scene.phaseManager, "unshiftNew");
      const modifier = new EvolutionItemModifier(new EvolutionItemModifierType(EvolutionItem.FIRE_STONE), mon.id);
      expect(modifier.apply(mon as never)).toBe(true);
      const call = spy.mock.calls.find(c => c[0] === "EvolutionPhase");
      expect((call?.[2] as { speciesId: number }).speciesId).toBe(70111);
    }, 40000);
  });

  it("S7: Mega Arcanine X learns Swift on top of its own list, base Arcanine does not", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const arcanine = getPokemonSpecies(SpeciesId.ARCANINE);
    const megaX = arcanine.forms.findIndex(f => f.formKey === "mega-x");
    expect(megaX).toBeGreaterThan(0);
    const has = (moves: [number, number][]) => moves.some(([, m]) => m === MoveId.SWIFT);
    expect(has(arcanine.forms[megaX].getLevelMoves())).toBe(true);
    expect(has(arcanine.getLevelMoves())).toBe(false);
    expect(has(arcanine.forms[0]?.getLevelMoves() ?? [])).toBe(false);
  }, 40000);

  describe("MissingNo Redux and Cryptoglyph", () => {
    const formOf = (p: Pokemon) => p.getFormKey();

    it("the row is open, its learnset has no other legendary's signature move and keeps the posted additions", async () => {
      await game.classicMode.startBattle(SpeciesId.MAGIKARP);
      expect(isErLockedSpecies(ER_MISSINGNO_REDUX_SPECIES_ID)).toBe(false);
      const learned = new Set(
        (pokemonSpeciesLevelMoves as Record<number, [number, number][]>)[70129].map(([, m]) => m),
      );
      for (const move of MISSINGNO_STRIPPED_LEGEND_MOVES) {
        expect(move, "move id exists").toBeDefined();
        expect(learned.has(move), MoveId[move]).toBe(false);
      }
      for (const move of [
        MoveId.TRI_ATTACK,
        MoveId.SHADOW_BALL,
        MoveId.IRON_HEAD,
        MoveId.BUG_BUZZ,
        MoveId.WILD_CHARGE,
        MoveId.TRANSFORM,
      ]) {
        expect(learned.has(move), MoveId[move]).toBe(true);
      }
      expect(speciesStarterCosts[70129]).toBeDefined();
      expect(speciesEggTiers[70129]).toBeDefined();
    }, 40000);

    it("a move of a pair's type switches the form, a move outside the pairs keeps it, leaving the field resets it", async () => {
      game.override
        .ability(6170 as AbilityId)
        .moveset([
          MoveId.WATER_GUN,
          MoveId.THUNDER_WAVE,
          MoveId.EMBER,
          MoveId.PSYCHIC,
          MoveId.TACKLE,
          MoveId.CELEBRATE,
        ]);
      await game.classicMode.startBattle(70129 as SpeciesId, SpeciesId.MAGIKARP);
      const mon = game.field.getPlayerPokemon();
      const use = async (move: MoveId) => {
        game.move.select(move);
        await game.toNextTurn();
      };
      expect(formOf(mon)).toBe("");
      await use(MoveId.PSYCHIC);
      expect(formOf(mon)).toBe("");
      await use(MoveId.TACKLE);
      expect(formOf(mon)).toBe("ghost-normal");
      expect(mon.getTypes()).toEqual([T.GHOST, T.NORMAL]);
      await use(MoveId.WATER_GUN);
      expect(formOf(mon)).toBe("bug-water");
      expect(mon.getTypes()).toEqual([T.BUG, T.WATER]);
      await use(MoveId.THUNDER_WAVE);
      expect(formOf(mon)).toBe("electric-fighting");
      expect(mon.getTypes()).toEqual([T.ELECTRIC, T.FIGHTING]);
      await use(MoveId.EMBER);
      expect(formOf(mon)).toBe("electric-fighting");
      game.doSwitchPokemon(1);
      await game.toNextTurn();
      expect(formOf(mon)).toBe("");
    }, 120000);

    it("without Cryptoglyph the form never changes", async () => {
      game.override.ability(AbilityId.BALL_FETCH).moveset([MoveId.WATER_GUN, MoveId.CELEBRATE]);
      await game.classicMode.startBattle(70129 as SpeciesId);
      const mon = game.field.getPlayerPokemon();
      // Candy-locked innates do not count: only the active slot is Ball Fetch here, so Cryptoglyph is off.
      vi.spyOn(mon, "hasAbility").mockReturnValue(false);
      game.move.select(MoveId.WATER_GUN);
      await game.toNextTurn();
      expect(formOf(mon)).toBe("");
    }, 60000);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Stage 4: Hydranea, Mega Meganium Y and the round 2 fixes.
// ---------------------------------------------------------------------------------------------------------------

const ER_ALWAYS_SUNNY = 6197;
const ER_FIELDS_OF_POSIES = 6198;
const ER_PERENNIAL = 6199;
const ER_WAR_GODDESS = 6195;
const ER_SHARE_THE_SPOILS = 6196;
const HYDRANEA = 70143;

describe("Gigatriage answers: Hydranea, Mega Meganium Y and round 2 fixes", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  const damage = (user: Pokemon, target: Pokemon, move: MoveId) =>
    target.getAttackDamage({ source: user, move: allMoves[move], simulated: true, isCritical: false }).damage;
  const attrNames = (id: number) => allAbilities[id].attrs.map(a => a.constructor.name);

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

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("Hydranea", () => {
    it("is the posted Grass/Fire species, open, evolving from Sunflora at 55, with no starter cost of its own", async () => {
      await game.classicMode.startBattle(SpeciesId.MAGIKARP);
      const species = getPokemonSpecies(HYDRANEA as SpeciesId);
      expect(species.name).toBe("Hydranea");
      expect(isErLockedSpecies(HYDRANEA)).toBe(false);
      expect([species.type1, species.type2]).toEqual([T.GRASS, T.FIRE]);
      expect([species.baseStats]).toEqual([[85, 85, 70, 135, 130, 30]]);
      const sunflora = (pokemonEvolutions as Record<number, { speciesId: number; level: number }[]>)[
        SpeciesId.SUNFLORA
      ];
      expect(sunflora.map(e => [e.speciesId, e.level])).toContainEqual([HYDRANEA, 55]);
      expect(speciesStarterCosts[HYDRANEA]).toBeUndefined();
      expect([species.ability1, species.ability2, species.abilityHidden]).toEqual([
        AbilityId.CHLOROPHYLL,
        AbilityId.SOLAR_POWER,
        5293,
      ]);
      for (const id of [ER_ALWAYS_SUNNY, ER_FIELDS_OF_POSIES, ER_PERENNIAL]) {
        expect(allAbilities[id].unimplemented).toBe(false);
      }
    }, 40000);

    it("keeps Sunflora's learnset and adds the Fire moves", async () => {
      await game.classicMode.startBattle(SpeciesId.MAGIKARP);
      const learned = new Set(levelMoves(HYDRANEA).map(([, m]) => m));
      for (const [, move] of levelMoves(SpeciesId.SUNFLORA)) {
        expect(learned.has(move), MoveId[move]).toBe(true);
      }
      for (const move of [MoveId.FLAMETHROWER, MoveId.HEAT_WAVE, MoveId.FIRE_BLAST]) {
        expect(learned.has(move), MoveId[move]).toBe(true);
      }
    }, 40000);

    it("Always Sunny and Fields of Posies are their parts, and the holder summons sun and Grassy Terrain", async () => {
      for (const [id, parts] of [
        [ER_ALWAYS_SUNNY, [AbilityId.DROUGHT, 5006]],
        [ER_FIELDS_OF_POSIES, [AbilityId.GRASSY_SURGE, 5085]],
      ] as const) {
        const names = attrNames(id);
        for (const part of parts) {
          expect(allAbilities[part].attrs.length).toBeGreaterThan(0);
          for (const attr of allAbilities[part].attrs) {
            expect(names, `${id} has ${attr.constructor.name}`).toContain(attr.constructor.name);
          }
        }
      }
      game.override.ability(ER_ALWAYS_SUNNY as AbilityId);
      await game.classicMode.startBattle(SpeciesId.SNORLAX);
      expect(game.scene.arena.weather?.weatherType).toBe(WeatherType.SUNNY);
    }, 40000);

    it("Fields of Posies sets Grassy Terrain on entry", async () => {
      game.override.ability(ER_FIELDS_OF_POSIES as AbilityId);
      await game.classicMode.startBattle(SpeciesId.SNORLAX);
      expect(game.scene.arena.terrainType).toBe(TerrainType.GRASSY);
    }, 40000);

    it("Perennial uses Ingrain on entry and traps the foe and the holder, but not a Ghost foe", async () => {
      game.override.ability(ER_PERENNIAL as AbilityId);
      await game.classicMode.startBattle(SpeciesId.SNORLAX);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      game.move.select(MoveId.CELEBRATE);
      await game.toNextTurn();
      expect(player.getTag(BattlerTagType.INGRAIN)).toBeDefined();
      expect(enemy.isTrapped()).toBe(true);
      expect(player.isTrapped()).toBe(true);
      vi.spyOn(enemy, "isOfType").mockImplementation((type: PokemonType) => type === T.GHOST);
      expect(enemy.isTrapped()).toBe(false);
    }, 40000);
  });

  describe("Mega Meganium Y", () => {
    it("is the posted Grass/Fairy form: +100 BST over base, base HP, its own stone, the existing Mega untouched", async () => {
      await game.classicMode.startBattle(SpeciesId.MAGIKARP);
      const meganium = getPokemonSpecies(SpeciesId.MEGANIUM);
      const y = meganium.forms.find(f => f.formKey === "mega-y")!;
      expect(y).toBeDefined();
      expect([y.type1, y.type2]).toEqual([T.GRASS, T.FAIRY]);
      expect(y.baseStats).toEqual([80, 112, 130, 93, 130, 90]);
      expect(y.baseTotal).toBe(meganium.baseTotal + 100);
      expect(y.baseStats[0]).toBe(meganium.baseStats[0]);
      expect(meganium.forms.some(f => f.formKey === "mega")).toBe(true);
      expect(isErLockedForm(SpeciesId.MEGANIUM, "mega-y")).toBe(false);
      const edge = (pokemonFormChanges[SpeciesId.MEGANIUM] ?? []).filter(fc => fc.formKey === "mega-y");
      expect((edge[0].trigger as unknown as { item: FormChangeItem }).item).toBe(FormChangeItem.MEGANIUMITE_Y);
      expect(FormChangeItem.MEGANIUMITE_Y).toBeGreaterThan(FormChangeItem.MIMIKYUNITE);
      const def = ER_NEWCOMER_FORMS.find(d => d.slug === "meganium_mega_y")!;
      expect([def.actives[0], def.actives[1], def.actives[2]]).toEqual([5909, AbilityId.REGENERATOR, ER_WAR_GODDESS]);
      expect([def.innates[0], def.innates[1], def.innates[2]]).toEqual([ER_SHARE_THE_SPOILS, 5111, AbilityId.TRIAGE]);
    }, 40000);

    it("War Goddess is Friend Guard plus sharing the holder's own stat-raising moves with its ally", async () => {
      expect(attrNames(ER_WAR_GODDESS)).toEqual(
        expect.arrayContaining([
          ...allAbilities[AbilityId.FRIEND_GUARD].attrs.map(a => a.constructor.name),
          "WarGoddessShareAbAttr",
        ]),
      );
      game.override
        .battleStyle("double")
        .startingWave(2)
        .enemySpecies(SpeciesId.BLISSEY)
        .ability(ER_WAR_GODDESS as AbilityId)
        .moveset([MoveId.SWORDS_DANCE, MoveId.TACKLE, MoveId.CELEBRATE]);
      await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SNORLAX);
      const [holder, ally] = game.scene.getPlayerField();
      game.move.select(MoveId.TACKLE, 0, BattlerIndex.ENEMY);
      game.move.select(MoveId.CELEBRATE, 1);
      await game.toNextTurn();
      expect(holder.getStatStage(Stat.ATK)).toBe(0);
      expect(ally.getStatStage(Stat.ATK)).toBe(0);
      game.move.select(MoveId.SWORDS_DANCE, 0);
      game.move.select(MoveId.CELEBRATE, 1);
      await game.toNextTurn();
      expect(holder.getStatStage(Stat.ATK)).toBe(2);
      expect(ally.getStatStage(Stat.ATK)).toBe(2);
    }, 60000);

    it("War Goddess shares the stats a capped Dragon Dance really raised", async () => {
      game.override
        .battleStyle("double")
        .startingWave(2)
        .enemySpecies(SpeciesId.BLISSEY)
        .ability(ER_WAR_GODDESS as AbilityId)
        .moveset([MoveId.DRAGON_DANCE, MoveId.CELEBRATE]);
      await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SNORLAX);
      const [holder, ally] = game.scene.getPlayerField();
      holder.setStatStage(Stat.ATK, 6);
      game.move.select(MoveId.DRAGON_DANCE, 0);
      game.move.select(MoveId.CELEBRATE, 1);
      await game.toNextTurn();
      expect(holder.getStatStage(Stat.SPD)).toBe(1);
      expect(ally.getStatStage(Stat.SPD)).toBe(1);
      expect(ally.getStatStage(Stat.ATK)).toBe(0);
    }, 60000);

    it("War Goddess does not share boosts from abilities, even in the turn the holder used a boosting move", async () => {
      game.override
        .battleStyle("double")
        .startingWave(2)
        .enemySpecies(SpeciesId.BLISSEY)
        .ability(ER_WAR_GODDESS as AbilityId)
        .passiveAbility(AbilityId.SPEED_BOOST)
        .moveset([MoveId.SWORDS_DANCE, MoveId.CELEBRATE]);
      await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SNORLAX);
      const [holder, ally] = game.scene.getPlayerField();
      game.move.select(MoveId.SWORDS_DANCE, 0);
      game.move.select(MoveId.CELEBRATE, 1);
      await game.toNextTurn();
      expect(holder.getStatStage(Stat.ATK)).toBe(2);
      expect(ally.getStatStage(Stat.ATK)).toBe(2);
      // Each got +1 from its own Speed Boost and nothing from the other's.
      expect(holder.getStatStage(Stat.SPD)).toBe(1);
      expect(ally.getStatStage(Stat.SPD)).toBe(1);
    }, 60000);

    it("Share the Spoils makes draining moves physical and heals every ally by the same amount", async () => {
      game.override
        .battleStyle("double")
        .startingWave(2)
        .enemySpecies(SpeciesId.BLISSEY)
        .moveset([MoveId.GIGA_DRAIN, MoveId.CELEBRATE]);
      await game.classicMode.startBattle(SpeciesId.MACHAMP, SpeciesId.SNORLAX);
      const [holder, ally] = game.scene.getPlayerField();
      const foe = game.scene.getEnemyField()[0];
      const special = damage(holder, foe, MoveId.GIGA_DRAIN);
      game.field.mockAbility(holder, ER_SHARE_THE_SPOILS as AbilityId);
      expect(damage(holder, foe, MoveId.GIGA_DRAIN)).toBeGreaterThan(special * 1.5);
      holder.hp = 1;
      ally.hp = 1;
      game.move.select(MoveId.GIGA_DRAIN, 0, BattlerIndex.ENEMY);
      game.move.select(MoveId.CELEBRATE, 1);
      await game.toEndOfTurn();
      expect(holder.hp).toBeGreaterThan(1);
      expect(ally.hp).toBe(holder.hp);
    }, 60000);
  });

  describe("Carpenter lays one layer per move use", () => {
    const spikesLayers = () =>
      (
        game.scene.arena.getTagOnSide(ArenaTagType.SPIKES, ArenaTagSide.ENEMY) as unknown as
          | { layers: number }
          | undefined
      )?.layers;

    it("a Hammer move that Spin Smash spreads to both foes sets one layer, not two", async () => {
      const hammer = hammerMove();
      game.override
        .battleStyle("double")
        .startingWave(2)
        .enemySpecies(SpeciesId.BLISSEY)
        .ability(6147 as AbilityId)
        .passiveAbility(6146 as AbilityId)
        .moveset([hammer.id, MoveId.CELEBRATE]);
      await game.classicMode.startBattle(SpeciesId.TINKATON, SpeciesId.TINKATON);
      const [holder] = game.scene.getPlayerField();
      expect(getMoveTargets(holder, hammer.id).targets).toHaveLength(2);
      game.move.select(hammer.id, 0, BattlerIndex.ENEMY);
      game.move.select(MoveId.CELEBRATE, 1);
      await game.toNextTurn();
      for (const foe of game.scene.getEnemyField()) {
        expect(foe.hp).toBeLessThan(foe.getMaxHp());
      }
      expect(spikesLayers()).toBe(1);
    }, 60000);

    it("a multi-hit Hammer move sets one layer for all its strikes", async () => {
      const multi = Object.values(allMoves).find(
        m => m != null && m.hasFlag(MoveFlags.HAMMER_BASED) && m.hasAttr("MultiHitAttr") && m.power > 0,
      );
      if (!multi) {
        return;
      }
      game.override
        .ability(6146 as AbilityId)
        .moveset([multi.id])
        .enemySpecies(SpeciesId.BLISSEY);
      await game.classicMode.startBattle(SpeciesId.TINKATON);
      game.move.select(multi.id);
      await game.toNextTurn();
      expect(game.field.getEnemyPokemon().hp).toBeLessThan(game.field.getEnemyPokemon().getMaxHp());
      expect(spikesLayers()).toBe(1);
    }, 60000);

    it("using the Hammer move again next turn adds the second layer", async () => {
      const hammer = hammerMove();
      game.override
        .ability(6146 as AbilityId)
        .moveset([hammer.id])
        .enemySpecies(SpeciesId.BLISSEY);
      await game.classicMode.startBattle(SpeciesId.TINKATON);
      game.move.select(hammer.id);
      await game.toNextTurn();
      expect(spikesLayers()).toBe(1);
      game.move.select(hammer.id);
      await game.toNextTurn();
      expect(spikesLayers()).toBe(2);
    }, 60000);
  });

  describe("declining an evolution gives the item back", () => {
    /** Builds the EvolutionPhase a stone creates and runs it with the evolution prompt answered "Cancel". */
    const declineStone = async (cost: number, mode: "cancel" | "invalid" | "evolve" = "cancel") => {
      const pikachu = game.field.getPlayerPokemon();
      const type = new EvolutionItemModifierType(EvolutionItem.THUNDER_STONE);
      const option = new ModifierTypeOption(type, 0);
      const modifier = new EvolutionItemModifier(type, pikachu.id);
      modifier.giveBack = { option, cost };
      const spy = vi.spyOn(game.scene.phaseManager, "unshiftNew");
      expect(modifier.apply(pikachu as never)).toBe(true);
      const args = spy.mock.calls.find(c => c[0] === "EvolutionPhase")!.slice(1);
      const phase = game.scene.phaseManager.create("EvolutionPhase", ...(args as [never, never, never]));
      const internals = phase as unknown as Record<string, unknown>;
      vi.spyOn(internals as { setMode: () => Promise<void> }, "setMode").mockResolvedValue(undefined);
      vi.spyOn(internals as { promptEvolutionChoice: () => Promise<null> }, "promptEvolutionChoice").mockResolvedValue(
        null,
      );
      if (mode === "invalid") {
        vi.spyOn(phase, "validate").mockReturnValue(false);
      }
      if (mode === "evolve") {
        vi.spyOn(
          internals as { promptEvolutionChoice: () => Promise<unknown> },
          "promptEvolutionChoice",
        ).mockResolvedValue((internals.evolutionChoices as unknown[])[0]);
        vi.spyOn(internals as { doEvolution: () => void }, "doEvolution").mockImplementation(() => undefined);
        vi.spyOn(internals as { setupEvolutionAssets: () => void }, "setupEvolutionAssets").mockImplementation(
          () => undefined,
        );
        vi.spyOn(internals as { setupPokemonSprites: () => void }, "setupPokemonSprites").mockImplementation(
          () => undefined,
        );
      }
      vi.spyOn(phase, "end").mockImplementation(() => undefined);
      spy.mockClear();
      await phase.start();
      return { option, queued: spy.mock.calls.map(c => c[0]), calls: spy.mock.calls };
    };

    it("a stone picked as a reward is offered again as a one-item reward screen", async () => {
      await game.classicMode.startBattle(SpeciesId.PIKACHU);
      const { option, queued, calls } = await declineStone(-1);
      expect(queued).toEqual(["EndEvolutionPhase", "SelectModifierPhase"]);
      const settings = calls[1][3] as { guaranteedModifierTypeOptions: unknown[]; fillRemaining: boolean };
      expect(settings.guaranteedModifierTypeOptions).toEqual([option]);
      expect(settings.fillRemaining).toBe(false);
      expect((settings as { exactCount?: boolean }).exactCount).toBe(true);
    }, 40000);

    it("the give-back screen has exactly one slot even with a Golden Ball (no free rerolls)", async () => {
      game.override.startingModifier([{ name: "GOLDEN_POKEBALL" }]);
      await game.classicMode.startBattle(SpeciesId.PIKACHU);
      const option = new ModifierTypeOption(new EvolutionItemModifierType(EvolutionItem.THUNDER_STONE), 0);
      const count = (settings: object) =>
        (
          game.scene.phaseManager.create("SelectModifierPhase", 0, undefined, settings as never) as unknown as {
            getModifierCount: () => number;
          }
        ).getModifierCount();
      const base = { guaranteedModifierTypeOptions: [option], fillRemaining: false, rerollMultiplier: -1 };
      expect(count(base)).toBe(2); // the Golden Ball slot still applies to ordinary bundled rewards
      expect(count({ ...base, exactCount: true })).toBe(1);
    }, 40000);

    it("a stone bought in the market is refunded", async () => {
      await game.classicMode.startBattle(SpeciesId.PIKACHU);
      game.scene.money = 1000;
      const { queued } = await declineStone(450);
      expect(queued).toEqual(["EndEvolutionPhase"]);
      expect(game.scene.money).toBe(1450);
    }, 40000);

    it("a stone is given back when the evolution fails validation, once, and as a continuation screen", async () => {
      await game.classicMode.startBattle(SpeciesId.PIKACHU);
      const { queued, calls } = await declineStone(-1, "invalid");
      expect(queued).toEqual(["EndEvolutionPhase", "SelectModifierPhase"]);
      expect(calls[1][4]).toBe(true);
    }, 40000);

    it("a refund is paid once and not at all with the roll fee waived", async () => {
      await game.classicMode.startBattle(SpeciesId.PIKACHU);
      game.scene.money = 1000;
      await declineStone(450, "invalid");
      expect(game.scene.money).toBe(1450);
      Overrides.WAIVE_ROLL_FEE_OVERRIDE = true;
      try {
        await declineStone(450, "invalid");
      } finally {
        Overrides.WAIVE_ROLL_FEE_OVERRIDE = false;
      }
      expect(game.scene.money).toBe(1450);
    }, 40000);

    it("an evolution that goes ahead gives nothing back", async () => {
      await game.classicMode.startBattle(SpeciesId.PIKACHU);
      game.scene.money = 1000;
      const { queued } = await declineStone(450, "evolve");
      expect(game.scene.money).toBe(1000);
      expect(queued).not.toContain("SelectModifierPhase");
    }, 40000);

    it("the reward screen hands the evolution phase what to give back", async () => {
      await game.classicMode.startBattle(SpeciesId.PIKACHU);
      const pikachu = game.field.getPlayerPokemon();
      const type = new EvolutionItemModifierType(EvolutionItem.THUNDER_STONE);
      const modifier = new EvolutionItemModifier(type, pikachu.id);
      const spy = vi.spyOn(game.scene.phaseManager, "unshiftNew");
      const select = game.scene.phaseManager.create("SelectModifierPhase");
      vi.spyOn(select, "end").mockImplementation(() => undefined);
      (select as unknown as { applyModifier: (m: unknown, cost: number) => boolean }).applyModifier(modifier, -1);
      expect(modifier.giveBack?.cost).toBe(-1);
      expect(modifier.giveBack?.option.type).toBe(type);
      const evolution = spy.mock.calls.find(c => c[0] === "EvolutionPhase")!;
      expect(evolution.at(-1)).toBe(modifier.giveBack);
    }, 40000);
  });

  describe("Swampborn with a Utility Umbrella", () => {
    it("the holder gets no weather multiplier at all, like real rain with an umbrella", async () => {
      game.override.weather(WeatherType.SUNNY);
      await game.classicMode.startBattle(SpeciesId.FERALIGATR);
      const player = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      game.scene.addModifier(
        new ErTacticalItemModifier(erTacticalItemType("utilityUmbrella"), player.id, "utilityUmbrella", false, 0, 1),
        true,
        false,
        false,
        true,
      );
      const umbrellaOnly = [MoveId.SURF, MoveId.FLAMETHROWER].map(m => damage(player, enemy, m));
      game.field.mockAbility(player, 6151 as AbilityId);
      const withSwampborn = [MoveId.SURF, MoveId.FLAMETHROWER].map(m => damage(player, enemy, m));
      expect(withSwampborn).toEqual(umbrellaOnly);
    }, 40000);
  });

  describe("Savage Snap and Frenzied-Jaws are open", () => {
    it("Savage Snap has three different actives, real biting additions, and a root cost and egg tier", async () => {
      await game.classicMode.startBattle(SpeciesId.MAGIKARP);
      expect(isErLockedSpecies(ER_SAVAGE_SNAP_SPECIES_ID)).toBe(false);
      const species = getPokemonSpecies(ER_SAVAGE_SNAP_SPECIES_ID as SpeciesId);
      const actives = [species.ability1, species.ability2, species.abilityHidden];
      expect(new Set(actives).size).toBe(3);
      expect(actives).toContain(AbilityId.PROTOSYNTHESIS);
      const def = ER_FAKEMON_PITCH_SPECIES.find(d => d.id === ER_SAVAGE_SNAP_SPECIES_ID)!;
      expect(def.learnsetAdditions!.length).toBeGreaterThanOrEqual(3);
      expect(def.learnsetAdditions!.length).toBeLessThanOrEqual(5);
      const learned = levelMoves(ER_SAVAGE_SNAP_SPECIES_ID);
      for (const [level, move] of def.learnsetAdditions!) {
        expect(allMoves[move].hasFlag(MoveFlags.BITING_MOVE), MoveId[move]).toBe(true);
        expect(learned, MoveId[move]).toContainEqual([level, move]);
      }
      expect(speciesStarterCosts[ER_SAVAGE_SNAP_SPECIES_ID]).toBe(6);
      expect(speciesEggTiers[ER_SAVAGE_SNAP_SPECIES_ID]).toBeDefined();
      expect((speciesEggMoves as Record<number, number[]>)[ER_SAVAGE_SNAP_SPECIES_ID]).toBeDefined();
    }, 40000);

    it("Frenzied-Jaws is open with the newest learnset additions", async () => {
      await game.classicMode.startBattle(SpeciesId.MAGIKARP);
      expect(isErLockedSpecies(ER_FRENZIED_JAWS_SPECIES_ID)).toBe(false);
      const learned = levelMoves(ER_FRENZIED_JAWS_SPECIES_ID);
      for (const pair of [
        [10, MoveId.BITE],
        [22, MoveId.THUNDER_FANG],
        [34, MoveId.WATERFALL],
        [42, MoveId.CRUNCH],
        [50, MoveId.DRAGON_RUSH],
      ]) {
        expect(learned).toContainEqual(pair);
      }
      expect(speciesStarterCosts[ER_FRENZIED_JAWS_SPECIES_ID]).toBe(6);
      expect(speciesEggTiers[ER_FRENZIED_JAWS_SPECIES_ID]).toBeDefined();
    }, 40000);
  });
});
