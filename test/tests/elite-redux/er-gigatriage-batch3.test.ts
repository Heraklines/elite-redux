/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { speciesEggMoves } from "#balance/moves/egg-moves";
import { pokemonEvolutions } from "#balance/pokemon-evolutions";
import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import { speciesEggTiers } from "#balance/species-egg-tiers";
import { speciesStarterCosts } from "#balance/starters";
import { allAbilities } from "#data/data-lists";
import { MANUAL_COMPOSITE_PARTS } from "#data/elite-redux/abilities/composite-newcomers";
import { ER_UNIMPLEMENTED_STUB_ABILITY_IDS } from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { OliveOilAbAttr } from "#data/elite-redux/abilities/gigatriage-batch3-mechanics";
import { CounterAttackOnHitAbAttr } from "#data/elite-redux/archetypes/counter-attack-on-hit";
import { LifestealOnHitAbAttr } from "#data/elite-redux/archetypes/lifesteal";
import { PostSummonScriptedMoveAbAttr } from "#data/elite-redux/archetypes/post-summon-scripted-move";
import { ER_FAKEMON_PITCH_SPECIES } from "#data/elite-redux/er-fakemon-pitch-species";
import { isErLockedForm, isErLockedSpecies } from "#data/elite-redux/er-locked-species";
import { isGatedNewPokemonAbilityId, isGatedNewPokemonFormSlug } from "#data/elite-redux/er-new-pokemon-gate";
import { ER_NEWCOMER_FORMS } from "#data/elite-redux/er-newcomer-forms";
import { pokemonFormChanges } from "#data/pokemon-forms";
import { AbilityId } from "#enums/ability-id";
import { FormChangeItem } from "#enums/form-change-item";
import { HitResult } from "#enums/hit-result";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { Pokemon } from "#field/pokemon";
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
    id: 70133,
    name: "Crookegoon",
    types: [T.NORMAL, T.GROUND],
    stats: [88, 120, 71, 50, 71, 130],
    actives: [5109, 5510, 6177],
    innates: [5511, 95, 5102],
    locked: false,
  },
  {
    id: 70134,
    name: "Kamigutora",
    types: [T.ELECTRIC],
    stats: [100, 80, 80, 60, 80, 100],
    actives: [132, 5088, 218],
    innates: [6178, 6179, 6180],
    locked: false,
  },
  {
    id: 70135,
    name: "Dragorain",
    types: [T.DRAGON, T.FLYING, T.WATER],
    stats: [95, 85, 100, 125, 80, 115],
    actives: [2, 33, 13],
    innates: [5032, 5094, 5224],
    locked: false,
  },
  {
    id: 70136,
    name: "Ghoulish Gash",
    types: [T.GHOST, T.POISON],
    stats: [70, 114, 84, 114, 84, 104],
    actives: [5091, 5712, 5433],
    innates: [281, 6183, 5466],
    locked: false,
  },
  {
    id: 70137,
    name: "Tropius (Miragea Form)",
    types: [T.GRASS, T.PSYCHIC],
    stats: [99, 90, 100, 72, 100, 51],
    actives: [5652, 5502, 5551],
    innates: [5534, 28, 5503],
    locked: false,
  },
  {
    id: 70138,
    name: "Larvesta Verdant",
    types: [T.BUG, T.FAIRY],
    stats: [55, 55, 55, 70, 60, 65],
    actives: [AbilityId.SHIELD_DUST, AbilityId.SWARM, AbilityId.PSYCHIC_SURGE],
    innates: [5418, AbilityId.UNNERVE, 5666],
    locked: false,
  },
  {
    id: 70139,
    name: "Volcarona Verdant",
    types: [T.BUG, T.FAIRY],
    stats: [85, 60, 70, 125, 115, 95],
    actives: [AbilityId.SWARM, AbilityId.PSYCHIC_SURGE, 5115],
    innates: [5418, AbilityId.UNNERVE, 5329],
    locked: false,
  },
  {
    id: 70140,
    name: "Clockwork Sewaddle",
    types: [T.STEEL, T.BUG],
    stats: [50, 83, 80, 35, 55, 62],
    actives: [75, 68, 106],
    innates: [5151, 6187, 85],
    locked: false,
  },
  {
    id: 70141,
    name: "Clockwork Swadloon",
    types: [T.STEEL, T.BUG],
    stats: [65, 73, 100, 40, 70, 32],
    actives: [75, 68, 106],
    innates: [5151, 6187, 85],
    locked: false,
  },
  {
    id: 70142,
    name: "Clockwork Leavanny",
    types: [T.STEEL, T.BUG],
    stats: [80, 118, 100, 50, 75, 87],
    actives: [75, 68, 5009],
    innates: [6188, 216, 85],
    locked: false,
  },
];

