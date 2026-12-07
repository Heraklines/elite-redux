/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// PURE vocabulary file: no game imports and no registry import, so the worker-safe validator core (validate-core.ts)
// and its esbuild bundle for the AI container can use it. The effect consolidation: every older effect that one
// richer "canonical" effect now covers stays valid (it validates, compiles and runs exactly as before) and is hidden
// from the palettes; `normalizeEffectRef` rewrites it into the canonical effect with the same outcome, so the editor,
// the AI and the game agree on what an effect means. effects.ts reads `aliasOf` from this table, so there is one
// source for the mapping.

import type { BlockRef } from "./composition-types";
import type { ParamValue, ParamValues } from "./params";

type Values = Readonly<Record<string, ParamValue | undefined>>;

interface EffectAlias {
  readonly canonical: string;
  /** The alias params (missing ones mean the alias default) as canonical params with the same outcome. */
  readonly toCanonical: (params: Values) => ParamValues;
}

/** Float noise from a unit change (0.07 * 100 = 7.000000000000001) would make the value drift on each round trip. */
function tidy(value: number): number {
  return Math.round(value * 1e9) / 1e9;
}

function num(value: ParamValue | undefined, fallback: number): number {
  return typeof value === "number" ? value : fallback;
}

function str(value: ParamValue | undefined, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function bool(value: ParamValue | undefined, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** The stat-stage targets (V1 targets) as the stat-stages targets. */
const STAGE_TARGET: Readonly<Record<string, string>> = {
  holder: "me",
  other: "the other Pokemon",
  "holder-side": "holder-side",
  "opposing-side": "opposing-side",
};

/** Share of max HP as a damage-hp amount: "1/N" when the share is a unit fraction, else a percentage. */
function shareAsAmount(share: number): ParamValues {
  const denominator = 1 / share;
  return Number.isInteger(denominator) && 1 / denominator === share
    ? { amount: denominator, unit: "fraction" }
    : { amount: tidy(share * 100), unit: "percent" };
}

export const EFFECT_ALIASES: Readonly<Record<string, EffectAlias>> = {
  "effect.multiply-stat-per-charge": {
    canonical: "effect.multiply-stat",
    toCanonical: p => ({
      mode: "per-charge",
      stat: str(p.stat, "current"),
      percentPerStack: num(p.percentPerCharge, 10),
      maxPercent: num(p.maxBonusPercent, 200),
      slot: str(p.slot, "default"),
    }),
  },
  "effect.multiply-stat-per-fainted-ally": {
    canonical: "effect.multiply-stat",
    // The alias has no cap; 1000% is above anything five fainted teammates can reach (at most 5 x 100%).
    toCanonical: p => ({
      mode: "per-fainted-ally",
      stat: "current",
      percentPerStack: tidy(num(p.share, 0.05) * 100),
      maxPercent: 1000,
    }),
  },
  "effect.multiply-damage-dealt": {
    canonical: "effect.multiply-damage",
    toCanonical: p => ({ mode: "flat", multiplier: num(p.multiplier, 1.3) }),
  },
  "effect.multiply-damage-taken": {
    canonical: "effect.multiply-damage",
    toCanonical: p => ({
      mode: "flat",
      multiplier: num(p.multiplier, 0.5),
      affectsFixedDamage: bool(p.affectsFixedDamage, false),
    }),
  },
  "effect.multiply-damage-per-charge": {
    canonical: "effect.multiply-damage",
    toCanonical: p => ({
      mode: "per-charge",
      percentPerStack: num(p.percentPerCharge, 10),
      maxPercent: num(p.maxShiftPercent, 90),
      slot: str(p.slot, "default"),
    }),
  },
  "effect.multiply-power-per-count": {
    canonical: "effect.multiply-power",
    toCanonical: p => ({
      mode: "per-count",
      countSource: str(p.counter, "benched-teammates"),
      percentPerStack: num(p.percent, 5),
      maxCount: num(p.max, 5),
    }),
  },
  "effect.multiply-power-per-charge": {
    canonical: "effect.multiply-power",
    toCanonical: p => ({
      mode: "per-charge",
      percentPerStack: num(p.percentPerCharge, 10),
      maxPercent: num(p.maxBonusPercent, 200),
      slot: str(p.slot, "default"),
    }),
  },
  "effect.multiply-accuracy-against-me": {
    canonical: "effect.multiply-accuracy",
    toCanonical: p => ({ mode: "flat", multiplier: num(p.multiplier, 0.8) }),
  },
  "effect.multiply-accuracy-per-count": {
    canonical: "effect.multiply-accuracy",
    toCanonical: p => ({ mode: "per-count", percentPerStack: num(p.percent, 5), maxCount: num(p.max, 5) }),
  },
  "effect.damage-percent": {
    canonical: "effect.damage-hp",
    toCanonical: p => ({
      target: str(p.target, "other"),
      amount: num(p.percent, 10),
      unit: "percent",
      basedOn: str(p.basedOn, "target"),
      sparedTypes: str(p.sparedTypes, ""),
    }),
  },
  "effect.hurt-percent-of-max-hp": {
    canonical: "effect.damage-hp",
    toCanonical: p => ({
      target: str(p.targets, "foes"),
      ...shareAsAmount(num(p.fraction, 0.125)),
      sparedTypes: str(p.sparedTypes, ""),
      poisonHealRecovers: bool(p.poisonHealRecovers, false),
    }),
  },
  "effect.heal-percent": {
    canonical: "effect.heal-hp",
    toCanonical: p => ({
      target: str(p.target, "holder"),
      amount: num(p.percent, 25),
      unit: "percent",
      instant: bool(p.instant, false),
    }),
  },
  "effect.heal-fraction-of-max-hp": {
    canonical: "effect.heal-hp",
    toCanonical: p => ({
      target: str(p.target, "holder"),
      amount: num(p.denominator, 8),
      unit: "fraction",
      basedOn: str(p.basedOn, "target"),
      showAnimation: bool(p.showAnimation, false),
    }),
  },
  "effect.stat-stage": {
    canonical: "effect.stat-stages",
    toCanonical: p => ({
      target: STAGE_TARGET[str(p.target, "holder")] ?? "me",
      stats: str(p.stat, "ATK"),
      stages: num(p.stages, 1),
    }),
  },
  "effect.stat-stage-on-highest": {
    canonical: "effect.stat-stages",
    toCanonical: p => ({
      target: STAGE_TARGET[str(p.target, "holder")] ?? "me",
      stats: str(p.stats, "Attack, Sp. Atk"),
      stages: num(p.stages, 1),
      pick: "highest",
      tie: str(p.tie, "first"),
      source: str(p.source, "in-battle"),
    }),
  },
  "effect.negate-with-charge": {
    canonical: "effect.negate",
    toCanonical: p => ({
      chargeCost: num(p.cost, 1),
      ignoreSelf: bool(p.ignoreSelf, true),
      slot: str(p.slot, "default"),
    }),
  },
  "effect.block-crit-with-charge": {
    canonical: "effect.block-crit",
    toCanonical: p => ({ chargeCost: num(p.cost, 1), slot: str(p.slot, "default") }),
  },
  "effect.scripted-move-at": {
    canonical: "effect.scripted-move",
    toCanonical: p => ({
      moveId: str(p.moveId, "Steam Eruption"),
      usedMove: bool(p.usedMove, false),
      power: num(p.power, 0),
      powerShare: num(p.powerShare, 0),
      aim: str(p.aim, "first-living-foe"),
      alwaysHit: bool(p.alwaysHit, false),
    }),
  },
};

/** The canonical effect an alias folds into (undefined for a canonical or stand-alone effect). */
export function effectAliasOf(id: string): string | undefined {
  return EFFECT_ALIASES[id]?.canonical;
}

/**
 * An alias effect (id + params) as its canonical effect with the same outcome; any other ref comes back unchanged.
 * Pure: the editor, the AI container and validate-core call it on plain JSON.
 */
export function normalizeEffectRef(ref: BlockRef): BlockRef {
  const alias = EFFECT_ALIASES[ref.block];
  if (alias === undefined) {
    return ref;
  }
  return { block: alias.canonical, params: alias.toCanonical((ref.params ?? {}) as Values) };
}
