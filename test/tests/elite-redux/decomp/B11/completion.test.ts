/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B11 completion pass: the twins behind the declaration settings maps (DeclEffect.settings) and the effect retargets. Each twin
// builds what Unpack would build for a shipped attr (its WHEN, its bound condition, the declared block with the settings the map
// gives) and compares it with the live class attr on the same Pokemon: the answer of canApply and what apply does.
import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import { getBinding } from "#data/elite-redux/ability-studio/bindings";
import { readDeclParams } from "#data/elite-redux/ability-studio/build-attr";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import { type DeclModule, effectSettingValues } from "#data/elite-redux/ability-studio/define-decl";
import { compileCompositionRule } from "#data/elite-redux/ability-studio/vocabulary/evaluate/compile-composition";
import { HitResult } from "#enums/hit-result";
import { MoveId } from "#enums/move-id";
import { Stat } from "#enums/stat";
import { WeatherType } from "#enums/weather-type";
import { startWorld } from "#test/tests/elite-redux/decomp/harness/game";
import { type AttrSite, allAttrSites } from "#test/tests/elite-redux/decomp/harness/sites";
import { gridMoves, setWeatherOf } from "#test/tests/elite-redux/decomp/harness/world";
import { NumberHolder } from "#utils/common";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const sitesOf = (className: string): AttrSite[] => allAttrSites().filter(site => site.className === className);
const moduleOf = (className: string): DeclModule => declRegistry.get(className) as DeclModule;

/** The rule Unpack builds for one shipped attr: its WHEN, the bound condition of `slot`, the block with the mapped settings. */
function unpackedRule(site: AttrSite, slot: string): any {
  const module = moduleOf(site.className);
  const effect = module.decl.effect!;
  const { settings, misfits } = effectSettingValues(
    effect,
    readDeclParams(module, site.attr) as Record<string, unknown>,
  );
  expect(misfits, `${site.abilityName} ${site.className}`).toEqual([]);
  const spec = getBinding(site.abilityId, site.attrIndex, slot)?.spec;
  expect(spec, `${site.abilityName} ${site.className} ${slot} is bound to library blocks`).toBeDefined();
  const alwaysTrue =
    typeof spec === "object" && spec !== null && "all" in spec && Array.isArray(spec.all) && spec.all.length === 0;
  return compileCompositionRule({
    key: `twin-${site.abilityId}-${site.attrIndex}`,
    when: { block: module.decl.when },
    ...(alwaysTrue ? {} : { if: [spec as never] }),
    do: [{ block: effect.id, params: settings }],
    chance: 100,
  });
}