/** Kit abilities that already exist in game, with the name the board gave them (guards against a wrong kit id). */
const EXISTING_NAMES: [number, string][] = [
  [5109, "Momentum"],
  [5510, "Blur"],
  [5511, "Elude"],
  [5102, "Looter"],
  [5220, "Peaceful Slumber"],
  [5551, "Lucky Wings"],
  [5332, "Pretty Privilege"],
  [5088, "Violent Rush"],
  [5171, "Ambush"],
  [5156, "Primal Maw"],
  [5246, "Two Step"],
  [5196, "Pixie Power"],
  [5097, "Flock"],
  [5032, "Aquatic"],
  [5094, "Sea Guardian"],
  [5224, "Arcane Force"],
  [5091, "Bone Zone"],
  [5712, "Sinister Claws"],
  [5433, "To The Bone"],
  [5466, "Soul Devourer"],
  [5652, "Zen Garden"],
  [5502, "Sun's Bounty"],
  [5534, "Harukaze"],
  [5503, "Rite Of Spring"],
  [5418, "Hover"],
  [5151, "Self Repair"],
  [5009, "Keen Edge"],
  [5146, "Queen's Mourning"],
  [5161, "Absorbant"],
  [5013, "Rampage"],
  [5478, "Super Scope"],
  [6121, "Sharp Shooter"],
  [5046, "Tectonize"],
  [5333, "Shallow Grave"],
  [5115, "Amplifier"],
  [5329, "Greater Spirit"],
  [5666, "Foggy Eye"],
  [5053, "Hydrate"],
  [5051, "Dragonslayer"],
];

const NEW_ABILITIES: [number, string][] = [
  [6177, "Collector"],
  [6178, "Shock and Aww"],
  [6179, "Cuteness Aggression"],
  [6180, "Deceptively Cute"],
  [6181, "Provoke"],
  [6182, "Shock and Gnaw"],
  [6183, "6 Feet Under"],
  [6184, "Ampstronomy"],
  [6185, "True Fear"],
  [6186, "Spiritual"],
  [6187, "Tinkerer"],
  [6188, "Pinstress"],
  [6189, "Silk Shell"],
  [6190, "Silk Burst"],
  [6191, "Olive Oil Spill"],
  [6192, "Monotony"],
  [6193, "Reseed"],
  [6194, "Hydrake"],
];

const STUBS: number[] = [];

const COMPOSITES: [number, number[]][] = [
  [6177, [AbilityId.PICKPOCKET, AbilityId.PICKUP]],
  [6183, [5046, 5333]],
  [6184, [AbilityId.PSYCHIC_SURGE, 5115]],
  [6186, [5329, 5666]],
  [6189, [AbilityId.SHELL_ARMOR]],
  [6193, [AbilityId.SEED_SOWER]],
  [6194, [5053, 5051]],
];

const edgeLevels = (from: number, to: number) =>
  ((pokemonEvolutions as Record<number, { speciesId: number; level: number }[]>)[from] ?? [])
    .filter(e => e.speciesId === to)
    .map(e => e.level);

