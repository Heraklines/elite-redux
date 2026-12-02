/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B02 completion pass: the 49 closures rebound to library atoms, compared with the ORIGINAL closure on the states the shared
// L1 grid never builds (proof matrix: a direct test where the grid has no state that separates the answers):
//   - the Tera rules of anyTypeMoveConversionCondition (Terastallized, Tera type Stellar, Terapagos, Tera Blast, Tera Starstorm)
//     and of "the move's type is one of mine" (Color Spectrum);
//   - the two-decimal HP ratio of getHpRatio() at every HP of several max HP values (Blaze family, Vengeance family);
//   - a switched-off weather, Reap and Sow, a Clueless field (Nika, Flourish, Jungle Fever, Propeller Tail);
//   - a target that switched in this turn or no target at all (Stakeout, Overwatch), the turn markers of Gunman;
//   - the printed contact flag over every move (Big Pecks family, World Serpent).
// Each case is the pair bindingCases builds (the original closure and the compiled spec through the same adapter the rebuild
// uses), and each case must answer TRUE at least once so that an all-false comparison cannot pass.
import { allMoves } from "#data/data-lists";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import { TerrainType } from "#data/terrain";
import { Weather } from "#data/weather";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { WeatherType } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import { scaleTimeout } from "#test/constants";
import { type BindingCase, bindingCases } from "#test/tests/elite-redux/decomp/harness/differential";
import { startWorld } from "#test/tests/elite-redux/decomp/harness/game";
import { allAttrSites } from "#test/tests/elite-redux/decomp/harness/sites";
import { setTerrainOf, setWeatherOf, type World } from "#test/tests/elite-redux/decomp/harness/world";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

type Key = `${number}:${number}`;

const ANY_TYPE_SITES: readonly Key[] = [
  // MoveTypeChangeAbAttr ctor:1
  "96:0",
  "174:0",
  "182:0",
  "184:0",
  "206:0",
  "5152:1",
  "5954:0",
  "6019:0",
  "20005:2",
  "20006:2",
  "20007:0",
  "204:0",
  "20015:1",
  // MovePowerBoostAbAttr ctor:0
  "174:1",
  "182:1",
  "184:1",
  "206:1",
  "5152:2",
  "5954:1",
  "6019:1",
  "20005:3",
  "20006:3",
  "20007:1",
  // Color Spectrum (move type is one of mine, Tera included)
  "5403:0",
];
const HP_SITES: readonly Key[] = ["65:0", "66:0", "67:0", "68:0", "5672:0", "5014:1", "5037:1", "5283:2"];
const FIELD_SITES: readonly Key[] = ["5200:1", "5310:0", "5728:0", "239:1"];
const SWITCH_SITES: readonly Key[] = ["198:0", "5429:0"];
const MARKER_SITES: readonly Key[] = ["5481:2"];
const CONTACT_SITES: readonly Key[] = [
  "145:0",
  "181:0",
  "5122:1",
  "5399:0",
  "5621:0",
  "5633:0",
  "5704:0",
  "5726:0",
  "5550:0",
  "5933:2",
];

/** The rebound ctor slots of the listed sites (MoveTypeChange ctor:1, MovePowerBoost ctor:0, LowHp and StatMultiplier ctor:2). */
function casesOf(keys: readonly Key[]): BindingCase[] {
  const wanted = new Set<string>(keys);
  const sites = allAttrSites().filter(site => wanted.has(`${site.abilityId}:${site.attrIndex}`));
  const { cases, problems } = bindingCases(sites, declRegistry);
  expect(problems).toEqual([]);
  // one case per site: none of these attrs has a second bound ctor slot
  expect(cases.map(c => `${c.site.abilityId}:${c.site.attrIndex}`).sort()).toEqual([...keys].sort());
  return cases;
}

const movesOf = (ids: readonly MoveId[]): Move[] => ids.map(id => allMoves[id]);

