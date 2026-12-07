/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { allMoves } from "#data/data-lists";
import { EFFECT_REGISTRY } from "#data/elite-redux/ability-studio/vocabulary/effects";
import {
  compileComposition,
  compileCompositionRule,
} from "#data/elite-redux/ability-studio/vocabulary/evaluate/compile-composition";
import { validateComposition } from "#data/elite-redux/ability-studio/vocabulary/validate-composition";
import { WHEN_REGISTRY } from "#data/elite-redux/ability-studio/vocabulary/when-registry";
import { HitResult } from "#enums/hit-result";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { BooleanHolder, NumberHolder } from "#utils/common";
import { describe, expect, it, vi } from "vitest";

function mockPokemon(
  opts: {
    id?: number;
    hp?: number;
    maxHp?: number;
    status?: StatusEffect | null;
    types?: PokemonType[];
    isPlayer?: boolean;
  } = {},
) {
  const maxHp = opts.maxHp ?? 100;
  let curHp = opts.hp ?? maxHp;
  const types = opts.types ?? [PokemonType.NORMAL];
  const healed: number[] = [];
  const damaged: number[] = [];
  const mon: Record<string, unknown> = {
    id: opts.id ?? 1,
    get hp() {
      return curHp;
    },
    set hp(v: number) {
      curHp = v;
    },
    getMaxHp: () => maxHp,
    isFullHp: () => curHp >= maxHp,
    getHpRatio: () => curHp / maxHp,
    isFainted: () => curHp <= 0,
    isPlayer: () => opts.isPlayer ?? true,
    status: opts.status ? { effect: opts.status } : null,
    getTypes: () => [...types],
    isOfType: (t: PokemonType) => types.includes(t) || (mon.summonData as { addedType?: PokemonType }).addedType === t,
    getMoveType: (move: { type: PokemonType }) => move.type,
    getMoveCategory: (_target: unknown, move: { category: number }) => move.category,
    getAlly: () => undefined,
    getAllies: () => [],
    getOpponents: () => [],
    isGrounded: () => true,
    hasAbility: () => false,
    hasAbilityWithAttr: () => false,
    getTag: () => undefined,
    randBattleSeedInt: () => 0,
    summonData: { types: [...types], erAbilityProvenance: [] as string[] },
    battleData: { erAbilityProvenance: [] as string[] },
    turnData: { erAbilityProvenance: [] as string[], attacksReceived: [] as unknown[] },
    heal: (amt: number) => {
      healed.push(amt);
      curHp = Math.min(maxHp, curHp + amt);
      return amt;
    },
    damageAndUpdate: (amt: number) => {
      damaged.push(amt);
      curHp = Math.max(0, curHp - amt);
      return amt;
    },
    updateInfo: vi.fn(),
    _healed: healed,
    _damaged: damaged,
  };
  return mon;
}

