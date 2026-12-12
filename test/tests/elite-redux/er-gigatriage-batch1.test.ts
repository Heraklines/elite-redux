/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { EvolutionItem, pokemonEvolutions } from "#balance/pokemon-evolutions";
import { speciesEggTiers } from "#balance/species-egg-tiers";
import { speciesStarterCosts } from "#balance/starters";
import { allAbilities, allMoves } from "#data/data-lists";
import { MANUAL_COMPOSITE_PARTS } from "#data/elite-redux/abilities/composite-newcomers";
import { OffensiveTypeChartOverrideAbAttr } from "#data/elite-redux/archetypes/offensive-type-chart-override";
import { PostFaintSpreadDetonateAbAttr } from "#data/elite-redux/archetypes/post-faint-spread-detonate";
import { ER_FAKEMON_PITCH_SPECIES } from "#data/elite-redux/er-fakemon-pitch-species";
import { isErLockedForm, isErLockedSpecies, lockErForm, unlockErForm } from "#data/elite-redux/er-locked-species";
import { isGatedNewPokemonAbilityId, isGatedNewPokemonFormSlug } from "#data/elite-redux/er-new-pokemon-gate";
import { ER_NEWCOMER_FORMS } from "#data/elite-redux/er-newcomer-forms";
import { pokemonFormChanges } from "#data/pokemon-forms";
import { AbilityId } from "#enums/ability-id";
import { FormChangeItem } from "#enums/form-change-item";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const T = PokemonType;

interface Row {
  id: number;
  name: string;
  types: PokemonType[];
  stats: number[];
  actives: number[];
  innates: number[];
  locked: boolean;
}

// Every batch 1 row is open.
const ROWS: Row[] = [
  {
    id: 70111,
    name: "Pumpkaboom",
    types: [T.FIRE, T.GRASS],
    stats: [58, 98, 68, 50, 56, 70],
    actives: [6156, AbilityId.FLASH_FIRE, AbilityId.CHLOROPHYLL],
    innates: [AbilityId.BLAZE, 6155, 5017],
    locked: false,
  },
  {
    id: 70112,
    name: "Gourgrenade",
    types: [T.FIRE, T.GRASS],
    stats: [71, 122, 81, 63, 69, 88],
    actives: [6156, AbilityId.FLASH_FIRE, AbilityId.CHLOROPHYLL],
    innates: [AbilityId.BLAZE, 6155, 5017],
    locked: false,
  },
  {
    id: 70113,
    name: "Dreepy Redux",
    types: [T.FIRE],
    stats: [31, 81, 20, 53, 44, 71],
    actives: [5093, 5020, 66],
    innates: [18, 5017, 94],
    locked: false,
  },
  {
    id: 70114,
    name: "Drakloak Redux",
    types: [T.FIRE, T.GHOST],
    stats: [61, 101, 60, 63, 64, 91],
    actives: [5093, 5511, 70],
    innates: [18, 5017, 94],
    locked: false,
  },
  {
    id: 70115,
    name: "Dragapult Redux",
    types: [T.FIRE, T.GHOST],
    stats: [81, 142, 75, 109, 72, 121],
    actives: [5510, 5511, 70],
    innates: [18, 5095, 94],
    locked: false,
  },
  {
    id: 70116,
    name: "Thunderpuff",
    types: [T.NORMAL, T.ELECTRIC],
    stats: [140, 60, 80, 100, 90, 45],
    actives: [169, 172, 5376],
    innates: [6142, 69, 5253],
    locked: false,
  },
  {
    id: 70117,
    name: "Brutal Talon",
    types: [T.FIGHTING, T.DRAGON],
    stats: [71, 123, 71, 123, 101, 101],
    actives: [6153, 6154, 6091],
    innates: [281, 6136, 6137],
    locked: false,
  },
  {
    id: 70118,
    name: "Befuddled Beast",
    types: [T.WATER, T.FIRE, T.ELECTRIC],
    stats: [99, 75, 105, 115, 105, 101],
    actives: [293, 5306, 6141],
    innates: [281, 6150, 6139],
    locked: false,
  },
  {
    id: 70119,
    name: "Savage Snap",
    types: [T.WATER, T.DARK],
    stats: [120, 140, 85, 80, 85, 80],
    actives: [281, 24, 153],
    innates: [6138, 5399, 6151],
    locked: false,
  },
];

