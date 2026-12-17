/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { pokemonEvolutions, pokemonPrevolutions } from "#balance/pokemon-evolutions";
import { speciesEggTiers } from "#balance/species-egg-tiers";
import { speciesStarterCosts } from "#balance/starters";
import { allAbilities, allMoves } from "#data/data-lists";
import { MANUAL_COMPOSITE_PARTS } from "#data/elite-redux/abilities/composite-newcomers";
import { ER_UNIMPLEMENTED_STUB_ABILITY_IDS } from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { ReimburstAbAttr } from "#data/elite-redux/abilities/gigatriage-batch0-mechanics";
import { ChanceStatusOnAttackAbAttr } from "#data/elite-redux/archetypes/chance-status-on-hit";
import { rollCuriosityAbilities } from "#data/elite-redux/er-bargain-sins";
import { ER_FAKEMON_PITCH_SPECIES } from "#data/elite-redux/er-fakemon-pitch-species";
import { isErLockedForm, isErLockedSpecies } from "#data/elite-redux/er-locked-species";
import { isGatedNewPokemonAbilityId } from "#data/elite-redux/er-new-pokemon-gate";
import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { HitResult } from "#enums/hit-result";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { GameManager } from "#test/framework/game-manager";
import { NumberHolder } from "#utils/common";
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
    id: 70100,
    name: "Regional Skeledirge",
    types: [T.FIRE, T.FAIRY],
    stats: [104, 76, 95, 110, 130, 120],
    actives: [109, 5089, 5101],
    innates: [5061, 6122, 5115],
    locked: false,
  },
  {
    id: 70101,
    name: "Chimelody",
    types: [T.PSYCHIC, T.FLYING, T.FAIRY],
    stats: [120, 45, 95, 105, 100, 60],
    actives: [5326, 5238, 98],
    innates: [5720, 111, 6117],
    locked: false,
  },
  {
    id: 70102,
    name: "Persisting Polyp",
    types: [T.ROCK, T.STEEL, T.GHOST],
    stats: [44, 140, 44, 140, 44, 152],
    actives: [5285, 5030, 5333],
    innates: [282, 276, 293],
    locked: false,
  },
  {
    id: 70103,
    name: "Embertuff",
    types: [T.NORMAL, T.FIRE],
    stats: [140, 80, 80, 80, 95, 40],
    actives: [70, 5286, 5476],
    innates: [169, 49, 94],
    locked: false,
  },
  {
    id: 70104,
    name: "Qwilshark",
    types: [T.WATER, T.POISON],
    stats: [75, 110, 95, 60, 60, 115],
    actives: [212, 33, 5552],
    innates: [6118, 5096, 196],
    locked: false,
  },
  {
    id: 70105,
    name: "Kurstraw",
    types: [T.GHOST, T.STEEL],
    stats: [90, 44, 99, 90, 123, 44],
    actives: [5070, 158, 5212],
    innates: [5073, 6067, 6123],
    locked: false,
  },
  {
    id: 70106,
    name: "Marowraith",
    types: [T.GROUND, T.GHOST],
    stats: [80, 125, 115, 50, 95, 80],
    actives: [5014, 5072, 5323],
    innates: [5157, 5101, 5521],
    locked: false,
  },
  {
    id: 70107,
    name: "Furant",
    types: [T.FIRE, T.BUG],
    stats: [68, 48, 78, 112, 109, 109],
    actives: [5096, 5102, 6119],
    innates: [5118, 6120, 6121],
    locked: false,
  },
  {
    id: 70108,
    name: "Manidamoth",
    types: [T.BUG, T.DARK],
    stats: [80, 100, 70, 45, 65, 95],
    actives: [6130, 110, 5474],
    innates: [6131, 218, 5068],
    locked: false,
  },
];

const NEW_ABILITIES: [number, string][] = [
  [6117, "Ditzy"],
  [6118, "Keelback"],
  [6119, "Reimburst"],
  [6120, "Bombardier"],
  [6121, "Sharp Shooter"],
  [6122, "Enchantress"],
  [6123, "Jinx"],
  [6124, "Evoker"],
  [6125, "Hellflame"],
  [6126, "Basalt"],
  [6127, "Harbinger"],
  [6128, "Ensnare"],
  [6129, "Undetected"],
  [6130, "Apparition"],
  [6131, "Death Omen"],
];