describe("Gigatriage batch 3 species rows", () => {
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
    expect(allAbilities[AbilityId.QUICK_FEET]?.name).toBe("Quick Feet");
  });

  it("the open roots carry eggs and costs and the evolved Crookegoon does not", () => {
    expect({ cost: speciesStarterCosts[70136], tier: speciesEggTiers[70136] }).toEqual({ cost: 6, tier: 2 });
    expect({ cost: speciesStarterCosts[70137], tier: speciesEggTiers[70137] }).toEqual({ cost: 5, tier: 2 });
    expect(Object.hasOwn(speciesStarterCosts, 70133)).toBe(false);
    expect(Object.hasOwn(speciesEggTiers, 70133)).toBe(false);
  });

  it("Crookegoon evolves from Hoenn Linoone at Lv50 only", () => {
    expect(edgeLevels(SpeciesId.LINOONE, 70133)).toEqual([50]);
    expect(edgeLevels(SpeciesId.GALAR_LINOONE, 70133)).toEqual([]);
  });

  it("the unlocked lines get their evolution edges", () => {
    expect(edgeLevels(SpeciesId.DRAGONAIR, 70135)).toEqual([50]);
    expect(edgeLevels(SpeciesId.DRAGONAIR, SpeciesId.DRAGONITE)).toEqual([50]);
    expect(edgeLevels(70138, 70139)).toEqual([44]);
  });

  it("Tropius (Miragea Form) is a standalone root, not an evolution", () => {
    const def = ER_FAKEMON_PITCH_SPECIES.find(d => d.id === 70137)!;
    expect(def.evolvesFrom).toBeUndefined();
    expect(def.evolveLevel).toBeUndefined();
  });

  it("learnsets and egg moves come from the stated sources", () => {
    const levelMoves = (id: number) => (pokemonSpeciesLevelMoves as Record<number, [number, number][]>)[id];
    const added = new Set<MoveId>([MoveId.KNOCK_OFF, MoveId.DIG, MoveId.EARTHQUAKE, MoveId.SUCKER_PUNCH]);
    expect(levelMoves(70133).filter(([, id]) => !added.has(id))).toEqual(levelMoves(SpeciesId.LINOONE));
    expect(levelMoves(70136)).toEqual(levelMoves(SpeciesId.SCYTHER));
    expect(levelMoves(70137)).toEqual(levelMoves(SpeciesId.TROPIUS));
    expect(
      levelMoves(70135).filter(([, id]) => ![MoveId.SURF, MoveId.AIR_SLASH, MoveId.HURRICANE].includes(id)),
    ).toEqual(levelMoves(SpeciesId.DRAGONAIR));
    const eggMoves = speciesEggMoves as Record<number, MoveId[]>;
    expect(eggMoves[70136]).toEqual(eggMoves[SpeciesId.SCYTHER]);
    expect(eggMoves[70137]).toEqual(eggMoves[SpeciesId.TROPIUS]);
  });
});