describe("B11 completion: the unpacked rules against the classes", () => {
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("change-priority equals PriorityModifierAbAttr: the unpacked rule of every user answers and moves the priority like the class", async () => {
    const { holder } = await startWorld(phaserGame);
    const sites = sitesOf("PriorityModifierAbAttr");
    expect(sites.length).toBe(18);
    // The grid moves plus a move of every type and property the users filter on, an inaccurate move and one that never misses.
    const moves = [
      ...gridMoves(),
      ...[
        MoveId.MACH_PUNCH,
        MoveId.HYPER_VOICE,
        MoveId.GUST,
        MoveId.EMBER,
        MoveId.ICE_BEAM,
        MoveId.THUNDERBOLT,
        MoveId.SHADOW_BALL,
        MoveId.DARK_PULSE,
        MoveId.WATER_GUN,
        MoveId.MOONBLAST,
        MoveId.SPLASH,
        MoveId.TACKLE,
        MoveId.FOCUS_BLAST,
        MoveId.HYDRO_PUMP,
        MoveId.AERIAL_ACE,
      ].map(id => allMoves[id]),
    ];
    const maxHp = holder.getMaxHp();
    let fired = 0;
    for (const site of sites) {
      const attr = site.attr as any;
      const rule = unpackedRule(site, "gate");
      expect(rule.showAbility, `${site.abilityName} banner`).toBe(attr.showAbility);
      for (const hp of [maxHp, maxHp - 1, Math.ceil(maxHp / 2)]) {
        holder.hp = hp;
        for (const move of moves) {
          for (const simulated of [false, true]) {
            const run = (target: any): [boolean, number] => {
              const params = { pokemon: holder, move, simulated, priority: new NumberHolder(0) };
              const ok = target.canApply(params);
              if (ok) {
                target.apply(params);
              }
              return [ok, params.priority.value];
            };
            const theirs = run(attr);
            expect(run(rule), `${site.abilityName} hp ${hp} ${move.name} simulated ${simulated}`).toEqual(theirs);
            fired += theirs[0] ? 1 : 0;
          }
        }
      }
    }
    holder.hp = maxHp;
    // Every user fires on some move, so the equality above is not only "both say no".
    expect(fired).toBeGreaterThan(sites.length);
  });

  it("stat-stage-on-highest equals SelfHighestStatBoostOnSummonAbAttr: the unpacked rule of every user answers and queues the same stat change", async () => {
    const { game, holder } = await startWorld(phaserGame);
    const sites = sitesOf("SelfHighestStatBoostOnSummonAbAttr");
    expect(sites.length).toBe(6);
    const queued: unknown[][] = [];
    vi.spyOn(globalScene.phaseManager, "unshiftNew").mockImplementation(((...args: unknown[]) => {
      queued.push(args);
    }) as never);
    // Each stat on top once, a tie between Attack and Speed, a tie between Sp. Atk and Attack, and all equal.
    const profiles: Partial<Record<number, number>>[] = [
      { [Stat.ATK]: 300 },
      { [Stat.DEF]: 300 },
      { [Stat.SPATK]: 300 },
      { [Stat.SPDEF]: 300 },
      { [Stat.SPD]: 300 },
      { [Stat.ATK]: 200, [Stat.SPD]: 200 },
      { [Stat.SPATK]: 200, [Stat.ATK]: 200 },
      {},
    ];
    const weathers = [
      WeatherType.NONE,
      WeatherType.SUNNY,
      WeatherType.HARSH_SUN,
      WeatherType.RAIN,
      WeatherType.HEAVY_RAIN,
      WeatherType.FOG,
      WeatherType.EERIE_FOG,
      WeatherType.SANDSTORM,
    ];
    const weather = game.scene.arena.weather;
    let fired = 0;
    try {
      for (const site of sites) {
        const attr = site.attr as any;
        const rule = unpackedRule(site, "ctor:1");
        expect(rule.showAbility, `${site.abilityName} banner`).toBe(attr.showAbility);
        for (const weatherType of weathers) {
          setWeatherOf(game, weatherType);
          for (const profile of profiles) {
            vi.spyOn(holder, "getStat").mockImplementation(((stat: number) => profile[stat] ?? 100) as never);
            for (const simulated of [false, true]) {
              const run = (target: any) => {
                queued.length = 0;
                const params = { pokemon: holder, simulated };
                const ok = target.canApply(params);
                if (ok) {
                  target.apply(params);
                }
                return [ok, JSON.stringify(queued)];
              };
              const theirs = run(attr);
              expect(
                run(rule),
                `${site.abilityName} weather ${WeatherType[weatherType]} ${JSON.stringify(profile)} simulated ${simulated}`,
              ).toEqual(theirs);
              fired += queued.length;
            }
          }
        }
      }
    } finally {
      game.scene.arena.weather = weather;
    }
    expect(fired).toBeGreaterThan(sites.length);
  });

  it("stat-stages (me) equals StatChangeOnAttackAbAttr.apply for every Myself user, and a 'The Pokemon I hit' user does not fit", async () => {
    const { holder, foe } = await startWorld(phaserGame);
    const queued: unknown[][] = [];
    vi.spyOn(globalScene.phaseManager, "unshiftNew").mockImplementation(((...args: unknown[]) => {
      queued.push(args);
    }) as never);
    const module = moduleOf("StatChangeOnAttackAbAttr");
    const sites = sitesOf("StatChangeOnAttackAbAttr");
    const myself = sites.filter(site => readDeclParams(module, site.attr).recipient === "Myself");
    const others = sites.filter(site => readDeclParams(module, site.attr).recipient !== "Myself");
    expect(myself.map(site => `${site.abilityId}:${site.attrIndex}`).sort()).toEqual(
      ["5186:8", "5186:9", "5186:10", "5941:9", "5941:10", "5941:11"].sort(),
    );
    for (const site of others) {
      const { misfits } = effectSettingValues(module.decl.effect!, readDeclParams(module, site.attr));
      expect(misfits, `${site.abilityName} attr ${site.attrIndex}`).toHaveLength(1);
    }
    for (const site of myself) {
      const { settings } = effectSettingValues(module.decl.effect!, readDeclParams(module, site.attr));
      expect(settings.target).toBe("me");
      // The block alone, as Unpack's `do`: a rule with no IF, so apply is compared on its own.
      const rule = compileCompositionRule({
        key: "twin",
        when: { block: module.decl.when },
        do: [{ block: "effect.stat-stages", params: settings }],
        chance: 100,
      }) as any;
      for (const simulated of [false, true]) {
        for (const target of [foe, holder, null]) {
          const run = (attr: any) => {
            queued.length = 0;
            attr.apply({
              pokemon: holder,
              opponent: target,
              move: allMoves[MoveId.CLOSE_COMBAT],
              simulated,
              hitResult: HitResult.EFFECTIVE,
              damage: 10,
            });
            return JSON.stringify(queued);
          };
          expect(
            run(rule),
            `${site.abilityName} attr ${site.attrIndex} simulated ${simulated} target ${target?.name}`,
          ).toBe(run(site.attr));
          if (!simulated) {
            expect(queued.length, `${site.abilityName} queues one change`).toBe(1);
          }
        }
      }
    }
  });
});
