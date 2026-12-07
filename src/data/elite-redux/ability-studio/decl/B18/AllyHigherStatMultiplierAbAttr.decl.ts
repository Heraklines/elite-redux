/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B18 chunk 3, Tier B calc-modifier. "While the game works out one of my ALLY's stats, IF it is the ally's highest of the listed
// stats, DO multiply it by <multiplier>."
//
// Source: ability-upgrades/attrs/requested-combat-riders.ts, a subclass of AllyStatMultiplierAbAttr (constructor `(candidates,
// multiplier)`, it passes `candidates[0]`, the multiplier and the default `ignorable` true to the parent; canApply is overridden without
// super, so the parent's `ignorable` is not read and abilities being ignored ALWAYS switches it off). Dispatched from
// Pokemon.getEffectiveStat (and the accuracy calculation) for every ally of the Pokemon whose stat is calculated: the HOLDER of this
// ability is the ally, `target` is the Pokemon that receives the boost.
//   canApply, in the ORIGINAL clause order (now guards && gate, every clause a pure read, no draw):
//     guard   abilities are being ignored (Mold Breaker style), or Accuracy or Evasion, or not one of the listed stats
//                                                                                    -> safety rule + WHICH stats the boost may touch
//     gate    stat === the listed stat with the highest `target.getStat(stat, false)` (strict `>`, a tie goes to the first listed)
//                                                                                    -> stat.is-highest { who: other } (the receiving ally)
//   apply     inherited `statVal.value *= multiplier`. No random draw, no state, `simulated` is not read.
// Same shape as HigherStatMultiplierAbAttr, but the stat that is compared belongs to the receiving ally (`target`), not to the holder.
// NOT PART OF THIS CLASS: Flower Gift gives each attr an attr-level "in sun" condition (see HigherStatMultiplierAbAttr, request R-B18-27).
import { defineDecl } from "#data/elite-redux/ability-studio/define-decl";
import { AllyHigherStatMultiplierAbAttr } from "#data/elite-redux/ability-upgrades/attrs/requested-combat-riders";
import { STAT_SET_OPTIONS, statSetCodec } from "./b18-chunk3-codecs";

export default defineDecl(AllyHigherStatMultiplierAbAttr, {
  tier: "B",
  kind: "calc-modifier",
  when: "calc.stat-value",
  label: "Multiply the best of my ally's chosen stats",
  summary: params =>
    `While my ally's stats are worked out, the ally's highest of ${params.candidates} is multiplied by ${params.multiplier}, if the conditions hold. Example: x1.5 to the ally's better attack in sun.`,
  synonyms: [
    "flower gift for allies",
    "ally best stat boost",
    "boost my partner's strongest stat",
    "partner offense up",
    "partner defense up",
    "team stat boost",
  ],
  examples: [
    "Multiply my ally's higher attacking stat by 1.5 in sun, like Flower Gift",
    "Multiply my ally's higher defensive stat by 1.5 in sun",
  ],
  params: [
    {
      id: "candidates",
      ctorIndex: 0,
      path: "candidates",
      control: "select",
      label: "Which of my ally's stats to compare (the highest of them is multiplied)",
      editable: true,
      // Read by the gate (stat.is-highest, through gateParams), by the class's guard and by the effect.
      gateIndependent: false,
      default: "Attack, Sp. Atk",
      options: STAT_SET_OPTIONS,
      codec: statSetCodec,
    },
    {
      id: "multiplier",
      ctorIndex: 1,
      path: "multiplier",
      control: "number",
      min: 0.1,
      max: 4,
      step: 0.05,
      label: "Multiplier (1.5 = half as much again, 2 = double)",
      editable: true,
      gateIndependent: true,
      default: 1.5,
    },
  ],
  conditions: [{ slot: "gate", ctx: "params", lib: "stat.is-highest", removable: true, editable: true }],
  gateParams: [{ param: "candidates", block: "stat.is-highest", field: "stats" }],
  guards: [],
  feasibility: [
    "Switched off when the attacker ignores my ability (Mold Breaker style)",
    "Only the listed stats can be multiplied, never Accuracy or Evasion",
    "The highest stat is picked by the ally's real stat value right now, before stat stages; when two are equal the one listed first wins",
  ],
  effect: { id: "effect.multiply-stat", params: ["candidates", "multiplier"] },
  reusableAlone: { when: true, if: true, do: true },
  flags: { rng: "none", state: "none", simulated: "respects" },
  probes: [{ name: "my ally's stats in sun and in clear weather", axes: { weather: ["SUNNY", "NONE"] } }],
  l2StaticReason:
    "The engine asks this class only for the ALLY of the Pokemon whose stat is worked out (AllyStatMultiplierAbAttr in Pokemon.getEffectiveStat and the accuracy check), so the shared single-battle template of calc.stat-value never evaluates it. B18/chunk3.test.ts drives the class and its stat.is-highest { who: other } rebuild (an edited list too) against an independent oracle over stat tables where the holder's and the receiver's stats disagree, and Flower Gift's real stat calculation.",
  status: "decomposed",
  notes:
    "The gate (the receiving ally's highest of the listed stats) is the atom stat.is-highest with who other: the WHEN calc.stat-value lists AllyStatMultiplierAbAttr as an extra dispatch key, its frame holds the ally (the holder of this ability) as holder and the dispatch's `target` (the Pokemon whose stat is worked out) as other. gateParams write the live candidates into its stats, as for HigherStatMultiplierAbAttr. The guard part and the effect are typed settings. Users (2 attrs, Flower Gift 122): attr 5 compares Attack and Sp. Atk, attr 6 compares Defense and Sp. Def, both x1.5, both with the attr-level 'in sun' condition (request R-B18-27). Class change (pure move of the old canApply into guards and gate, same clause order). B18/chunk3.test.ts drives the class and its rebuild (an edited list too) against an independent oracle over stat tables where the holder's and the receiver's stats disagree. Oddities, not fixed: (a) the class never reads the parent's `ignorable` flag, abilities being ignored always switches it off; (b) the highest stat is read with getStat(stat, false) of the receiving ally (no stages, items or abilities); (c) with both allies holding Flower Gift, both boosts multiply.",
});