const NEW_ABILITIES: [number, string][] = [
  [6132, "Icing"],
  [6133, "Rocky Road"],
  [6134, "Ooey Gooey"],
  [6135, "Rock On"],
  [6136, "Falcon Kick"],
  [6137, "Jet Engine"],
  [6138, "Snapping Jaws"],
  [6139, "King of Beasts"],
  [6140, "Peek-a-Boo"],
  [6141, "Maelstrom"],
  [6142, "Thunderstruck"],
  [6143, "Astral Plane"],
  [6144, "Flicker"],
  [6145, "Turret"],
  [6146, "Carpenter"],
  [6147, "Spin Smash"],
  [6148, "Nimble Nymph"],
  [6149, "Artificer"],
  [6150, "Cataclysm"],
  [6151, "Swampborn"],
  [6152, "Snuggle Forever"],
  [6153, "Leg Sweep"],
  [6154, "Formless Kick"],
  [6155, "Dynamight"],
  [6156, "Cluster Bomb"],
];

const COMPOSITES: [number, number[]][] = [
  [6132, [AbilityId.SLUSH_RUSH, AbilityId.SNOW_WARNING]],
  [6133, [AbilityId.ROCKY_PAYLOAD, 5642]],
  [6134, [AbilityId.GOOEY, AbilityId.ARENA_TRAP]],
  [6136, [AbilityId.TURBOBLAZE, 5139]],
  [6137, [AbilityId.SPEED_BOOST, AbilityId.LEVITATE]],
  [6138, [AbilityId.INTIMIDATE, AbilityId.STRONG_JAW]],
  [6139, [AbilityId.BEAST_BOOST, 5101]],
  [6140, [5327, 5421]],
  [6141, [5166, 5281, 5089]],
];

describe("Gigatriage batch 1 species rows", () => {
  it.each(ROWS)("$name has the posted kit and lock state", row => {
    const def = ER_FAKEMON_PITCH_SPECIES.find(d => d.id === row.id)!;
    expect(def.name).toBe(row.name);
    expect([...def.types]).toEqual(row.types);
    expect([...def.stats]).toEqual(row.stats);
    expect([...def.actives]).toEqual(row.actives);
    expect([...def.innates]).toEqual(row.innates);
    for (const id of [...def.actives, ...def.innates]) {
      expect(allAbilities[id], `${row.name} ability ${id}`).toBeDefined();
    }
    expect(getPokemonSpecies(row.id as SpeciesId).name).toBe(row.name);
    expect(isErLockedSpecies(row.id)).toBe(row.locked);
    if (row.locked) {
      expect(def.starterCost).toBeUndefined();
      expect(def.eggTier).toBeUndefined();
      expect(Object.hasOwn(speciesStarterCosts, row.id)).toBe(false);
      expect(Object.hasOwn(speciesEggTiers, row.id)).toBe(false);
    }
  });

  it("unlocked rows get their evolution edge, Pumpkaboom by Fire Stone", () => {
    const edges = (from: number) =>
      (pokemonEvolutions as Record<number, { speciesId: number; level: number; item: number }[]>)[from] ?? [];
    expect(edges(70111).find(e => e.speciesId === 70112)?.level).toBe(20);
    expect(edges(70113).find(e => e.speciesId === 70114)?.level).toBe(23);
    expect(edges(70114).find(e => e.speciesId === 70115)?.level).toBe(50);
    expect(edges(SpeciesId.JIGGLYPUFF).find(e => e.speciesId === 70116)?.level).toBe(20);
    expect(edges(SpeciesId.PUMPKABOO).find(e => e.speciesId === 70111)?.item).toBe(EvolutionItem.FIRE_STONE);
  });

  it("Thunderpuff learns Boomburst on top of the Wigglytuff learnset", () => {
    const def = ER_FAKEMON_PITCH_SPECIES.find(d => d.id === 70116)!;
    expect(def.learnsetAdditions).toEqual([[1, MoveId.BOOMBURST]]);
    expect(def.learnsetSource).toBe(SpeciesId.WIGGLYTUFF);
  });
});

