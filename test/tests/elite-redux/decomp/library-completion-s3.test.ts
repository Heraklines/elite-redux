/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Completion pass S3 (requests/completion/PLAN.md section 2): the atoms hit.credited-knock-out and time.previewing,
// the `who` setting of stat.is-highest and `who: first-active-ally`. Each is compared with the class gate it replaces,
// on the same input, over the boundaries of that gate.
import { SpeedBoostAbAttr } from "#abilities/ab-attrs";
import { allMoves } from "#data/data-lists";
import { SynchronizedCurrentHealAbAttr } from "#data/elite-redux/abilities/plusle-minun";
import {
  compileCondition,
  compileConditionBlock,
} from "#data/elite-redux/ability-studio/vocabulary/evaluate/conditions";
import { frameFromAttrParams } from "#data/elite-redux/ability-studio/vocabulary/evaluate/frame";
import { evaluateGuard } from "#data/elite-redux/ability-studio/vocabulary/evaluate/guards";
import {
  AllyHigherStatMultiplierAbAttr,
  HigherStatMultiplierAbAttr,
} from "#data/elite-redux/ability-upgrades/attrs/requested-combat-riders";
import { StatTriggerOnKoAbAttr } from "#data/elite-redux/archetypes/stat-trigger-on-event";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { Stat } from "#enums/stat";
import { describe, expect, it } from "vitest";

type FakeMon = Record<string, unknown>;

const atom = (block: string, params: Record<string, string | number | boolean> = {}) =>
  compileConditionBlock({ block, params });

describe("S3: hit.credited-knock-out", () => {
  it("is StatTriggerOnKoAbAttr.gate (with the not-self clause) and the guard credited-with-the-knock-out", () => {
    const attr = new StatTriggerOnKoAbAttr({ stats: [{ stat: Stat.ATK, stages: 1 }] } as never);
    // The Chilling Neigh spec of work/B12.md: not my own faint, and I was credited.
    const spec = compileCondition({
      all: [{ not: { block: "side.is", params: { kind: "self" } } }, { block: "hit.credited-knock-out" }],
    });
    const credited = atom("hit.credited-knock-out");
    const holder: FakeMon = { id: 7, isPlayer: () => true, turnData: { attacksReceived: [{ sourceId: 7 }] } };
    const victims: [string, FakeMon][] = [
      ["last hit by me", { id: 2, isPlayer: () => false, turnData: { attacksReceived: [{ sourceId: 7 }] } }],
      [
        "last hit by another",
        { id: 2, isPlayer: () => false, turnData: { attacksReceived: [{ sourceId: 3 }, { sourceId: 7 }] } },
      ],
      ["never hit", { id: 2, isPlayer: () => false, turnData: { attacksReceived: [] } }],
      ["no turn data", { id: 2, isPlayer: () => false }],
      ["myself", holder],
    ];
    for (const [label, victim] of victims) {
      const params = { pokemon: holder, victim, simulated: false } as never;
      const frame = frameFromAttrParams("event.on-ko", params);
      expect(spec(frame), label).toBe(attr.gate(params));
      expect(credited(frame), label).toBe(evaluateGuard("credited-with-the-knock-out", frame));
    }
  });
});

describe("S3: time.previewing", () => {
  it("is frame.simulated, and with the turnData atoms it is SpeedBoostAbAttr.gate", () => {
    const attr = new SpeedBoostAbAttr();
    // The Speed Boost spec of work/B06.md.
    const spec = compileCondition({
      any: [
        { block: "time.previewing" },
        {
          all: [
            { not: { block: "time.switched-in-this-turn", params: { who: "holder" } } },
            { not: { block: "time.failed-run-away", params: { who: "holder" } } },
          ],
        },
      ],
    });
    for (const simulated of [false, true]) {
      for (const switchedInThisTurn of [false, true]) {
        for (const failedRunAway of [false, true]) {
          const params = { pokemon: { turnData: { switchedInThisTurn, failedRunAway } }, simulated } as never;
          const frame = frameFromAttrParams("event.end-of-turn", params);
          const label = JSON.stringify({ simulated, switchedInThisTurn, failedRunAway });
          expect(atom("time.previewing")(frame), label).toBe(simulated);
          expect(spec(frame), label).toBe(attr.gate(params));
        }
      }
    }
  });
});

