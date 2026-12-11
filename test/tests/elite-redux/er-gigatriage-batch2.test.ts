/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { speciesEggMoves } from "#balance/moves/egg-moves";
import { pokemonEvolutions, pokemonPrevolutions, pokemonStarters } from "#balance/pokemon-evolutions";
import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import { speciesEggTiers } from "#balance/species-egg-tiers";
import { speciesStarterCosts } from "#balance/starters";
import { allAbilities, allMoves } from "#data/data-lists";
import { MANUAL_COMPOSITE_PARTS } from "#data/elite-redux/abilities/composite-newcomers";
import { ER_UNIMPLEMENTED_STUB_ABILITY_IDS } from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { ReimburstAbAttr } from "#data/elite-redux/abilities/gigatriage-batch0-mechanics";
import { AimAssistAbAttr } from "#data/elite-redux/abilities/gigatriage-batch2-mechanics";
import { ChanceBattlerTagOnAttackAbAttr } from "#data/elite-redux/archetypes/chance-status-on-hit";
import { HitMultiplierAbAttr, HitMultiplierPowerAbAttr } from "#data/elite-redux/archetypes/hit-multiplier";
import { OffensiveTypeChartOverrideAbAttr } from "#data/elite-redux/archetypes/offensive-type-chart-override";
import { ER_FAKEMON_PITCH_SPECIES } from "#data/elite-redux/er-fakemon-pitch-species";
import { isErLockedForm, isErLockedSpecies } from "#data/elite-redux/er-locked-species";
import { isGatedNewPokemonAbilityId, isGatedNewPokemonFormSlug } from "#data/elite-redux/er-new-pokemon-gate";
import { ER_NEWCOMER_FORMS } from "#data/elite-redux/er-newcomer-forms";
import { pokemonFormChanges } from "#data/pokemon-forms";
import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { BattlerTagType } from "#enums/battler-tag-type";
import { FormChangeItem } from "#enums/form-change-item";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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

const ROWS: Row[] = [
  {
    id: 70120,
    name: "Frenzied-Jaws",
    types: [T.WATER, T.ELECTRIC, T.DRAGON],
    stats: [125, 113, 110, 92, 102, 38],
    actives: [6157, 35, 6158],
    innates: [6159, 6160, 5174],
    locked: false,
  },
  {
    id: 70121,
    name: "Creteror",
    types: [T.DARK, T.GROUND],
    stats: [70, 72, 42, 42, 48, 86],
    actives: [AbilityId.SNIPER, 5101, 5046],
    innates: [5096, 5473, 5651],
    locked: false,
  },
  {
    id: 70122,
    name: "Protocerops",
    types: [T.DARK, T.GROUND],
    stats: [110, 112, 65, 65, 75, 140],
    actives: [97, 5101, 5046],
    innates: [5096, 5473, 5651],
    locked: false,
  },
  {
    id: 70123,
    name: "Geistuff",
    types: [T.NORMAL, T.GHOST],
    stats: [140, 65, 80, 95, 90, 45],
    actives: [169, 5518, 5666],
    innates: [6162, 5725, 98],
    locked: false,
  },
  {
    id: 70124,
    name: "Cosmoink",
    types: [T.PSYCHIC],
    stats: [70, 45, 85, 105, 90, 100],
    actives: [5090, 249, 227],
    innates: [47, 5418, 111],
    locked: false,
  },
  {
    id: 70125,
    name: "Gorochu",
    types: [T.ELECTRIC, T.DARK],
    stats: [60, 105, 70, 95, 50, 110],
    actives: [186, 5166, 224],
    innates: [6168, 5501, 5087],
    locked: false,
  },
  {
    id: 70126,
    name: "Gimmibread (Roaming)",
    types: [T.FAIRY, T.GHOST],
    stats: [65, 30, 30, 65, 30, 100],
    actives: [53, 219, 105],
    innates: [6169, 50, 273],
    locked: false,
  },
  {
    id: 70127,
    name: "Gimmibread (Chest)",
    types: [T.FAIRY, T.GHOST],
    stats: [65, 30, 85, 60, 70, 10],
    actives: [132, 219, 105],
    innates: [6169, 301, 273],
    locked: false,
  },
  {
    id: 70128,
    name: "Gholdendough",
    types: [T.FAIRY, T.GHOST],
    stats: [88, 62, 110, 120, 93, 77],
    actives: [132, 219, 187],
    innates: [6169, 301, 273],
    locked: false,
  },
  {
    id: 70129,
    name: "MissingNo Redux",
    types: [T.PSYCHIC],
    stats: [99, 136, 60, 55, 151, 99],
    actives: [5024, 5151, 233],
    innates: [6170, 6171, 0],
    locked: false,
  },
  {
    id: 70130,
    name: "Burrowing Bastion",
    types: [T.ROCK, T.STEEL],
    stats: [151, 151, 111, 59, 69, 29],
    actives: [5195, 5684, 6172],
    innates: [281, 116, 6173],
    locked: false,
  },
  {
    id: 70131,
    name: "Wolfman",
    types: [T.ICE],
    stats: [62, 96, 76, 28, 62, 82],
    actives: [5352, 5171, 5719],
    innates: [5348, AbilityId.INTIMIDATE, AbilityId.SNIPER],
    locked: false,
  },
  {
    id: 70132,
    name: "Warwolf",
    types: [T.ICE],
    stats: [80, 120, 100, 32, 83, 105],
    actives: [5352, 5171, 5719],
    innates: [6174, 6175, 6176],
    locked: false,
  },
];