describe("Gigatriage batch 1 forms", () => {
  const form = (species: SpeciesId, key: string) => getPokemonSpecies(species).forms.find(f => f.formKey === key)!;

  it.each([
    [SpeciesId.MAGMORTAR, "mega-y", 640, [T.FIRE, T.DARK], false],
    [SpeciesId.TINKATON, "mega-y", 616, [T.FAIRY, T.STEEL], false],
    [SpeciesId.MIMIKYU, "mega", 576, [T.GHOST, T.FAIRY], false],
    [SpeciesId.PORYGON_Z, "mega", 635, [T.NORMAL, T.ELECTRIC], false],
    [SpeciesId.ORICORIO, "punk", 496, [T.DARK, T.FLYING], false],
    [SpeciesId.VANILLUXE, "mega-x", 651, [T.ICE, T.ROCK], false],
    [SpeciesId.ORICORIO, "copycat", 496, [T.NORMAL, T.FLYING], false],
  ] as const)("%i %s has the posted stats, typing and lock state", (species, key, bst, types, locked) => {
    const f = form(species, key);
    expect(f, `${key} on ${species}`).toBeDefined();
    expect(f.baseTotal).toBe(bst);
    expect([f.type1, f.type2]).toEqual(types);
    expect(isErLockedForm(species, key)).toBe(locked);
    expect(f.isStarterSelectable).toBe(key === "copycat" || key === "punk");
  });

  it("the stones of the unlocked forms are registered", () => {
    const edge = (species: SpeciesId, key: string) =>
      (pokemonFormChanges[species] ?? []).filter(fc => fc.formKey === key);
    const stoneOf = (species: SpeciesId) =>
      (edge(species, "mega")[0].trigger as unknown as { item: FormChangeItem }).item;
    expect(stoneOf(SpeciesId.MIMIKYU)).toBe(FormChangeItem.MIMIKYUNITE);
    expect(stoneOf(SpeciesId.PORYGON_Z)).toBe(FormChangeItem.PORYGONZITE);
    const vanilluxe = edge(SpeciesId.VANILLUXE, "mega-x");
    expect(vanilluxe.length).toBeGreaterThan(0);
    expect((vanilluxe[0].trigger as unknown as { item: FormChangeItem }).item).toBe(FormChangeItem.VANILLUXITE_X);
  });

  it("Vanilluxe Mega X carries the posted six abilities and the two given moves", () => {
    const def = ER_NEWCOMER_FORMS.find(d => d.slug === "vanilluxe_mega_x")!;
    expect([...def.actives]).toEqual([6135, 6132, 5490]);
    expect([...def.innates]).toEqual([6133, 5085, 6134]);
    expect(def.learnMoves).toEqual([MoveId.ROCK_WRECKER, MoveId.GRAV_APPLE]);
    for (const id of [...def.actives, ...def.innates]) {
      expect(allAbilities[id], `ability ${id}`).toBeDefined();
    }
  });

  it("Oricorio Copycat Style carries the posted kit", () => {
    const def = ER_NEWCOMER_FORMS.find(d => d.slug === "oricorio_copycat_style")!;
    expect([...def.actives]).toEqual([AbilityId.DANCER, AbilityId.PRANKSTER, 5246]);
    expect([...def.innates]).toEqual([AbilityId.SERENE_GRACE, 5025, 5097]);
  });

  it("every new form slug is behind the staging gate", () => {
    for (const slug of [
      "magmortar_mega_y",
      "vanilluxe_mega_x",
      "tinkaton_mega_y",
      "oricorio_copycat_style",
      "oricorio_punk_style",
      "mimikyu_mega",
      "porygon_z_mega",
    ]) {
      expect(isGatedNewPokemonFormSlug(slug), slug).toBe(true);
    }
  });
});