describe("S3: stat.is-highest who", () => {
  const statsOf = (atk: number, spAtk: number): FakeMon => ({
    getStat: (stat: number) => (stat === Stat.ATK ? atk : spAtk),
  });
  const PAIRS = [
    [100, 99],
    [100, 100],
    [100, 101],
  ] as const;

  it("who holder (the default) is HigherStatMultiplierAbAttr.gate, as before", () => {
    const attr = new HigherStatMultiplierAbAttr([Stat.ATK, Stat.SPATK] as never, 1.5);
    const byDefault = atom("stat.is-highest", { stats: "Attack, Sp. Atk" });
    const explicit = atom("stat.is-highest", { who: "holder", stats: "Attack, Sp. Atk" });
    for (const [atk, spAtk] of PAIRS) {
      for (const stat of [Stat.ATK, Stat.SPATK, Stat.DEF]) {
        const params = { pokemon: statsOf(atk, spAtk), stat } as never;
        const frame = frameFromAttrParams("calc.stat-value", params);
        expect(byDefault(frame), `${atk}/${spAtk} ${Stat[stat]}`).toBe(attr.gate(params));
        expect(explicit(frame)).toBe(attr.gate(params));
      }
    }
  });

  it("who other is AllyHigherStatMultiplierAbAttr.gate: the receiving ally's stats, never the holder's", () => {
    const attr = new AllyHigherStatMultiplierAbAttr([Stat.ATK, Stat.SPATK] as never, 1.5);
    const check = atom("stat.is-highest", { who: "other", stats: "Attack, Sp. Atk" });
    for (const [atk, spAtk] of PAIRS) {
      for (const stat of [Stat.ATK, Stat.SPATK]) {
        // The holder's stats point the other way, so reading the holder would answer differently.
        const target = statsOf(atk, spAtk);
        const params = { pokemon: statsOf(spAtk, atk), target, stat } as never;
        const frame = frameFromAttrParams("calc.stat-value", params);
        expect(frame.other).toBe(target);
        expect(check(frame), `${atk}/${spAtk} ${Stat[stat]}`).toBe(attr.gate(params));
      }
    }
    // No receiving Pokemon: no answer.
    expect(check({ holder: statsOf(1, 2) as never, stat: Stat.ATK, simulated: false })).toBe(false);
  });
});

describe("S3: who first-active-ally", () => {
  it("is SynchronizedCurrentHealAbAttr.gate's active ally, also when the first ally is not active", () => {
    const attr = new SynchronizedCurrentHealAbAttr();
    // The Synchronized Current spec of work/B14.md.
    const spec = compileCondition({
      all: [
        { block: "party.any-ally-active" },
        { not: { block: "time.attacked-this-turn", params: { who: "holder" } } },
        { not: { block: "time.attacked-this-turn", params: { who: "first-active-ally" } } },
      ],
    });
    const attackMove = allMoves.find(m => m.category !== MoveCategory.STATUS && m.id !== MoveId.NONE)!.id;
    const statusMove = allMoves.find(m => m.category === MoveCategory.STATUS && m.id !== MoveId.NONE)!.id;
    const ally = (active: boolean, move: number | undefined): FakeMon => ({
      isActive: () => active,
      turnData: { acted: move !== undefined },
      getLastXMoves: () => (move === undefined ? [] : [{ move }]),
    });
    const moves = [undefined, attackMove, statusMove];
    for (const holderMove of moves) {
      for (const firstActive of [false, true]) {
        for (const firstMove of moves) {
          for (const secondMove of moves) {
            const allies = [ally(firstActive, firstMove), ally(true, secondMove)];
            const holder: FakeMon = {
              ...ally(true, holderMove),
              getAllies: () => allies,
              // frame.ally (`getAlly`) is always the first ally; first-active-ally must not read it.
              getAlly: () => allies[0],
            };
            const params = { pokemon: holder, simulated: false } as never;
            const frame = frameFromAttrParams("event.end-of-turn", params);
            const label = JSON.stringify({ holderMove, firstActive, firstMove, secondMove });
            expect(spec(frame), label).toBe(attr.gate(params));
          }
        }
      }
    }
    // Singles: no ally at all.
    const alone = { ...ally(true, undefined), getAllies: () => [] } as FakeMon;
    expect(
      atom("time.attacked-this-turn", { who: "first-active-ally" })({ holder: alone as never, simulated: false }),
    ).toBe(false);
  });
});