describe("Gigatriage batch 0 species and forms", () => {
  beforeAll(() => {
    // GameManager import initialises the data tables; constructing it is not needed for the static checks.
  });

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
    const species = getPokemonSpecies(row.id as SpeciesId);
    expect(species.name).toBe(row.name);
    expect(isErLockedSpecies(row.id)).toBe(row.locked);
    expect(Object.hasOwn(speciesStarterCosts, row.id)).toBe(!row.locked && def.starterCost !== undefined);
    if (row.locked) {
      expect(def.starterCost).toBeUndefined();
      expect(def.eggTier).toBeUndefined();
    }
  });

  it("the two unlocked species have the right cost, egg tier and evolution edge", () => {
    expect(speciesStarterCosts[70102]).toBe(6);
    expect(speciesEggTiers[70102]).toBeDefined();
    const edges = (pokemonEvolutions as Record<number, { speciesId: number; level: number }[]>)[SpeciesId.MAROWAK];
    expect(edges.map(e => [e.speciesId, e.level])).toEqual(expect.arrayContaining([[70106, 55]]));
    expect(edges.some(e => e.speciesId === 70060)).toBe(false); // Temporal Skull is a standalone Paradox
    expect(Object.hasOwn(pokemonPrevolutions, 70060)).toBe(false); // so it shows as its own starter
    expect(speciesStarterCosts[70060]).toBe(6);
  });

  it("unlocked rows get their evolution edge", () => {
    const edge = (from: number, to: number) =>
      ((pokemonEvolutions as Record<number, { speciesId: number; level: number }[]>)[from] ?? []).find(
        e => e.speciesId === to,
      );
    expect(edge(SpeciesId.CHIMECHO, 70101)?.level).toBe(45);
    expect(edge(SpeciesId.JIGGLYPUFF, 70103)?.level).toBe(20);
    expect(edge(SpeciesId.QWILFISH, 70104)?.level).toBe(28);
    expect(edge(70109, 70108)?.level).toBe(31);
    // Crocalor keeps Skeledirge first and offers the regional branch second.
    const croc = (pokemonEvolutions as Record<number, { speciesId: number; level: number }[]>)[SpeciesId.CROCALOR];
    expect(croc.map(e => [e.speciesId, e.level])).toEqual([
      [SpeciesId.SKELEDIRGE, 36],
      [70100, 36],
    ]);
  });

  it("the Scarow and Manidonat rows are open (Manidonat's start cost is the BST band)", () => {
    expect(getPokemonSpecies(70109 as SpeciesId).name).toBe("Manidonat");
    expect(isErLockedSpecies(70109)).toBe(false);
    expect(speciesStarterCosts[70109]).toBe(3);
    expect(getPokemonSpecies(70110 as SpeciesId).name).toBe("Scarow");
    expect(isErLockedSpecies(70110)).toBe(false);
    // Scarow is Fearow's evolution now, so it is not a starter of its own.
    expect(speciesStarterCosts[70110]).toBeUndefined();
    const fearow = (pokemonEvolutions as Record<number, { speciesId: number }[]>)[SpeciesId.FEAROW] ?? [];
    expect(fearow.some(e => e.speciesId === 70110)).toBe(true);
  });

  it("Typhlosion Mega Y is a locked form and Ariados Mega is open, both with the posted kits", () => {
    const typh = getPokemonSpecies(SpeciesId.TYPHLOSION);
    const form = typh.forms.find(f => f.formKey === "mega-y")!;
    expect(form).toBeDefined();
    expect(form.baseTotal).toBe(635);
    expect([form.type1, form.type2]).toEqual([T.FIRE, T.DARK]);
    expect(isErLockedForm(SpeciesId.TYPHLOSION, "mega-y")).toBe(true);
    expect(isErLockedForm(SpeciesId.TYPHLOSION, "mega")).toBe(false);

    const ari = getPokemonSpecies(SpeciesId.ARIADOS).forms.find(f => f.formKey === "mega")!;
    expect(ari).toBeDefined();
    expect(ari.baseTotal).toBe(500);
    expect([ari.type1, ari.type2]).toEqual([T.BUG, T.POISON]);
    expect(isErLockedForm(SpeciesId.ARIADOS, "mega")).toBe(false);
  });
});