describe("Gigatriage batch 1 abilities", () => {
  it.each(NEW_ABILITIES)("%i is registered as %s and gated", (id, name) => {
    expect(allAbilities[id]?.name.replace(" (N)", "")).toBe(name);
    expect(isGatedNewPokemonAbilityId(id)).toBe(true);
  });

  it("the batch 1 ids end at 6156 and are all gated", () => {
    expect(isGatedNewPokemonAbilityId(6156)).toBe(true);
  });

  it.each(COMPOSITES)("composite %i carries every constituent attr", (id, parts) => {
    expect(MANUAL_COMPOSITE_PARTS[id].constituents).toEqual(parts);
    const names = allAbilities[id].attrs.map(a => a.constructor.name);
    expect(names.length).toBeGreaterThan(0);
    for (const part of parts) {
      expect(allAbilities[part].attrs.length, `constituent ${part}`).toBeGreaterThan(0);
      for (const attr of allAbilities[part].attrs) {
        expect(names).toContain(attr.constructor.name);
      }
    }
  });

  it("every batch 1 ability is built", () => {
    for (const id of [
      6150, 6153, 6154, 6155, 6156, 6146, 6147, 6148, 6149, 6132, 6133, 6134, 6135, 6136, 6137, 6138, 6139, 6140, 6141,
      6142, 6143, 6144, 6145, 6151, 6152,
    ]) {
      expect(allAbilities[id].unimplemented, `real ${id}`).toBe(false);
    }
  });

  it("Rock On is a 100 power Rock-type detonation that works after fainting", () => {
    const attr = allAbilities[6135].attrs.find(a => a instanceof PostFaintSpreadDetonateAbAttr) as
      | PostFaintSpreadDetonateAbAttr
      | undefined;
    expect(attr).toBeDefined();
    expect(attr!.getPower()).toBe(100);
    expect(attr!.getType()).toBe(T.ROCK);
    expect(allAbilities[6135].bypassFaint).toBe(true);
  });

  it("Astral Plane and Flicker carry the posted type-chart rules", () => {
    const rules = (id: number) =>
      allAbilities[id].attrs.flatMap(a => (a instanceof OffensiveTypeChartOverrideAbAttr ? [...a.getRules()] : []));
    expect(rules(6143)).toEqual([{ attackType: T.GHOST, defenderType: T.NORMAL, newMultiplier: 2 }]);
    expect(rules(6144)).toEqual([
      { attackType: T.FIRE, defenderType: T.ROCK, newMultiplier: 2 },
      { attackType: T.DARK, defenderType: T.FAIRY, newMultiplier: 2 },
    ]);
  });
});