/** Compares every case over every move in the current state; returns the mismatch lines and counts the TRUE answers. */
function compareNow(
  world: World,
  cases: readonly BindingCase[],
  moves: readonly Move[],
  label: string,
  trueSeen: Map<string, number>,
  target: Pokemon | null = world.foe,
): string[] {
  const mismatches: string[] = [];
  for (const testCase of cases) {
    for (const move of moves) {
      const original = (testCase.original as unknown as (...a: unknown[]) => boolean)(world.holder, target, move);
      const library = (testCase.library as unknown as (...a: unknown[]) => boolean)(world.holder, target, move);
      const name = `${testCase.site.abilityName} ${testCase.site.abilityId}:${testCase.site.attrIndex}`;
      if (original !== library) {
        mismatches.push(`${name} | ${label} | ${move.name}: original ${original}, library ${library}`);
      }
      if (original) {
        trueSeen.set(name, (trueSeen.get(name) ?? 0) + 1);
      }
    }
  }
  return mismatches;
}

function expectEveryCaseTrue(cases: readonly BindingCase[], trueSeen: Map<string, number>): void {
  for (const testCase of cases) {
    const name = `${testCase.site.abilityName} ${testCase.site.abilityId}:${testCase.site.attrIndex}`;
    expect(trueSeen.get(name) ?? 0, `${name}: the TRUE side must occur`).toBeGreaterThan(0);
  }
}