describe("V2 generalized composition engine: real battle-hook execution", () => {
  it("compiles a carrier with matching dispatch class identity for every composable WHEN", () => {
    const composable = WHEN_REGISTRY.filter(w => w.composable === true);
    expect(composable.length).toBeGreaterThanOrEqual(85);
    for (const when of composable) {
      const fitting = EFFECT_REGISTRY.find(
        e =>
          e.implemented
          && e.kind === when.kind
          && (when.kind === "event" || e.modifies === when.modifies)
          && e.requires.every(slot => when.provides.includes(slot)),
      );
      expect(fitting, `no fitting implemented effect for ${when.id}`).toBeDefined();
      const rule = {
        key: `smoke-${when.id.replace(/[^a-z0-9]+/g, "-")}`,
        when: { block: when.id },
        if: [],
        do: [{ block: fitting!.id }],
        chance: 100,
      };
      expect(validateComposition([rule]), when.id).toEqual([]);
      const attr = compileCompositionRule(rule);
      expect(attr.constructor.name, when.id).toBe(when.dispatchKey);
    }
  });

  it("executes survive-lethal-hit (Sturdy) and cap-damage on calc.damage-taken", () => {
    const [sturdy, cap] = compileComposition([
      {
        key: "sturdy",
        when: { block: "calc.damage-taken" },
        if: [{ block: "hp.full", params: { who: "holder" } }],
        do: [{ block: "effect.survive-lethal-hit" }],
        chance: 100,
      },
      {
        key: "cap-35",
        when: { block: "calc.damage-taken" },
        if: [],
        do: [{ block: "effect.cap-damage", params: { maxPct: 35 } }],
        chance: 100,
      },
    ]);

    const fullMon = mockPokemon({ hp: 100, maxHp: 100 });
    const lethal = new NumberHolder(140);
    const paramsFull = {
      pokemon: fullMon,
      opponent: mockPokemon(),
      move: allMoves[MoveId.TACKLE],
      damage: lethal,
      simulated: false,
    };
    expect(sturdy.canApply(paramsFull as never)).toBe(true);
    sturdy.apply(paramsFull as never);
    expect(lethal.value).toBe(99);

    const chippedMon = mockPokemon({ hp: 80, maxHp: 100 });
    const lethal2 = new NumberHolder(140);
    const paramsChipped = {
      pokemon: chippedMon,
      opponent: mockPokemon(),
      move: allMoves[MoveId.TACKLE],
      damage: lethal2,
      simulated: false,
    };
    expect(sturdy.canApply(paramsChipped as never)).toBe(false);
    expect(lethal2.value).toBe(140);

    const bigHit = new NumberHolder(120);
    const paramsCap = {
      pokemon: fullMon,
      opponent: mockPokemon(),
      move: allMoves[MoveId.TACKLE],
      damage: bigHit,
      simulated: false,
    };
    expect(cap.canApply(paramsCap as never)).toBe(true);
    cap.apply(paramsCap as never);
    expect(bigHit.value).toBe(35);
  });

  it("executes conditional always-hit (with opponent status check), force-crit, and block-crit", () => {
    const [neverMissBurned, critStatused, blockCrit] = compileComposition([
      {
        key: "never-miss-statused",
        when: { block: "calc.accuracy" },
        if: [{ block: "status.has-any", params: { who: "other" } }],
        do: [{ block: "effect.always-hit" }],
        chance: 100,
      },
      {
        key: "force-crit-statused",
        when: { block: "calc.crit-roll" },
        if: [{ block: "status.has-any", params: { who: "other" } }],
        do: [{ block: "effect.force-crit" }],
        chance: 100,
      },
      {
        key: "block-crit",
        when: { block: "cancel.crit" },
        if: [],
        do: [{ block: "effect.block-crit" }],
        chance: 100,
      },
    ]);

    const holder = mockPokemon();
    const burnedFoe = mockPokemon({ status: StatusEffect.BURN });
    const healthyFoe = mockPokemon({ status: null });

    const acc1 = new NumberHolder(70);
    const pAcc1 = {
      pokemon: holder,
      opponent: burnedFoe,
      move: allMoves[MoveId.FOCUS_BLAST],
      accuracy: acc1,
      simulated: false,
    };
    expect(neverMissBurned.canApply(pAcc1 as never)).toBe(true);
    neverMissBurned.apply(pAcc1 as never);
    expect(acc1.value).toBe(-1);

    const acc2 = new NumberHolder(70);
    const pAcc2 = {
      pokemon: holder,
      opponent: healthyFoe,
      move: allMoves[MoveId.FOCUS_BLAST],
      accuracy: acc2,
      simulated: false,
    };
    expect(neverMissBurned.canApply(pAcc2 as never)).toBe(false);
    expect(acc2.value).toBe(70);

    const crit = new BooleanHolder(false);
    const pCrit = { pokemon: holder, opponent: burnedFoe, move: allMoves[MoveId.TACKLE], isCritical: crit };
    expect(critStatused.canApply(pCrit as never)).toBe(true);
    critStatused.apply(pCrit as never);
    expect(crit.value).toBe(true);

    const blocked = new BooleanHolder(false);
    const pBlock = { pokemon: holder, blockCrit: blocked };
    expect(blockCrit.canApply(pBlock as never)).toBe(true);
    blockCrit.apply(pBlock as never);
    expect(blocked.value).toBe(true);
  });

  it("executes move-filtered bypass-protections (Ghost/Dark Infiltrator) and conditional STAB", () => {
    const [ghostDarkInfiltrate, iceStab, boostStab] = compileComposition([
      {
        key: "ghost-dark-infiltrate",
        when: { block: "cancel.infiltrate" },
        if: [
          {
            any: [
              { block: "move.type", params: { type: "GHOST" } },
              { block: "move.type", params: { type: "DARK" } },
            ],
          },
        ],
        do: [{ block: "effect.bypass-protections" }],
        chance: 100,
      },
      {
        key: "ice-stab",
        when: { block: "calc.stab" },
        if: [{ block: "move.type", params: { type: "ICE" } }],
        do: [{ block: "effect.grant-stab", params: { multiplier: 1.5 } }],
        chance: 100,
      },
      {
        key: "adaptability-bonus",
        when: { block: "calc.stab" },
        if: [{ block: "move.type", params: { type: "ICE" } }],
        do: [{ block: "effect.add-stab-bonus", params: { bonus: 0.5 } }],
        chance: 100,
      },
    ]);

    const holder = mockPokemon();
    const foe = mockPokemon();

    const bpGhost = new BooleanHolder(false);
    const pGhost = {
      pokemon: holder,
      opponent: foe,
      move: allMoves[MoveId.SHADOW_BALL],
      bypassed: bpGhost,
      simulated: false,
    };
    expect(ghostDarkInfiltrate.canApply(pGhost as never)).toBe(true);
    ghostDarkInfiltrate.apply(pGhost as never);
    expect(bpGhost.value).toBe(true);

    const bpDark = new BooleanHolder(false);
    const pDark = {
      pokemon: holder,
      opponent: foe,
      move: allMoves[MoveId.DARK_PULSE],
      bypassed: bpDark,
      simulated: false,
    };
    expect(ghostDarkInfiltrate.canApply(pDark as never)).toBe(true);
    ghostDarkInfiltrate.apply(pDark as never);
    expect(bpDark.value).toBe(true);

    const bpElec = new BooleanHolder(false);
    const pElec = {
      pokemon: holder,
      opponent: foe,
      move: allMoves[MoveId.THUNDERBOLT],
      bypassed: bpElec,
      simulated: false,
    };
    expect(ghostDarkInfiltrate.canApply(pElec as never)).toBe(false);
    expect(bpElec.value).toBe(false);

    const stabIce = new NumberHolder(1);
    const pStabIce = {
      pokemon: holder,
      opponent: foe,
      move: allMoves[MoveId.ICE_BEAM],
      multiplier: stabIce,
      simulated: false,
    };
    expect(iceStab.canApply(pStabIce as never)).toBe(true);
    iceStab.apply(pStabIce as never);
    expect(stabIce.value).toBe(1.5);
    boostStab.apply(pStabIce as never);
    expect(stabIce.value).toBe(2);

    const stabFire = new NumberHolder(1);
    const pStabFire = {
      pokemon: holder,
      opponent: foe,
      move: allMoves[MoveId.FLAMETHROWER],
      multiplier: stabFire,
      simulated: false,
    };
    expect(iceStab.canApply(pStabFire as never)).toBe(false);
  });

  it("executes Galvanize (move type + power), Simple/Contrary, Unaware, StatMultiplier, Crit/EffectChance, Priority, StatusDuration, Trap, and Cancel checks", () => {
    const attrs = compileComposition([
      {
        key: "normal-to-electric",
        when: { block: "calc.move-type" },
        if: [{ block: "move.type", params: { type: "NORMAL" } }],
        do: [{ block: "effect.change-move-type", params: { type: "ELECTRIC" } }],
        chance: 100,
      },
      {
        key: "power-boost",
        when: { block: "calc.move-power" },
        if: [{ block: "move.type", params: { type: "ELECTRIC" } }],
        do: [{ block: "effect.multiply-power", params: { multiplier: 1.2 } }],
        chance: 100,
      },
      {
        key: "simple",
        when: { block: "calc.stage-change-amount" },
        if: [],
        do: [{ block: "effect.multiply-stat-changes", params: { multiplier: 2 } }],
        chance: 100,
      },
      {
        key: "unaware",
        when: { block: "calc.ignore-stat-stages" },
        if: [],
        do: [{ block: "effect.ignore-stat-changes" }],
        chance: 100,
      },
      {
        key: "huge-power",
        when: { block: "calc.stat-value" },
        if: [],
        do: [{ block: "effect.multiply-stat", params: { stat: "ATK", multiplier: 2 } }],
        chance: 100,
      },
      {
        key: "foe-aura",
        when: { block: "calc.foe-stat-value" },
        if: [],
        do: [{ block: "effect.multiply-stat", params: { stat: "DEF", multiplier: 0.75 } }],
        chance: 100,
      },
      {
        key: "crit-stage",
        when: { block: "calc.crit-stage" },
        if: [],
        do: [{ block: "effect.raise-crit-stage", params: { stages: 1 } }],
        chance: 100,
      },
      {
        key: "crit-mult",
        when: { block: "calc.crit-multiplier" },
        if: [],
        do: [{ block: "effect.multiply-crit-damage", params: { multiplier: 1.5 } }],
        chance: 100,
      },
      {
        key: "serene-grace",
        when: { block: "calc.effect-chance" },
        if: [],
        do: [{ block: "effect.multiply-effect-chance", params: { multiplier: 2 } }],
        chance: 100,
      },
      {
        key: "shield-dust",
        when: { block: "calc.incoming-effect-chance" },
        if: [],
        do: [{ block: "effect.ignore-secondary-effects" }],
        chance: 100,
      },
      {
        key: "early-bird",
        when: { block: "calc.status-duration" },
        if: [],
        do: [{ block: "effect.change-status-duration", params: { turns: 1 } }],
        chance: 100,
      },
      {
        key: "priority-fire",
        when: { block: "calc.priority" },
        if: [{ block: "move.type", params: { type: "FIRE" } }],
        do: [{ block: "effect.change-priority", params: { amount: 1 } }],
        chance: 100,
      },
      {
        key: "magic-guard",
        when: { block: "cancel.indirect-damage" },
        if: [],
        do: [{ block: "effect.negate" }],
        chance: 100,
      },
      {
        key: "ohko-immune",
        when: { block: "cancel.one-hit-ko" },
        if: [],
        do: [{ block: "effect.negate" }],
        chance: 100,
      },
    ]);

    const holder = mockPokemon();
    const foe = mockPokemon();

    // Move type conversion
    const mt = new NumberHolder(PokemonType.NORMAL);
    attrs[0].apply({ pokemon: holder, opponent: foe, move: allMoves[MoveId.TACKLE], moveType: mt } as never);
    expect(mt.value).toBe(PokemonType.ELECTRIC);

    // Move power boost
    const pwr = new NumberHolder(100);
    attrs[1].apply({
      pokemon: holder,
      opponent: foe,
      move: allMoves[MoveId.THUNDERBOLT],
      power: pwr,
      simulated: false,
    } as never);
    expect(pwr.value).toBe(120);

    // Simple 2x stages
    const stages = new NumberHolder(1);
    attrs[2].apply({ pokemon: holder, numStages: stages } as never);
    expect(stages.value).toBe(2);

    // Unaware
    const ignored = new BooleanHolder(false);
    attrs[3].apply({ pokemon: holder, opponent: foe, stat: Stat.ATK, ignored } as never);
    expect(ignored.value).toBe(true);

    // Huge Power (ATK doubled, DEF skipped)
    const atkVal = new NumberHolder(100);
    const pAtk = { pokemon: holder, stat: Stat.ATK, statVal: atkVal };
    expect(attrs[4].canApply(pAtk as never)).toBe(true);
    attrs[4].apply(pAtk as never);
    expect(atkVal.value).toBe(200);
    expect(attrs[4].canApply({ pokemon: holder, stat: Stat.DEF, statVal: new NumberHolder(100) } as never)).toBe(false);

    // Foe aura sets both statVal and hasApplied
    const foeDef = new NumberHolder(100);
    const hasApplied = new BooleanHolder(false);
    attrs[5].apply({ pokemon: holder, opponent: foe, stat: Stat.DEF, statVal: foeDef, hasApplied } as never);
    expect(foeDef.value).toBe(75);
    expect(hasApplied.value).toBe(true);

    // Crit stage + crit mult
    const cs = new NumberHolder(0);
    attrs[6].apply({ pokemon: holder, critStage: cs } as never);
    expect(cs.value).toBe(1);
    const cm = new NumberHolder(1.5);
    expect(attrs[7].canApply({ pokemon: holder, critMult: cm, simulated: false } as never)).toBe(true);
    attrs[7].apply({ pokemon: holder, critMult: cm, simulated: false } as never);
    expect(cm.value).toBe(2.25);

    // Serene Grace + Shield Dust
    const effCh = new NumberHolder(30);
    attrs[8].apply({ pokemon: holder, move: allMoves[MoveId.FLAMETHROWER], chance: effCh } as never);
    expect(effCh.value).toBe(60);
    attrs[9].apply({ pokemon: holder, move: allMoves[MoveId.FLAMETHROWER], chance: effCh } as never);
    expect(effCh.value).toBe(0);

    // Early Bird shortens sleep turns (3 -> 2)
    const dur = new NumberHolder(3);
    attrs[10].apply({ pokemon: holder, effect: StatusEffect.SLEEP, duration: dur } as never);
    expect(dur.value).toBe(2);

    // Fire priority +1
    const prio = new NumberHolder(0);
    const pFire = { pokemon: holder, move: allMoves[MoveId.FLAMETHROWER], priority: prio };
    expect(attrs[11].canApply(pFire as never)).toBe(true);
    attrs[11].apply(pFire as never);
    expect(prio.value).toBe(1);

    // Cancel checks (Magic Guard + OHKO immunity)
    const c1 = new BooleanHolder(false);
    attrs[12].apply({ pokemon: holder, cancelled: c1 } as never);
    expect(c1.value).toBe(true);
    const c2 = new BooleanHolder(false);
    attrs[13].apply({ pokemon: holder, cancelled: c2 } as never);
    expect(c2.value).toBe(true);
  });

  it("executes event effects: drain, recoil (from damage dealt), add-type, and faint-other", () => {
    const [drain, recoil, addGhost, destinyBond] = compileComposition([
      {
        key: "drain-25",
        when: { block: "event.after-my-hit" },
        if: [],
        do: [{ block: "effect.drain", params: { percent: 25 } }],
        chance: 100,
      },
      {
        key: "recoil-10",
        when: { block: "event.after-my-hit" },
        if: [],
        do: [{ block: "effect.recoil", params: { percent: 10 } }],
        chance: 100,
      },
      {
        key: "add-ghost",
        when: { block: "event.after-hit" },
        if: [],
        do: [{ block: "effect.add-type", params: { target: "other", type: "GHOST" } }],
        chance: 100,
      },
      {
        key: "faint-other",
        when: { block: "event.faint" },
        if: [],
        do: [{ block: "effect.faint-other" }],
        chance: 100,
      },
    ]);

    const holder = mockPokemon({ hp: 60, maxHp: 100 });
    const foe = mockPokemon({ hp: 90, maxHp: 100, isPlayer: false });

    const hitParams = {
      pokemon: holder,
      opponent: foe,
      move: allMoves[MoveId.TACKLE],
      damage: 80,
      hitResult: HitResult.EFFECTIVE,
      simulated: false,
    };
    expect(drain.canApply(hitParams as never)).toBe(true);
    drain.apply(hitParams as never);
    expect(holder.hp).toBe(80); // 60 + 25% of 80 = 80

    recoil.apply(hitParams as never);
    expect(holder.hp).toBe(72); // 80 - 10% of 80 = 72

    const defendParams = {
      pokemon: holder,
      opponent: foe,
      move: allMoves[MoveId.TACKLE],
      damage: 20,
      hitResult: HitResult.EFFECTIVE,
      simulated: false,
    };
    expect(addGhost.canApply(defendParams as never)).toBe(true);
    addGhost.apply(defendParams as never);
    expect((foe.summonData as { addedType?: PokemonType }).addedType).toBe(PokemonType.GHOST);

    const faintParams = {
      pokemon: holder,
      opponent: foe,
      move: allMoves[MoveId.TACKLE],
      hitResult: HitResult.EFFECTIVE,
      simulated: false,
    };
    expect(destinyBond.canApply(faintParams as never)).toBe(true);
    destinyBond.apply(faintParams as never);
    expect(foe.hp).toBe(0);
  });
});