/** Kit abilities that already exist in game, with the name the board gave them (guards against a wrong kit id). */
const EXISTING_NAMES: [number, string][] = [
  [35, "Illuminate"],
  [5174, "Jaws of Carnage"],
  [97, "Sniper"],
  [5101, "Predator"],
  [5046, "Tectonize"],
  [5096, "Hyper Aggressive"],
  [5473, "Relentless"],
  [5651, "Sharp Talons"],
  [5518, "Madness Enhancement"],
  [5666, "Foggy Eye"],
  [5725, "Duality"],
  [5090, "Sage Power"],
  [5418, "Hover"],
  [5166, "Volt Rush"],
  [5501, "Deviate"],
  [5087, "Overcharge"],
  [5024, "Ancient Idol"],
  [5151, "Self Repair"],
  [5195, "Hunter's Horn"],
  [5684, "Mega Drill"],
  [5352, "On the Prowl"],
  [5171, "Ambush"],
  [5719, "Abominable Monster"],
  [5405, "From the Shadows"],
  [5191, "Ninja's Blade"],
  [5089, "Flaming Soul"],
  [5339, "Pyroclastic Flow"],
  [5119, "Volcano Rage"],
  [5058, "Air Blower"],
  [5095, "Molten Down"],
  [6106, "Amaterasu"],
  [5017, "Immolate"],
  [5169, "Dual Wield"],
  [5348, "Ice Cold Hunter"],
  [5334, "Menacing Situation"],
  [5590, "Thick Blubber"],
];

const NEW_ABILITIES: [number, string][] = [
  [6157, "False Cuteness"],
  [6158, "Hunter of the Sea and Sky"],
  [6159, "Photosynthesis"],
  [6160, "Dragon's Jaws"],
  [6161, "Forbidden Arts"],
  [6162, "Uncanny"],
  [6163, "Boiling Point"],
  [6164, "Air Pollutant"],
  [6165, "Aim-Assist"],
  [6166, "Carry the Torch"],
  [6167, "Pyrocumulus"],
  [6168, "Hornswoggle"],
  [6169, "Good as Dough"],
  [6170, "Cryptoglyph"],
  [6171, "Detach"],
  [6172, "Trepanning"],
  [6173, "Hefty"],
  [6174, "Polar Hunter"],
  [6175, "Menacing Gaze"],
  [6176, "Bonechill"],
];

const STUBS: number[] = [];

const COMPOSITES: [number, number[]][] = [
  [6158, [AbilityId.OPPORTUNIST, AbilityId.LEVITATE]],
  [6162, [AbilityId.UNNERVE, AbilityId.CURSED_BODY]],
  [6165, [5169]],
  [6166, [5017]],
  [6173, [AbilityId.BATTLE_ARMOR, 5590]],
  [6174, [5348, AbilityId.FLUFFY]],
  [6175, [5334, AbilityId.INTIMIDATE]],
  [6176, [AbilityId.SNIPER]],
  [6170, [5025]],
];

const edgeLevels = (from: number, to: number) =>
  ((pokemonEvolutions as Record<number, { speciesId: number; level: number }[]>)[from] ?? [])
    .filter(e => e.speciesId === to)
    .map(e => e.level);