describe("B02 completion pass: rebound closures on the states the L1 grid does not build", () => {
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it(
    "anyTypeMoveConversionCondition and Color Spectrum: Terastallized or not, Stellar or not, Terapagos or not, over Tera Blast, Tera Starstorm, fixed-type and plain moves",
    async () => {
      const world = await startWorld(phaserGame);
      const cases = casesOf(ANY_TYPE_SITES);
      const moves = movesOf([
        MoveId.TERA_BLAST,
        MoveId.TERA_STARSTORM,
        MoveId.WEATHER_BALL,
        MoveId.JUDGMENT,
        MoveId.HIDDEN_POWER,
        MoveId.TACKLE,
        MoveId.HYPER_VOICE,
        MoveId.BOOMBURST,
        MoveId.EMBER,
        MoveId.WATER_GUN,
        MoveId.MOONBLAST,
      ]);
      const { holder } = world;
      const trueSeen = new Map<string, number>();
      const mismatches: string[] = [];
      for (const tera of [false, true]) {
        for (const teraType of [PokemonType.STELLAR, PokemonType.FIRE, PokemonType.NORMAL]) {
          for (const terapagos of [false, true]) {
            holder.isTerastallized = tera;
            const teraSpy = vi.spyOn(holder, "getTeraType").mockReturnValue(teraType);
            const speciesSpy = vi
              .spyOn(holder, "hasSpecies")
              .mockImplementation(((species: SpeciesId) => terapagos && species === SpeciesId.TERAPAGOS) as never);
            mismatches.push(
              ...compareNow(
                world,
                cases,
                moves,
                `tera ${tera} type ${PokemonType[teraType]} terapagos ${terapagos}`,
                trueSeen,
              ),
            );
            teraSpy.mockRestore();
            speciesSpy.mockRestore();
          }
        }
      }
      holder.isTerastallized = false;
      expect(mismatches.slice(0, 10)).toEqual([]);
      expectEveryCaseTrue(cases, trueSeen);
    },
    scaleTimeout(300000),
  );

  it(
    "the two-decimal HP ratio: every HP of 100, 101, 297, 300 and 1000 max HP (Blaze family, Vengeance family)",
    async () => {
      const world = await startWorld(phaserGame);
      const cases = casesOf(HP_SITES);
      const moves = movesOf([MoveId.SHADOW_BALL, MoveId.EARTHQUAKE, MoveId.EMBER, MoveId.TACKLE]);
      const { holder } = world;
      const naturalMaxHp = holder.stats[Stat.HP];
      const trueSeen = new Map<string, number>();
      const mismatches: string[] = [];
      for (const maxHp of [100, 101, 297, 300, 1000]) {
        holder.stats[Stat.HP] = maxHp;
        for (let hp = 1; hp <= maxHp; hp++) {
          holder.hp = hp;
          mismatches.push(...compareNow(world, cases, moves, `hp ${hp}/${maxHp}`, trueSeen));
        }
      }
      holder.stats[Stat.HP] = naturalMaxHp;
      holder.hp = naturalMaxHp;
      expect(mismatches.slice(0, 10)).toEqual([]);
      expectEveryCaseTrue(cases, trueSeen);
    },
    scaleTimeout(300000),
  );

  it(
    "weather and terrain: every weather, switched off or not, every terrain, Clueless or not, Reap and Sow or not (Nika, Flourish, Jungle Fever, Propeller Tail)",
    async () => {
      const world = await startWorld(phaserGame);
      const cases = casesOf(FIELD_SITES);
      const moves = movesOf([MoveId.WATER_GUN, MoveId.VINE_WHIP, MoveId.EMBER, MoveId.TACKLE]);
      const weathers = Object.values(WeatherType).filter((value): value is WeatherType => typeof value === "number");
      const terrains = Object.values(TerrainType).filter((value): value is TerrainType => typeof value === "number");
      const trueSeen = new Map<string, number>();
      const mismatches: string[] = [];
      for (const weather of weathers) {
        for (const terrain of terrains) {
          for (const suppressed of [false, true]) {
            for (const clueless of [false, true]) {
              setWeatherOf(world.game, weather);
              setTerrainOf(world.game, terrain);
              const off = vi.spyOn(Weather.prototype, "isEffectSuppressed").mockReturnValue(suppressed);
              const hidden = vi.spyOn(world.game.scene.arena, "isFieldEffectSuppressed").mockReturnValue(clueless);
              mismatches.push(
                ...compareNow(
                  world,
                  cases,
                  moves,
                  `weather ${WeatherType[weather]} suppressed ${suppressed}, terrain ${terrain} Clueless ${clueless}`,
                  trueSeen,
                ),
              );
              off.mockRestore();
              hidden.mockRestore();
            }
          }
        }
      }
      setWeatherOf(world.game, WeatherType.NONE);
      setTerrainOf(world.game, TerrainType.NONE);
      expect(mismatches.slice(0, 10)).toEqual([]);
      expectEveryCaseTrue(cases, trueSeen);
    },
    scaleTimeout(300000),
  );

  it(
    "a target that switched in this turn, one that did not, no target (Stakeout, Overwatch); Gunman's turn markers",
    async () => {
      const world = await startWorld(phaserGame);
      const moves = movesOf([MoveId.TACKLE, MoveId.EMBER, MoveId.HYPER_VOICE]);
      const switchCases = casesOf(SWITCH_SITES);
      const trueSeen = new Map<string, number>();
      const mismatches: string[] = [];
      for (const switched of [false, true]) {
        world.foe.turnData.switchedInThisTurn = switched;
        mismatches.push(...compareNow(world, switchCases, moves, `foe switched in ${switched}`, trueSeen));
        mismatches.push(...compareNow(world, switchCases, moves, "no target", trueSeen, null));
      }
      world.foe.turnData.switchedInThisTurn = false;
      const markerCases = casesOf(MARKER_SITES);
      const markers = world.holder.turnData.erAbilityProvenance;
      for (const list of [
        [],
        ["quick-draw:proc"],
        ["quick-claw:proc"],
        ["quick-draw:proc", "quick-claw:proc"],
        ["quick-draw"],
        ["quick-draw:proc:extra"],
        ["other"],
      ]) {
        markers.length = 0;
        markers.push(...list);
        mismatches.push(...compareNow(world, markerCases, moves, `markers ${JSON.stringify(list)}`, trueSeen));
      }
      markers.length = 0;
      expect(mismatches.slice(0, 10)).toEqual([]);
      expectEveryCaseTrue([...switchCases, ...markerCases], trueSeen);
    },
    scaleTimeout(300000),
  );

  it(
    "the printed contact flag: every move of the game (Big Pecks family, World Serpent, First Serpent)",
    async () => {
      const world = await startWorld(phaserGame);
      const cases = casesOf(CONTACT_SITES);
      const moves = allMoves.filter((move): move is Move => move !== undefined && move.id !== MoveId.NONE);
      expect(moves.some(move => move.hasFlag(MoveFlags.MAKES_CONTACT))).toBe(true);
      const trueSeen = new Map<string, number>();
      const mismatches = compareNow(world, cases, moves, "every move", trueSeen);
      expect(mismatches.slice(0, 10)).toEqual([]);
      expectEveryCaseTrue(cases, trueSeen);
    },
    scaleTimeout(300000),
  );
});