describe("Gigatriage batch 3 forms", () => {
  const form = (species: number, key: string) =>
    getPokemonSpecies(species as SpeciesId).forms.find(f => f.formKey === key)!;
  const edge = (species: number, key: string) => (pokemonFormChanges[species] ?? []).filter(fc => fc.formKey === key);

  it.each([
    [SpeciesId.TOGEKISS, "mega", 645, [T.FAIRY, T.FLYING], false, false],
    [SpeciesId.ORICORIO, "diva", 496, [T.FAIRY, T.FLYING], false, true],
    [SpeciesId.ORICORIO, "capoeira", 496, [T.FIGHTING, T.FLYING], false, true],
    [SpeciesId.ARBOLIVA, "mega", 610, [T.GRASS, T.NORMAL], false, false],
    [SpeciesId.CLAWITZER, "mega", 636, [T.WATER, T.DRAGON], false, false],
    [70134, "rumbling", 600, [T.ELECTRIC, T.FIGHTING], false, false],
    [70139, "mega", 650, [T.BUG, T.FAIRY], false, false],
    [70142, "mega", 600, [T.STEEL, T.BUG], false, false],
  ] as const)("%i %s has the posted BST, typing and lock state", (species, key, bst, types, locked, starter) => {
    const f = form(species, key);
    expect(f, `${key} on ${species}`).toBeDefined();
    expect(f.baseTotal).toBe(bst);
    expect([f.type1, f.type2]).toEqual(types);
    expect(isErLockedForm(species, key)).toBe(locked);
    expect(f.isStarterSelectable).toBe(starter);
  });

  it("the unlocked megas register their stones", () => {
    const stones: [number, FormChangeItem][] = [
      [SpeciesId.TOGEKISS, FormChangeItem.TOGEKISSITE],
      [SpeciesId.ARBOLIVA, FormChangeItem.ARBOLIVITE],
      [SpeciesId.CLAWITZER, FormChangeItem.CLAWITZERITE],
      [70142, FormChangeItem.CLOCKWORK_LEAVANNITE],
      [70139, FormChangeItem.VOLCARONITE_V],
    ];
    for (const [species, item] of stones) {
      const found = edge(species, "mega");
      expect(found.length, `mega edge on ${species}`).toBeGreaterThan(0);
      expect((found[0].trigger as unknown as { item: FormChangeItem }).item).toBe(item);
    }
  });

  it("the forms carry the posted six abilities and no learnset addition", () => {
    const kit = (slug: string) => ER_NEWCOMER_FORMS.find(d => d.slug === slug)!;
    const six = (slug: string) => [...kit(slug).actives, ...kit(slug).innates];
    expect(six("togekiss_mega")).toEqual([182, 177, 220, 5220, 5551, 5332]);
    expect(six("kamigutora_rumbling")).toEqual([6181, 5171, 218, 6182, 5156, 6180]);
    expect(six("oricorio_diva_style")).toEqual([216, 158, 5246, 32, 5196, 5097]);
    expect(six("oricorio_capoeira_style")).toEqual([216, 158, 5246, 32, 113, 5097]);
    expect(six("volcarona_verdant_mega")).toEqual([6184, 6184, 6184, 5418, 6185, 6186]);
    expect(six("clockwork_leavanny_mega")).toEqual([6189, 5146, 91, 5009, 6190, 6188]);
    expect(six("arboliva_mega")).toEqual([6191, 132, 5161, 6192, 205, 6193]);
    expect(six("clawitzer_mega")).toEqual([136, 5013, 6121, 6194, 75, 5478]);
    for (const slug of [
      "togekiss_mega",
      "kamigutora_rumbling",
      "oricorio_diva_style",
      "oricorio_capoeira_style",
      "volcarona_verdant_mega",
      "clockwork_leavanny_mega",
      "arboliva_mega",
      "clawitzer_mega",
    ]) {
      expect(kit(slug).learnMoves, slug).toBeUndefined();
      for (const id of six(slug)) {
        expect(allAbilities[id], `${slug} ability ${id}`).toBeDefined();
      }
    }
  });

  it("every new form slug is behind the staging gate", () => {
    for (const slug of [
      "togekiss_mega",
      "kamigutora_rumbling",
      "oricorio_diva_style",
      "oricorio_capoeira_style",
      "volcarona_verdant_mega",
      "clockwork_leavanny_mega",
      "arboliva_mega",
      "clawitzer_mega",
    ]) {
      expect(isGatedNewPokemonFormSlug(slug), slug).toBe(true);
    }
  });
});

describe("Gigatriage batch 3 abilities", () => {
  it.each(NEW_ABILITIES)("%i is registered as %s and gated", (id, name) => {
    expect(allAbilities[id]?.name.replace(" (N)", "")).toBe(name);
    expect(isGatedNewPokemonAbilityId(id)).toBe(true);
  });

  it("the id band ends at 6199", () => {
    expect(isGatedNewPokemonAbilityId(6199)).toBe(true);
    expect(isGatedNewPokemonAbilityId(6200)).toBe(false);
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
    expect(allAbilities[6193].attrs.some(a => a instanceof CounterAttackOnHitAbAttr)).toBe(true);
    expect(allAbilities[6189].attrs.some(a => a.constructor.name === "ReceivedMoveDamageMultiplierAbAttr")).toBe(true);
    expect(allAbilities[6189].attrs.some(a => a.constructor.name === "BlockCritAbAttr")).toBe(true);
    expect(allAbilities[6190].attrs.some(a => a instanceof PostSummonScriptedMoveAbAttr)).toBe(true);
    expect(allAbilities[6191].attrs.some(a => a instanceof OliveOilAbAttr)).toBe(true);
    expect(allAbilities[6192].attrs.some(a => a instanceof LifestealOnHitAbAttr)).toBe(true);
  });
});