describe("Gigatriage batch 2 species rows", () => {
  it.each(ROWS)("$name has the posted kit and the right lock state", row => {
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
      expect(Object.hasOwn(speciesStarterCosts, row.id)).toBe(false);
      expect(Object.hasOwn(speciesEggTiers, row.id)).toBe(false);
    }
  });

  it("every ability the kits reference by an existing id has the name the board gave it", () => {
    for (const [id, name] of EXISTING_NAMES) {
      expect(allAbilities[id]?.name.replace(" (N)", ""), `ability ${id}`).toBe(name);
    }
    expect(allAbilities[AbilityId.NEUROFORCE]?.name).toBe("Neuroforce");
    expect(allAbilities[AbilityId.HOSPITALITY]?.name).toBe("Hospitality");
  });

  it("the open standalone roots carry eggs and costs, the evolved stages do not", () => {
    const open = (id: number) => ({ cost: speciesStarterCosts[id], tier: speciesEggTiers[id] });
    expect(open(70126)).toEqual({ cost: 3, tier: 1 });
    expect(open(70127)).toEqual({ cost: 3, tier: 1 });
    expect(open(70130)).toEqual({ cost: 6, tier: 2 });
    for (const id of [70124, 70128]) {
      expect(Object.hasOwn(speciesStarterCosts, id), `evolved stage ${id}`).toBe(false);
      expect(Object.hasOwn(speciesEggTiers, id), `evolved stage ${id}`).toBe(false);
    }
  });

  it("Cosmoink is a choice evolution next to Grumpig at the same level", () => {
    expect(edgeLevels(SpeciesId.SPOINK, SpeciesId.GRUMPIG)).toEqual([32]);
    expect(edgeLevels(SpeciesId.SPOINK, 70124)).toEqual([32]);
  });

  it("both Gimmibread evolve into Gholdendough at Lv44 and the Chest form is the line's root", () => {
    expect(edgeLevels(70127, 70128)).toEqual([44]);
    expect(edgeLevels(70126, 70128)).toEqual([44]);
    expect(pokemonPrevolutions[70128]).toBe(70127);
    expect(pokemonStarters[70128]).toBe(70127);
  });

  it("the unlocked lines get their evolution edges", () => {
    expect(edgeLevels(70121, 70122)).toEqual([36]);
    expect(edgeLevels(SpeciesId.JIGGLYPUFF, 70123)).toEqual([20]);
    expect(edgeLevels(70131, 70132)).toEqual([32]);
  });

  it("learnsets and egg moves come from the stated sources", () => {
    const levelMoves = (id: number) => (pokemonSpeciesLevelMoves as Record<number, [number, number][]>)[id];
    expect(levelMoves(70130)).toEqual(levelMoves(SpeciesId.RHYPERIOR));
    // Gholdendough's Gholdengo set plus its own signature Bake it Rain (7104).
    expect(levelMoves(70128).filter(([, id]) => id !== 7104)).toEqual(levelMoves(SpeciesId.GHOLDENGO));
    expect(levelMoves(70124)).toEqual(levelMoves(SpeciesId.GRUMPIG));
    const eggMoves = speciesEggMoves as Record<number, MoveId[]>;
    expect(eggMoves[70130]).toEqual(eggMoves[SpeciesId.RHYHORN]);
    expect(eggMoves[70126]).toEqual(eggMoves[SpeciesId.GIMMIGHOUL]);
    expect(eggMoves[70127]).toEqual(eggMoves[SpeciesId.GIMMIGHOUL]);
  });
});