describe("Gigatriage batch 0 abilities", () => {
  it.each(NEW_ABILITIES)("%i is registered as %s and gated", (id, name) => {
    expect(allAbilities[id]?.name.replace(" (N)", "")).toBe(name);
    expect(isGatedNewPokemonAbilityId(id)).toBe(true);
  });

  it.each([
    [6117, [5544, AbilityId.PIXILATE]],
    [6118, [AbilityId.POISON_TOUCH, AbilityId.POISON_POINT]],
    [6124, [5067, 5266]],
    [6127, [5279, 5727]],
    [6129, [5171, AbilityId.CORROSION]],
  ])("composite %i carries every constituent attr", (id, parts) => {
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

  it("the two stubs left are flagged unimplemented", () => {
    const stubs = [6125, 6126];
    // Batch 1 stubs (6145-6156) are checked in er-gigatriage-batch1.test.ts.
    expect([...ER_UNIMPLEMENTED_STUB_ABILITY_IDS].filter(id => id < 6132).sort()).toEqual(stubs);
    for (const id of stubs) {
      expect(allAbilities[id].unimplemented, `stub ${id}`).toBe(true);
    }
    for (const id of [6117, 6118, 6119, 6120, 6121, 6122, 6123, 6124, 6127, 6128, 6129, 6130, 6131]) {
      expect(allAbilities[id].unimplemented, `real ${id}`).toBe(false);
    }
  });

  it("Bombardier gives Mega Launcher moves a 50% burn chance", () => {
    const attr = allAbilities[6120].attrs.find(
      a => a instanceof ChanceStatusOnAttackAbAttr,
    ) as ChanceStatusOnAttackAbAttr;
    expect(attr).toBeDefined();
    expect(attr.getEffects()).toEqual([StatusEffect.BURN]);
    expect(attr.getFilter()).toEqual({ flag: MoveFlags.PULSE_MOVE });
    expect(attr.requiresContact()).toBe(false);
  });
});

describe("Gigatriage batch 0 ability behaviour", () => {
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
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyMoveset(MoveId.SPLASH)
      .startingLevel(100);
  });

  it("a level-55 Marowak evolves into Marowraith only (Temporal Skull is a standalone Paradox)", async () => {
    game.override.startingLevel(55);
    await game.classicMode.startBattle(SpeciesId.MAROWAK);
    const ids = game.field
      .getPlayerPokemon()
      .getValidEvolutions()
      .map(e => e.speciesId as number);
    expect(ids).toContain(70106);
    expect(ids).not.toContain(70060);
  });

  it("the random ability roller never offers the stubs", async () => {
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const stubs = [...ER_UNIMPLEMENTED_STUB_ABILITY_IDS];
    const rolled = new Set(rollCuriosityAbilities([], 100_000).map(choice => choice.abilityId));
    expect(rolled.size).toBeGreaterThan(1000);
    for (const id of stubs) {
      expect(rolled.has(id as AbilityId), `stub ${id} offered`).toBe(false);
    }
    expect(rolled.has(6119 as AbilityId)).toBe(true);
  });

  it("Sharp Shooter adds +1 priority to a Mega Launcher move only at full HP", async () => {
    game.override.ability(6121 as AbilityId);
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const feebas = game.field.getPlayerPokemon();
    const priority = (move: MoveId) => {
      const holder = new NumberHolder(0);
      applyAbAttrs("ChangeMovePriorityAbAttr", { pokemon: feebas, move: allMoves[move], priority: holder });
      return holder.value;
    };
    expect(allMoves[MoveId.WATER_PULSE].hasFlag(MoveFlags.PULSE_MOVE)).toBe(true);
    expect(priority(MoveId.WATER_PULSE)).toBe(1);
    expect(priority(MoveId.TACKLE)).toBe(0);
    feebas.hp = feebas.getMaxHp() - 1;
    expect(priority(MoveId.WATER_PULSE)).toBe(0);
  });

  it("Bombardier burns with a Mega Launcher move and not with a plain one", async () => {
    game.override
      .ability(6120 as AbilityId)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyLevel(100)
      .moveset([MoveId.TACKLE, MoveId.WATER_PULSE]);
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const feebas = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    vi.spyOn(feebas, "randBattleSeedInt").mockReturnValue(0);
    game.move.use(MoveId.TACKLE);
    await game.toNextTurn();
    expect(enemy.status?.effect).toBeUndefined();
    game.move.use(MoveId.WATER_PULSE);
    await game.toNextTurn();
    expect(enemy.status?.effect).toBe(StatusEffect.BURN);
  });

  it("Reimburst hits the attacker with a Hyper Beam when a direct attack knocks the holder out", async () => {
    game.override.ability(AbilityId.BALL_FETCH).enemyAbility(6119 as AbilityId);
    await game.classicMode.startBattle(SpeciesId.BLISSEY);
    const magikarp = game.field.getEnemyPokemon();
    const blissey = game.field.getPlayerPokemon();
    magikarp.hp = 5;
    const before = blissey.hp;
    const damage = vi.spyOn(blissey, "damageAndUpdate");
    game.move.use(MoveId.TACKLE);
    await game.phaseInterceptor.to("VictoryPhase");
    expect(magikarp.isFainted()).toBe(true);
    expect(damage.mock.calls.filter(([, options]) => options?.source === magikarp)).toHaveLength(1);
    expect(blissey.hp).toBeLessThan(before);
  });

  it("Reimburst stays quiet when the holder faints to poison after taking a hit earlier in the turn", async () => {
    game.override.ability(AbilityId.BALL_FETCH).enemyAbility(6119 as AbilityId);
    await game.classicMode.startBattle(SpeciesId.BLISSEY);
    const magikarp = game.field.getEnemyPokemon();
    const blissey = game.field.getPlayerPokemon();
    // An earlier foe hit that did not kill is still on record when poison finishes the holder.
    magikarp.turnData.attacksReceived.unshift({
      move: MoveId.TACKLE,
      result: HitResult.EFFECTIVE,
      damage: 1,
      critical: false,
      sourceId: blissey.id,
      sourceBattlerIndex: BattlerIndex.PLAYER,
    });
    const reimburst = allAbilities[6119].attrs.find(a => a instanceof ReimburstAbAttr)!;
    const params = { pokemon: magikarp, attacker: blissey, move: allMoves[MoveId.TACKLE] };
    expect(reimburst.canApply({ ...params, directKo: false })).toBe(false);
    expect(reimburst.canApply({ ...params, directKo: true })).toBe(true);
  });
});
