/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  REDUCTION_FILTER_NAMES,
  REDUCTION_FILTERS,
  reductionFilterCodec,
} from "#data/elite-redux/ability-studio/decl/B08/chunk4-choices";
// B08 chunk 4 / calc-modifier, Tier B. Read from the source (archetypes/damage-reduction-generic.ts), its parent
// ReceivedMoveDamageMultiplierAbAttr (ab-attrs.ts), the dispatch (Pokemon.getAttackDamage applies "ReceivedMoveDamageMultiplierAbAttr" with
// the holder as the TARGET and the attacker as `opponent`) and the live instances of all 66 attrs of the 53 users.
// The constructor takes ONE options object { reduction, filter, affectsFixedDamage?}. It builds the parent's closure
//   (target, attacker, move) => DamageReductionAbAttr.matchesFilter(filter, target, attacker, move)
// and hands the parent multiplier = 1 - reduction. canApply was the parent's (the closure only), so it is now
//
//   gate      the move matches the filter                          -> one library tree per user (bindings.ts)
//   (no guards, no residual, no random draw)
//   apply     damage = toDmgValue(damage * (1 - reduction)), by the parent; it runs for simulated calls too (it only rewrites the damage)
//
// The nine filter kinds, with the exact expression of the class (matchesFilter) and its library form:
//   all                  move.category !== STATUS                                           -> move.damaging
//   category             move.category === C                                                -> move.category C
//   contact              move.hasFlag(MAKES_CONTACT)  (the move's OWN flag)                  -> move.inherent-flag MAKES_CONTACT
//   full-hp              target.isFullHp() && category !== STATUS                            -> all[hp.full holder, move.damaging]
//   category-in-weather  move.category === C && arena.weather?.weatherType === W              -> all[move.category C, field.weather W]
//   move-type            category !== STATUS && attacker.getMoveType(move) === T             -> all[move.damaging, move.type T (effective)]
//   super-effective      target.getAttackTypeEffectiveness(attacker.getMoveType(move), { source, move }) > 1   (NO status check)
//                                                                                            -> move.type-chart-effectiveness gt 1
//   resisted             category !== STATUS && 0 < the same chart multiplier < 1            -> all[move.damaging, move.type-chart-effectiveness gt 0, lt 1]
//   crit                 category !== STATUS && !!target.turnData.attacksReceived?.[0]?.critical (the DEFENDER's own record)
//                                                                                            -> all[move.damaging, hit.critical who holder]
// The chart atom makes the class's call (getAttackTypeEffectiveness), not `move.effectiveness` (getMoveEffectiveness: a cached value,
// the requested-type rewrite, the status-move rule); hit.critical with who "holder" reads the holder's own record.
//
// The filter decides the SHAPE of the gate (each user's binding spells it out), so it is not editable; the reduction and the
// fixed-damage switch are only read by apply and are editable.
import { defineDecl } from "#data/elite-redux/ability-studio/define-decl";
import { DamageReductionAbAttr } from "#data/elite-redux/archetypes/damage-reduction-generic";