describe("Gigatriage batch 2 forms", () => {
  const form = (species: SpeciesId, key: string) => getPokemonSpecies(species).forms.find(f => f.formKey === key)!;
  const edge = (species: SpeciesId, key: string) =>
    (pokemonFormChanges[species] ?? []).filter(fc => fc.formKey === key);

  it.each([
    [SpeciesId.LOPUNNY, "mega-z", 570, [T.NORMAL, T.DARK], false],
    [SpeciesId.MAGMORTAR, "mega-x", 640, [T.FIRE, T.POISON], false],
    [SpeciesId.ARCANINE, "mega-x", 700, [T.FIRE, T.FLYING], false],
  ] as const)("%i %s has the posted BST, typing and lock state", (species, key, bst, types, locked) => {
    const f = form(species, key);
    expect(f, `${key} on ${species}`).toBeDefined();
    expect(f.baseTotal).toBe(bst);
    expect([f.type1, f.type2]).toEqual(types);
    expect(isErLockedForm(species, key)).toBe(locked);
    expect(f.isStarterSelectable).toBe(false);
  });

  it("the unlocked megas register their stones", () => {
    const stone = (species: SpeciesId, key: string) =>
      (edge(species, key)[0].trigger as unknown as { item: FormChangeItem }).item;
    expect(stone(SpeciesId.LOPUNNY, "mega-z")).toBe(FormChangeItem.LOPUNNITE_Z);
    expect(stone(SpeciesId.ARCANINE, "mega-x")).toBe(FormChangeItem.ARCANINITE_X);
    const x = edge(SpeciesId.MAGMORTAR, "mega-x");
    expect(x.length).toBeGreaterThan(0);
    expect((x[0].trigger as unknown as { item: FormChangeItem }).item).toBe(FormChangeItem.MAGMORTARITE_X);
  });

  it("the forms carry the posted six abilities and no learnset addition leaks onto the base species", () => {
    const kit = (slug: string) => ER_NEWCOMER_FORMS.find(d => d.slug === slug)!;
    expect([...kit("lopunny_mega_z").actives, ...kit("lopunny_mega_z").innates]).toEqual([
      113, 5405, 169, 7, 5191, 6161,
    ]);
    expect([...kit("magmortar_mega_x").actives, ...kit("magmortar_mega_x").innates]).toEqual([
      6163, 6164, 5089, 5339, 6165, 6166,
    ]);
    expect([...kit("arcanine_mega_x").actives, ...kit("arcanine_mega_x").innates]).toEqual([
      5119, 5058, 5095, 6167, 6106, 184,
    ]);
    for (const slug of ["lopunny_mega_z", "magmortar_mega_x", "arcanine_mega_x"]) {
      expect(kit(slug).learnMoves, slug).toBeUndefined();
      for (const id of [...kit(slug).actives, ...kit(slug).innates]) {
        expect(allAbilities[id], `${slug} ability ${id}`).toBeDefined();
      }
    }
  });

  it("every new form slug is behind the staging gate", () => {
    for (const slug of ["lopunny_mega_z", "magmortar_mega_x", "arcanine_mega_x"]) {
      expect(isGatedNewPokemonFormSlug(slug), slug).toBe(true);
    }
  });
});