describe("Gigatriage batch 1 ability behaviour", () => {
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
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .moveset([MoveId.SPLASH])
      .startingLevel(100)
      .enemyLevel(100);
  });

  it("Astral Plane makes Ghost super effective against a Normal target", async () => {
    game.override.ability(6143 as AbilityId).enemySpecies(SpeciesId.RATTATA);
    await game.classicMode.startBattle(SpeciesId.GASTLY);
    const player = game.field.getPlayerPokemon();
    expect(game.field.getEnemyPokemon().getAttackTypeEffectiveness(T.GHOST, { source: player })).toBe(2);
  });

  it("Flicker makes Dark super effective against Fairy and Fire against Rock", async () => {
    game.override.ability(6144 as AbilityId).enemySpecies(SpeciesId.CLEFAIRY);
    await game.classicMode.startBattle(SpeciesId.UMBREON);
    const player = game.field.getPlayerPokemon();
    expect(game.field.getEnemyPokemon().getAttackTypeEffectiveness(T.DARK, { source: player })).toBe(2);
  });

  it("Flicker keeps the Molten Down half: Fire hits a Rock target for 2x", async () => {
    game.override.ability(6144 as AbilityId).enemySpecies(SpeciesId.ROGGENROLA);
    await game.classicMode.startBattle(SpeciesId.CHARMANDER);
    const player = game.field.getPlayerPokemon();
    expect(game.field.getEnemyPokemon().getAttackTypeEffectiveness(T.FIRE, { source: player })).toBe(2);
  });

  it("the random obtainable-form roll never picks a locked form (Typhlosion Mega Y) but can pick Punk and Copycat", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const oricorio = getPokemonSpecies(SpeciesId.ORICORIO);
    const punk = oricorio.forms.findIndex(f => f.formKey === "punk");
    const copycat = oricorio.forms.findIndex(f => f.formKey === "copycat");
    expect(punk).toBeGreaterThanOrEqual(0);
    const rolled = new Set<number>();
    for (let i = 0; i < 400; i++) {
      rolled.add(globalScene.getRandomObtainableFormIndex(oricorio));
    }
    expect(rolled.has(punk)).toBe(true);
    expect(rolled.has(copycat)).toBe(true);
    const typhlosion = getPokemonSpecies(SpeciesId.TYPHLOSION);
    const megaY = typhlosion.forms.findIndex(f => f.formKey === "mega-y");
    expect(megaY).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < 400; i++) {
      expect(globalScene.getRandomObtainableFormIndex(typhlosion)).not.toBe(megaY);
    }
    // The Mega name filter alone already keeps Mega Y out, so also lock a plain form: it was rolled before, not after.
    const sensu = oricorio.forms.findIndex(f => f.formKey === "sensu");
    expect(sensu).toBeGreaterThanOrEqual(0);
    const before = new Set<number>();
    for (let i = 0; i < 400; i++) {
      before.add(globalScene.getRandomObtainableFormIndex(oricorio));
    }
    expect(before.has(sensu)).toBe(true);
    lockErForm(SpeciesId.ORICORIO, "sensu");
    try {
      for (let i = 0; i < 400; i++) {
        expect(globalScene.getRandomObtainableFormIndex(oricorio)).not.toBe(sensu);
      }
    } finally {
      unlockErForm(SpeciesId.ORICORIO, "sensu");
    }
  });

  it("Thunderstruck turns Normal sound moves Electric and boosts every sound move 1.2x, other moves not", async () => {
    game.override.ability(6142 as AbilityId).enemySpecies(SpeciesId.SNORLAX);
    await game.classicMode.startBattle(SpeciesId.EXPLOUD);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const ratio = (id: MoveId) =>
      allMoves[id].calculateBattlePower(player, enemy, true)
      / allMoves[id].calculateBattlePower(player, enemy, true, true);
    expect(allMoves[MoveId.HYPER_VOICE].type).toBe(T.NORMAL);
    expect(player.getMoveType(allMoves[MoveId.HYPER_VOICE])).toBe(T.ELECTRIC);
    expect(ratio(MoveId.HYPER_VOICE)).toBeCloseTo(1.2, 5);
    // A sound move that is not Normal keeps its type but is still boosted.
    expect(player.getMoveType(allMoves[MoveId.BUG_BUZZ])).toBe(T.BUG);
    expect(ratio(MoveId.BUG_BUZZ)).toBeCloseTo(1.2, 5);
    expect(player.getMoveType(allMoves[MoveId.TACKLE])).toBe(T.NORMAL);
    expect(ratio(MoveId.TACKLE)).toBe(1);
  });

  it("Rock On detonates when the holder faints and damages the adjacent foe", async () => {
    game.override
      .enemyAbility(6135 as AbilityId)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyStatusEffect(StatusEffect.POISON);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    enemy.hp = 1;
    const before = player.hp;
    game.move.select(MoveId.SPLASH);
    await game.toEndOfTurn();
    expect(enemy.isFainted()).toBe(true);
    expect(player.hp).toBeLessThan(before);
  }, 40000);
});