describe("Gigatriage batch 3 ability behaviour", () => {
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
      .enemyPassiveAbility(AbilityId.BALL_FETCH)
      .passiveAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .moveset([MoveId.SPLASH])
      .startingLevel(100)
      .enemyLevel(100);
  });

  /** Final Fire factor of an Ember from `source` onto `target`: type effectiveness times the power scaling. */
  const fireFactor = async (source: Pokemon, target: Pokemon) => {
    const { allMoves } = await import("#data/data-lists");
    const ember = allMoves[MoveId.EMBER];
    const scaling =
      ember.calculateBattlePower(source, target, true) / ember.calculateBattlePower(source, target, true, true);
    return target.getAttackTypeEffectiveness(T.FIRE, { source, move: ember }) * scaling;
  };

  it.each([
    // [holder ability, own side is a Grass type (weak to Fire), Fire factor onto the holder's side, onto the other side (Water foe)]
    [6191, 0.5, 2],
    [AbilityId.BALL_FETCH, 2, 0.5], // control: the plain type chart, Grass weak and Water resistant
  ])("Olive Oil (ability %i) makes Fire hit a Grass holder x%f and a Water foe x%f whatever their types", async (ability, onOwn, onFoe) => {
    game.override.ability(ability as AbilityId).enemySpecies(SpeciesId.MAGIKARP);
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    expect(await fireFactor(enemy, player)).toBeCloseTo(onOwn, 5);
    expect(await fireFactor(player, enemy)).toBeCloseTo(onFoe, 5);
  });

  it("Olive Oil sets the real Fire effectiveness, so the hit result and the message agree with the damage", async () => {
    game.override.ability(6191 as AbilityId).enemySpecies(SpeciesId.MAGIKARP);
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    const { allMoves } = await import("#data/data-lists");
    const ember = allMoves[MoveId.EMBER];
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    expect(player.getMoveEffectiveness(enemy, ember)).toBe(0.5);
    expect(enemy.getMoveEffectiveness(player, ember)).toBe(2);
    const onHolder = player.getAttackDamage({ source: enemy, move: ember, simulated: true, isCritical: false });
    const onFoe = enemy.getAttackDamage({ source: player, move: ember, simulated: true, isCritical: false });
    expect(onHolder.result).toBe(HitResult.NOT_VERY_EFFECTIVE);
    expect(onFoe.result).toBe(HitResult.SUPER_EFFECTIVE);
  });

  it("Olive Oil leaves a non-Fire move untouched", async () => {
    game.override.ability(6191 as AbilityId).enemySpecies(SpeciesId.MAGIKARP);
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    const { allMoves } = await import("#data/data-lists");
    const tackle = allMoves[MoveId.TACKLE];
    const enemy = game.field.getEnemyPokemon();
    const player = game.field.getPlayerPokemon();
    expect(tackle.calculateBattlePower(enemy, player, true)).toBe(
      tackle.calculateBattlePower(enemy, player, true, true),
    );
  });

  it("Olive Oil also covers the holder's ally", async () => {
    game.override.battleStyle("double").startingWave(2).ability(AbilityId.BALL_FETCH).enemySpecies(SpeciesId.MAGIKARP);
    await game.classicMode.startBattle(SpeciesId.BLISSEY, SpeciesId.BULBASAUR);
    const [holder, ally] = game.scene.getPlayerField();
    const [foe] = game.scene.getEnemyField();
    game.field.mockAbility(holder, 6191 as AbilityId);
    expect(await fireFactor(foe, ally)).toBeCloseTo(0.5, 5);
    expect(await fireFactor(ally, foe)).toBeCloseTo(2, 5);
  });

  it.each([
    [6189, 0.8],
    [AbilityId.BALL_FETCH, 1],
  ])("Silk Shell (ability %i) scales damage taken by %f", async (ability, ratio) => {
    game.override.ability(AbilityId.BALL_FETCH).enemySpecies(SpeciesId.MAGIKARP);
    await game.classicMode.startBattle(SpeciesId.BLISSEY);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const { allMoves } = await import("#data/data-lists");
    const move = allMoves[MoveId.TACKLE];
    const base = player.getAttackDamage({ source: enemy, move, isCritical: false, simulated: true }).damage;
    game.field.mockAbility(player, ability as AbilityId);
    const withAbility = player.getAttackDamage({ source: enemy, move, isCritical: false, simulated: true }).damage;
    expect(withAbility / base).toBeCloseTo(ratio, 1);
  });

  it.each([
    [6189, false],
    [AbilityId.BALL_FETCH, true], // control: without the ability the forced crit lands
  ])("Silk Shell (ability %i) against a guaranteed critical hit: crit lands is %s", async (ability, crits) => {
    game.override
      .ability(ability as AbilityId)
      .enemySpecies(SpeciesId.MAGIKARP)
      .criticalHits(true);
    const critSpy = vi.spyOn(Pokemon.prototype, "getCriticalHitResult");
    critSpy.mockClear();
    await game.classicMode.startBattle(SpeciesId.BLISSEY);
    game.move.use(MoveId.SPLASH);
    await game.move.forceEnemyMove(MoveId.FLOWER_TRICK);
    await game.phaseInterceptor.to("TurnEndPhase");
    const player = game.field.getPlayerPokemon();
    const onHolder = critSpy.mock.results.filter((_, i) => critSpy.mock.contexts[i] === player);
    expect(onHolder.length).toBeGreaterThan(0);
    expect(onHolder.every(r => r.value === crits)).toBe(true);
  });

  it.each([
    [6190, -2],
    [AbilityId.BALL_FETCH, 0], // control
  ])("Silk Burst (ability %i) leaves the foe's Speed at stage %i on switch-in", async (ability, stage) => {
    game.override.ability(ability as AbilityId).enemySpecies(SpeciesId.MAGIKARP);
    await game.classicMode.startBattle(SpeciesId.BLISSEY);
    game.move.select(MoveId.SPLASH);
    await game.toEndOfTurn();
    expect(game.field.getEnemyPokemon().getStatStage(Stat.SPD)).toBe(stage);
  });

  it.each([
    [MoveId.TACKLE, true],
    [MoveId.EMBER, false], // control: a Fire move is not a Normal move
  ])("Monotony drains from move %i: %s", async (move, drains) => {
    game.override
      .ability(6192 as AbilityId)
      .enemySpecies(SpeciesId.MAGIKARP)
      .moveset([move]);
    await game.classicMode.startBattle(SpeciesId.BLISSEY);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    player.hp = Math.floor(player.getMaxHp() / 2);
    const hits = vi.spyOn(enemy, "damageAndUpdate");
    const heals = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    game.move.select(move);
    await game.toEndOfTurn();
    const dealt = hits.mock.calls
      .filter(([, options]) => options?.source === player)
      .reduce((sum, [amount]) => sum + (amount as number), 0);
    expect(dealt).toBeGreaterThan(0);
    // Blissey's own regeneration also heals (a flat 1/16), so look for the quarter-of-damage heal specifically.
    const quarter = Math.floor(dealt / 4);
    const healed = heals.mock.calls
      .filter(([phase]) => phase === "PokemonHealPhase")
      .map(call => call[2] as number)
      .filter(amount => Math.abs(amount - quarter) <= 1);
    expect(healed.length > 0).toBe(drains);
  });

  it.each([
    [6193, MoveId.TACKLE, 1],
    [AbilityId.BALL_FETCH, MoveId.TACKLE, 0], // control: no Reseed, no counter
    [6193, MoveId.WATER_GUN, 0], // control: Reseed only answers contact moves
  ])("Reseed (ability %i) against move %i lands %i Giga Drain hit(s)", async (ability, attack, counters) => {
    game.override
      .ability(ability as AbilityId)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyMoveset(attack);
    await game.classicMode.startBattle(SpeciesId.BLISSEY);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const hits = vi.spyOn(enemy, "damageAndUpdate");
    game.move.select(MoveId.SPLASH);
    await game.toEndOfTurn();
    // Giga Drain is super effective on Water-type Magikarp; the other hits in the log are flat chip damage.
    expect(
      hits.mock.calls.filter(
        ([, options]) => options?.source === player && options.result === HitResult.SUPER_EFFECTIVE,
      ),
    ).toHaveLength(counters);
  });
});