describe("Gigatriage batch 2 abilities", () => {
  it.each(NEW_ABILITIES)("%i is registered as %s and gated", (id, name) => {
    expect(allAbilities[id]?.name.replace(" (N)", "")).toBe(name);
    expect(isGatedNewPokemonAbilityId(id)).toBe(true);
  });

  it("the batch 2 ids end at 6176 and are all gated", () => {
    expect(isGatedNewPokemonAbilityId(6176)).toBe(true);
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

  it("the stubs are flagged unimplemented and the real abilities are not", () => {
    for (const id of STUBS) {
      expect(ER_UNIMPLEMENTED_STUB_ABILITY_IDS).toContain(id);
      expect(allAbilities[id].unimplemented, `stub ${id}`).toBe(true);
    }
    for (const [id] of NEW_ABILITIES.filter(([id]) => !STUBS.includes(id))) {
      expect(allAbilities[id].unimplemented, `real ${id}`).toBe(false);
    }
  });

  it("the riders sit on top of their composites", () => {
    expect(allAbilities[6165].attrs.some(a => a instanceof AimAssistAbAttr)).toBe(true);
    expect(allAbilities[6165].attrs.some(a => a instanceof HitMultiplierAbAttr)).toBe(true);
    expect(allAbilities[6166].attrs.some(a => a instanceof ReimburstAbAttr)).toBe(true);
    expect(allAbilities[6166].bypassFaint).toBe(true);
    expect(allAbilities[6176].attrs.some(a => a instanceof ChanceBattlerTagOnAttackAbAttr)).toBe(true);
  });

  it("Boiling Point, Air Pollutant and Pyrocumulus carry the posted type-chart rules", () => {
    const rules = (id: number) =>
      allAbilities[id].attrs.flatMap(a => (a instanceof OffensiveTypeChartOverrideAbAttr ? [...a.getRules()] : []));
    expect(rules(6163)).toEqual([{ attackType: T.FIRE, defenderType: T.WATER, newMultiplier: 2 }]);
    expect(rules(6164)).toEqual([{ attackType: T.POISON, defenderType: T.FLYING, newMultiplier: 2 }]);
    expect(rules(6167)).toEqual([{ attackType: T.FLYING, defenderType: T.ROCK, newMultiplier: 2 }]);
  });

  it("Trepanning is built from the multi-strike attrs and the Drill flag", () => {
    const attrs = allAbilities[6172].attrs;
    expect(attrs.some(a => a instanceof HitMultiplierAbAttr)).toBe(true);
    expect(attrs.some(a => a instanceof HitMultiplierPowerAbAttr)).toBe(true);
    expect(allMoves[MoveId.DRILL_RUN].hasFlag(MoveFlags.DRILL_BASED)).toBe(true);
    expect(allMoves[MoveId.TACKLE].hasFlag(MoveFlags.DRILL_BASED)).toBe(false);
  });
});

describe("Gigatriage batch 2 ability behaviour", () => {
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

  it.each([
    [6163, SpeciesId.SQUIRTLE, SpeciesId.CHARMANDER, T.FIRE],
    [6164, SpeciesId.PIDGEY, SpeciesId.EKANS, T.POISON],
    [6167, SpeciesId.GEODUDE, SpeciesId.PIDGEY, T.FLYING],
  ])("ability %i makes its type super effective against the posted defender", async (id, defender, attacker, type) => {
    game.override.ability(id as AbilityId).enemySpecies(defender);
    await game.classicMode.startBattle(attacker);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const withAbility = enemy.getAttackTypeEffectiveness(type, { source: player });
    game.override.ability(AbilityId.BALL_FETCH);
    const without = enemy.getAttackTypeEffectiveness(type, { source: player });
    expect(withAbility).toBe(2);
    expect(without).toBeLessThan(2);
  });

  it("Forbidden Arts turns a Fighting move Dark and gives it 1.2x power", async () => {
    game.override.ability(6161 as AbilityId).enemySpecies(SpeciesId.MAGIKARP);
    await game.classicMode.startBattle(SpeciesId.LOPUNNY);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const move = allMoves[MoveId.MACH_PUNCH];
    expect(move.type).toBe(T.FIGHTING);
    expect(player.getMoveType(move)).toBe(T.DARK);
    const boosted = move.calculateBattlePower(player, enemy, true);
    const plain = move.calculateBattlePower(player, enemy, true, true);
    expect(boosted / plain).toBeCloseTo(1.2, 5);
    // A non-Fighting move is neither converted nor boosted.
    const tackle = allMoves[MoveId.TACKLE];
    expect(player.getMoveType(tackle)).toBe(T.NORMAL);
    expect(tackle.calculateBattlePower(player, enemy, true)).toBe(
      tackle.calculateBattlePower(player, enemy, true, true),
    );
  });

  it.each([
    [MoveId.DRILL_RUN, 3],
    [MoveId.TACKLE, 1],
  ])(
    "Trepanning: move %i strikes %i time(s)",
    async (move, strikes) => {
      game.override
        .ability(6172 as AbilityId)
        .enemySpecies(SpeciesId.BLISSEY)
        .moveset([move]);
      await game.classicMode.startBattle(SpeciesId.RHYPERIOR);
      const player = game.field.getPlayerPokemon();
      game.move.select(move);
      await game.phaseInterceptor.to("MoveEndPhase");
      expect(player.turnData.hitCount).toBe(strikes);
    },
    40000,
  );

  it("Trepanning halves the power of a Drill move and leaves other moves alone", async () => {
    game.override.ability(AbilityId.BALL_FETCH).enemySpecies(SpeciesId.BLISSEY);
    await game.classicMode.startBattle(SpeciesId.RHYPERIOR);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const hit = (id: MoveId) =>
      enemy.getAttackDamage({ source: player, move: allMoves[id], simulated: true, isCritical: false }).damage;
    const [drill, tackle] = [hit(MoveId.DRILL_RUN), hit(MoveId.TACKLE)];
    game.field.mockAbility(player, 6172 as AbilityId);
    expect(hit(MoveId.DRILL_RUN) / drill).toBeCloseTo(0.5, 1);
    expect(hit(MoveId.TACKLE)).toBe(tackle);
  });

  it("Carry the Torch fires a Hyper Beam at the attacker when a direct attack knocks the holder out", async () => {
    game.override
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(6166 as AbilityId)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyLevel(5)
      .moveset([MoveId.TACKLE]);
    await game.classicMode.startBattle(SpeciesId.BLISSEY);
    const enemy = game.field.getEnemyPokemon();
    const player = game.field.getPlayerPokemon();
    enemy.hp = 5;
    const before = player.hp;
    const damage = vi.spyOn(player, "damageAndUpdate");
    game.move.use(MoveId.TACKLE);
    await game.phaseInterceptor.to("VictoryPhase");
    expect(enemy.isFainted()).toBe(true);
    expect(damage.mock.calls.filter(([, options]) => options?.source === enemy)).toHaveLength(1);
    expect(player.hp).toBeLessThan(before);
  });

  it("Good as Dough blocks other Pokemon's stat drops on the holder", async () => {
    game.override
      .ability(6169 as AbilityId)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyMoveset(MoveId.GROWL);
    await game.classicMode.startBattle(SpeciesId.BLISSEY);
    const player = game.field.getPlayerPokemon();
    game.move.select(MoveId.SPLASH);
    await game.toEndOfTurn();
    expect(player.getStatStage(Stat.ATK)).toBe(0);
  });

  it("without Good as Dough the same Growl lowers Attack", async () => {
    game.override.ability(AbilityId.BALL_FETCH).enemySpecies(SpeciesId.MAGIKARP).enemyMoveset(MoveId.GROWL);
    await game.classicMode.startBattle(SpeciesId.BLISSEY);
    const player = game.field.getPlayerPokemon();
    game.move.select(MoveId.SPLASH);
    await game.toEndOfTurn();
    expect(player.getStatStage(Stat.ATK)).toBe(-1);
  });

  it("Good as Dough also protects the holder's ally", async () => {
    game.override
      .battleStyle("double")
      .startingWave(2)
      .ability(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyMoveset(MoveId.GROWL);
    await game.classicMode.startBattle(SpeciesId.BLISSEY, SpeciesId.CHANSEY);
    const [holder, ally] = game.scene.getPlayerField();
    game.field.mockAbility(holder, 6169 as AbilityId);
    game.move.select(MoveId.SPLASH, 0);
    game.move.select(MoveId.SPLASH, 1);
    await game.toEndOfTurn();
    expect(holder.getStatStage(Stat.ATK)).toBe(0);
    expect(ally.getStatStage(Stat.ATK)).toBe(0);
  });

  it.each([
    [true, true],
    [false, false], // control: no critical hit, no Frostbite
  ])("Bonechill with critical hits %s leaves a Frostbite tag: %s", async (crits, frostbitten) => {
    game.override
      .ability(6176 as AbilityId)
      .enemySpecies(SpeciesId.SNORLAX)
      .criticalHits(crits)
      .moveset([MoveId.TACKLE]);
    await game.classicMode.startBattle(SpeciesId.WEAVILE);
    const enemy = game.field.getEnemyPokemon();
    game.move.select(MoveId.TACKLE);
    await game.toEndOfTurn();
    expect(enemy.getTag(BattlerTagType.ER_FROSTBITE) !== undefined).toBe(frostbitten);
  });

  it.each([
    [6165, true],
    [5169, false], // Dual Wield alone: the control, no marker
  ])(
    "Aim-Assist control: ability %i, leftover strike reaches the other foe: %s",
    async (ability, reaches) => {
      game.override
        .battleStyle("double")
        .startingWave(2)
        .ability(ability as AbilityId)
        .enemySpecies(SpeciesId.BLISSEY)
        .enemyPassiveAbility(AbilityId.BALL_FETCH)
        .moveset([MoveId.LEAF_BLADE, MoveId.CELEBRATE]);
      await game.classicMode.startBattle(SpeciesId.FEEBAS, SpeciesId.FEEBAS);
      const [weakFoe, otherFoe] = game.scene.getEnemyField();
      expect(allMoves[MoveId.LEAF_BLADE].hasFlag(MoveFlags.SLICING_MOVE)).toBe(true);
      weakFoe.hp = 1;
      const before = otherFoe.hp;
      game.move.select(MoveId.LEAF_BLADE, 0, BattlerIndex.ENEMY);
      game.move.select(MoveId.CELEBRATE, 1);
      await game.toEndOfTurn();
      expect(weakFoe.isFainted()).toBe(true);
      if (reaches) {
        expect(otherFoe.hp).toBeLessThan(before);
      } else {
        expect(otherFoe.hp).toBe(before);
      }
    },
    40000,
  );
});