export default defineDecl(DamageReductionAbAttr, {
  tier: "B",
  kind: "calc-modifier",
  when: "calc.damage-taken",
  label: "Take less damage from a kind of move",
  summary: params => {
    const kind = String(params.situation);
    const reduction = Number(params.reduction);
    // The editor's template passes a ⟦reduction⟧ hole, not a number: name the setting instead of computing with it.
    const amount = Number.isFinite(reduction)
      ? `${Math.round(reduction * 1000) / 10}%`
      : `${params.reduction} (as a fraction)`;
    return `Damage from ${kind.charAt(0).toLowerCase()}${kind.slice(1)} is cut by ${amount}. Example: 0.5 means half damage, 0.35 means 35% less.`;
  },
  synonyms: [
    "resist",
    "damage reduction",
    "take less damage",
    "half damage",
    "filter",
    "solid rock",
    "thick fat",
    "fluffy",
    "tank",
    "bulky",
  ],
  examples: [
    "Take 35% less damage from super effective moves like Filter",
    "Take half damage from special moves",
    "Take a quarter of the damage from contact moves",
  ],
  params: [
    {
      id: "reduction",
      ctorIndex: 0,
      ctorOption: "reduction",
      path: "reductionAmount",
      control: "number",
      min: 0.01,
      max: 0.99,
      step: 0.001,
      label: "Damage removed (0.5 = half damage, 0.35 = 35% less)",
      editable: true,
      gateIndependent: true,
      default: 0.5,
    },
    {
      id: "affectsFixedDamage",
      ctorIndex: 0,
      ctorOption: "affectsFixedDamage",
      path: "affectsFixedDamage",
      control: "boolean",
      label: "Also reduces fixed damage (like Seismic Toss)",
      editable: true,
      gateIndependent: true,
      default: false,
    },
    {
      id: "situation",
      ctorIndex: 0,
      ctorOption: "filter",
      path: "filterSpec",
      control: "select",
      label: "Which moves are reduced (set by the conditions)",
      // The kind of move IS the gate (each user's binding spells it out with library atoms), so changing it here would not change
      // the compiled rule; staff change the IF block instead.
      editable: false,
      default: REDUCTION_FILTERS[0][0],
      options: REDUCTION_FILTER_NAMES,
      codec: reductionFilterCodec,
    },
  ],
  conditions: [
    // The gate is one library tree per user (bindings.ts), for example [move.category SPECIAL] or [move.damaging, move.type FIRE].
    { slot: "gate", ctx: "params", removable: true, editable: true },
  ],
  guards: [],
  feasibility: [],
  // The block's multiplier is 1 - reduction (scale -1, offset 1). The settings map rounds to 12 significant digits, so Dead Bark's
  // 0.176 maps to 0.824 where the class holds 0.8240000000000001; the twin in decomp/B08/completion-twins.test.ts shows the damage
  // is the same for every whole damage.
  effect: {
    id: "effect.multiply-damage-taken",
    params: ["reduction", "affectsFixedDamage"],
    settings: [
      { setting: "multiplier", param: "reduction", scale: -1, offset: 1 },
      { setting: "affectsFixedDamage", param: "affectsFixedDamage" },
    ],
    // Proven in test/tests/elite-redux/decomp/B08/unpack-rows.test.ts.
    unpackRows: [
      "241:2",
      "5130:0",
      "5136:0",
      "5364:1",
      "5408:0",
      "5412:1",
      "5454:1",
      "5460:3",
      "5645:1",
      "5685:1",
      "5705:0",
      "5722:0",
      "5723:0",
      "5732:1",
      "5967:1",
      "5034:0",
      "5539:0",
      "5010:0",
      "5267:0",
      "5286:0",
      "5574:0",
      "5627:0",
      "5662:0",
      "5049:0",
      "5382:0",
      "5455:0",
      "6036:0",
      "5656:0",
      "5213:0",
      "5293:0",
      "5506:1",
      "5601:2",
      "5660:0",
      "5660:2",
      "5041:1",
      "5582:1",
      "5075:1",
      "5733:1",
      "5465:2",
      "5590:0",
      "5696:0",
      "5590:1",
      "5696:1",
      "5696:2",
      "5605:0",
      "5605:1",
      "5523:1",
      "5961:2",
      "5666:1",
      "5697:1",
      "6069:3",
      "5697:0",
      "6069:2",
      "5697:2",
      "6069:4",
      "5556:1",
      "5055:0",
      "5056:0",
      "5291:0",
      "5415:0",
      "5645:2",
      "5664:2",
      "6004:0",
      "5705:1",
      "5375:0",
    ],
  },
  reusableAlone: { when: true, if: true, do: true },
  flags: { rng: "none", rngOrder: [], state: "none", simulated: "respects" },
  probes: [
    {
      // Boundary HP for the full-HP kind; a special, a physical contact and a Fire move that can really hurt the default holder. The status
      // and Ghost moves of the L1 grid cover the kinds that never reach a damage calculation in a battle.
      name: "full HP boundary against a special, a physical contact and a Fire move",
      axes: { hp: ["max", "max-1", 1], foeMove: ["WATER_GUN", "BITE", "EMBER"] },
    },
  ],
  status: "decomposed",
  notes:
    "Tier B split by hand: the class had no canApply of its own, the parent's was `this.condition(pokemon, attacker, move)`, so the whole rule is the gate (the filter) and the compiled instance overrides it. Params: reduction (ctor option, read back from reductionAmount; the multiplier is 1 - reduction, so Dead Bark's 0.176 gives 1 - 0.176 exactly as built), affectsFixedDamage (true only for Gulp Missile) and the kind of move (non-editable, it shapes the gate). Users (53 abilities, 66 attrs): every damaging move (15 attrs: Gulp Missile, Arctic Fur, Parry, Ultra Instinct, Terastal Treasure, Dream State, Crust Coat, Faraday Cage, Dead Bark attr 1, Mucus Membrane, Feathercoat attr 0, Aura Armor, Deflect, Rock Armor, Prickly Armor attr 1), physical (Lead Coat, Jungle's Guard attr 3, Guardian Coat), special (Prism Scales, Chrome Coat, Fire Scales, Aurora's Gale, Rainbow Scales, Angelic Wings), contact (Liquified, Fluffiest, Puffy, Nucleus), full HP (Brain Mass), special or physical in a weather (Sand Guard, Sun Basking, Sepia Lens, Rain Shroud x2 for rain and heavy rain, Sand Fiend), a move type (Fossilized, Stonecutter, Raw Wood, Smoldering Wood, Deep Freeze, Thick Blubber x2, Elemental Aegis x3, Ominous Shroud x2, Foggy Eye, Aegis Ward x3, Paper Talisman x3, Hyper Cleanse, Strong Foundation x2), super effective by the type chart (Permafrost, Primal Armor, Thick Skin, Flame Shield, Dead Bark attr 2, Fire Ruler, Cryogenesis: move.type-chart-effectiveness), resisted (Feathercoat attr 1) and critical hits (Bad Omen: hit.critical who holder). Every gate is a library tree. Jungle's Guard attr 3 also carries an attr-level condition (grassy terrain) added with addCondition; it is not part of this class and recompose copies it. DISPATCH NOTE: the effect is shared with ReceivedMoveDamageMultiplierAbAttr (the same hook, the same multiplier maths) but the filter object is this class's own; Fluffiest and Bad Omen show the same 'quarter damage' number through different filters. SUSPECTED ODDITIES, NOT FIXED: (1) 'all' means category !== STATUS but 'contact' has no damaging test, so a status move with the contact flag would match; harmless because damage is only calculated for attacking moves. (2) 'crit' reads only the entry [0] of the DEFENDER's turnData.attacksReceived, not the hit that is being calculated, so with several hits in one turn it may look at another hit than the current one. (3) 'category-in-weather' reads arena.weather directly, not through any weather-suppression rule. (4) Rain Shroud, Elemental Aegis, Aegis Ward, Paper Talisman, Thick Blubber and Strong Foundation are several attrs of one ability, each one reduction on its own. L2: the battle twin runs one pair per distinct setting with a special, a physical contact and a Fire move; the weather, status-move and Ghost-move cases cannot reach the hook in a battle (the default Normal holder is immune to Ghost, a status move calculates no damage, and weather scenarios did not reach every ability), so they are proven by the L1 grid (rain, sun, sandstorm, snow, 20 moves) and by test/tests/elite-redux/decomp/B08/chunk4-gates.test.ts (all 66 attrs against the class's own filter over six weathers, three record states and three holder typings). Unpack twin: test/tests/elite-redux/decomp/B08/completion-twins.test.ts. showAbility is false for every user (the class passes false).",
});
