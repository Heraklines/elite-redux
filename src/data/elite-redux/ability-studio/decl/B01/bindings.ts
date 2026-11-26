/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Instance bindings of batch B01 (spec 2.1), keyed by (abilityId, attrIndex), "attr N" being the position in
// `ability.attrs`. Every line was read by hand from the live attr (closure source printed from the running game).
//
// Only one class of this chunk has a constructor closure at all:
//   - PostBattleInitFormChangeAbAttr takes `formFunc`, a function that returns a FORM NUMBER. The binding model holds
//     yes/no trees only, so each user is a legacy-closure with the exact function written in the reason, until the
//     librarian adds number-valued form pickers (requests/B01.md, R-B01-3).
// ReceivedTypeDamageMultiplierAbAttr builds its own closure from its `moveType` argument, which is a declared param,
// so it needs no binding. The other classes of the chunk have no closure.
import { bindCondition, bindLegacyClosure } from "#data/elite-redux/ability-studio/bindings";

type Site = readonly [abilityId: number, attrIndex: number, name: string];

function bindEach(spec: unknown, sites: readonly Site[], slot = "ctor:0"): void {
  for (const [abilityId, attrIndex] of sites) {
    bindCondition(abilityId, attrIndex, spec, slot);
  }
}

// `() => 0`: always the base form.
const BASE_FORM =
  "The form function is `() => 0` (always the base form): it returns a form number, not a yes/no answer";

bindLegacyClosure(161, 0, `Zen Mode: ${BASE_FORM}. Needs the form picker 'fixed form' (R-B01-3).`);
bindLegacyClosure(208, 0, `Schooling: ${BASE_FORM}. Needs the form picker 'fixed form' (R-B01-3).`);
bindLegacyClosure(209, 3, `Disguise: ${BASE_FORM}. Needs the form picker 'fixed form' (R-B01-3).`);
bindLegacyClosure(248, 5, `Ice Face: ${BASE_FORM}. Needs the form picker 'fixed form' (R-B01-3).`);
bindLegacyClosure(278, 2, `Zero to Hero: ${BASE_FORM}. Needs the form picker 'fixed form' (R-B01-3).`);
bindLegacyClosure(5396, 3, `Patchwork: ${BASE_FORM}. Needs the form picker 'fixed form' (R-B01-3).`);

// `() => 1` with an attr-level condition (Greninja, not fused): the fixed form 1.
bindLegacyClosure(
  210,
  1,
  "Battle Bond: the form function is `() => 1` (always form 1) and the attr carries the attr-level condition 'Greninja and not fused'; it returns a form number. Needs the form picker 'fixed form' (R-B01-3).",
);

// `p => p.formIndex % 7`: keep the colour, drop the Core state.
bindLegacyClosure(
  197,
  0,
  "Shields Down: the form function is `p => p.formIndex % 7` (the colour of the current form, Meteor state); it returns a form number. Needs the form picker 'colour of my current form' (R-B01-3).",
);

// `p => p.formIndex - 2` with an attr-level condition (form 4 or 5): step back to the 10% or 50% form.
bindLegacyClosure(
  211,
  0,
  "Power Construct: the form function is `p => p.formIndex - 2` (the matching 10% or 50% form) and the attr carries the attr-level condition 'form 4 or 5'; it returns a form number. Needs the form picker 'step back by N forms' (R-B01-3).",
);

// HP based: the School form above 25% HP, the base form at or below it.
bindLegacyClosure(
  5586,
  0,
  "Revelation: the form function returns the Revelation form index while the HP ratio is above 25%, otherwise the base form (or the current index when it is not the Revelation form); it returns a form number. Needs a form picker driven by an HP line (R-B01-3).",
);

// PreDefendFullHpEndureAbAttr (Tier B). Slot "gate": clause 1 of the old canApply, `pokemon.isFullHp()` on the holder.
// The other three clauses (max HP above 1, a lethal hit, no STURDY tag yet) stay in the class as `residual`.
bindCondition(5, 0, { id: "hp.full", who: "holder" }, "gate");
bindCondition(5490, 1, { id: "hp.full", who: "holder" }, "gate");

// ---------------------------------------------------------------------------------------------------------------------
// Chunk 2 (the type immunity family). Every line below was read from the live attr (closure source printed from the
// running game), not from the source text.
//
// TypeImmunityAbAttr, TypeImmunityHealAbAttr, TypeImmunityStatStageChangeAbAttr and TypeImmunityAddBattlerTagAbAttr have
// NO user with a constructor closure (every `condition` field is null, an optional slot), so nothing is bound for them.

// FullHpResistTypeAbAttr (Tier B). Slot "gate": clause 3 of the old canApply, `pokemon.isFullHp()` on the holder.
// Clauses 1, 2 (guards) and 4 (residual) stay in the class.
bindCondition(308, 0, { id: "hp.full", who: "holder" }, "gate");
bindCondition(309, 2, { id: "hp.full", who: "holder" }, "gate");

// NonSuperEffectiveImmunityAbAttr (Tier B). Slot "gate": `move.is('AttackMove') && typeMultiplier.value < 2`.
// move.is-attack-move is the same `move.is("AttackMove")`; move.type-multiplier reads `typeMultiplier.value` of the same
// dispatch (copied into the frame when the frame is built, before the gate reads it).
bindCondition(25, 0, { all: [{ id: "move.is-attack-move" }, { id: "move.type-multiplier", cmp: "lt", n: 2 }] }, "gate"); // Wonder Guard

// FieldPriorityMoveImmunityAbAttr (Tier B). Slot "gate": clause 2 of the old canApply, `move.getPriority(attacker) > 0`.
// The same function for every user; the six weather/terrain users also carry an attr-level condition that is carried
// over as it is. move.effective-priority calls the same `move.getPriority(attacker)` (calc.move-immunity names no move
// user, so the atom's attacker is the frame's `other`, the dispatch's `opponent`).
bindEach(
  { id: "move.effective-priority", cmp: "gt", n: 0 },
  [
    [214, 0, "Queenly Majesty"],
    [219, 0, "Dazzling"],
    [296, 0, "Armor Tail"],
    [5194, 4, "Jungle's Guard (attr-level condition: Grassy Terrain)"],
    [5213, 1, "Sand Guard (attr-level condition: weather helper)"],
    [5293, 1, "Sun Basking (attr-level condition: weather helper)"],
    [5506, 2, "Sepia Lens (attr-level condition: weather helper)"],
    [5558, 0, "Royal Decree"],
    [5601, 3, "Sand Fiend (attr-level condition: weather helper)"],
    [5625, 0, "Empress"],
    [5660, 1, "Rain Shroud (attr-level condition: Rain or Heavy rain)"],
    [5686, 0, "Lucha Libre"],
    [6074, 0, "Moonarch"],
    [20010, 1, "Duplicity"],
    [20019, 2, "Radiant Jewel"],
  ],
  "gate",
);

// MoveImmunityAbAttr (Tier A). Slot ctor:0, a `(pokemon, attacker, move)` closure.
// (c) `pokemon !== attacker && move.doesFlagEffectApply({ flag: SOUND_BASED, user: attacker })`, exact: the attacker is not
// me, and the move has the sound property by the same engine predicate the atom move.flag calls.
bindCondition(43, 0, {
  all: [{ not: { id: "side.is", kind: "self" } }, { id: "move.flag", flag: "SOUND_BASED" }],
});
bindCondition(5272, 1, {
  all: [{ not: { id: "side.is", kind: "self" } }, { id: "move.flag", flag: "SOUND_BASED" }],
});

// (a) `pokemon !== attacker && move.hasFlag(POWDER_MOVE)`: the plain flag (move.inherent-flag calls the same
// `move.hasFlag`, not doesFlagEffectApply).
const NOT_SELF = { not: { id: "side.is", kind: "self" } };
const inherentFlag = (flag: string): unknown => ({ id: "move.inherent-flag", flag });
bindEach({ all: [NOT_SELF, inherentFlag("POWDER_MOVE")] }, [
  [19, 1, "Shield Dust"],
  [142, 1, "Overcoat"],
  [5243, 1, "Powder Burst"],
  [5539, 2, "Guardian Coat"],
]);

// (b) `pokemon !== attacker && move.hasFlag(BALLBOMB_MOVE)`, same shape.
bindEach({ all: [NOT_SELF, inherentFlag("BALLBOMB_MOVE")] }, [
  [171, 0, "Bulletproof"],
  [5657, 1, "Chestnut Shield"],
]);

// (d) Telepathy: `pokemon.getAlly() === attacker && move.is('AttackMove')`. mon.is-first-ally is `holder.getAlly() ===
// other` (the FIRST ally, as getAlly), move.is-attack-move the same `instanceof AttackMove` test.
bindCondition(140, 0, { all: [{ id: "mon.is-first-ally" }, { id: "move.is-attack-move" }] });

// (e) Good as Gold: `pokemon !== attacker && move.category === STATUS && ![BOTH_SIDES, ENEMY_SIDE, USER_SIDE]
// .includes(move.moveTarget)`. move.targets-whole-side is that same three-entry list.
bindCondition(283, 0, {
  all: [NOT_SELF, { id: "move.category", category: "STATUS" }, { not: { id: "move.targets-whole-side" } }],
});

// ---------------------------------------------------------------------------------------------------------------------
// Chunk 3 (the after-hit and before-hit family). Every line below was read from the live attr (closure source printed
// from the running game; the ER rebalance patcher rewrites several vanilla closures after construction).
//
// MoveImmunityStatStageChangeAbAttr, PostDefendStatStageChangeAbAttr, PostDefendApplyArenaTrapTagAbAttr and
// PostDefendApplyBattlerTagAbAttr have a constructor closure (slot ctor:0, `(target, user, move)`; the holder of the frame
// is the target and `other` / the move user is the attacker). The Tier B classes PostDefendHpGatedStatStageChangeAbAttr,
// PreHitResistTypeChangeAbAttr and PostDefendTerrainChangeAbAttr have a gate. ReverseDrainAbAttr has neither.
//
// The plain flags `move.hasFlag(MAKES_CONTACT)` and `move.hasFlag(WIND_MOVE)` are move.inherent-flag (the same
// `move.hasFlag` call), NOT move.flag (doesFlagEffectApply, which also counts flags an ability injects).

const CONTACT = { id: "move.flag", flag: "MAKES_CONTACT" };
const DAMAGING = { id: "move.damaging" };
const OF_TYPE = (type: string): unknown => ({ id: "move.type", type });

// PostDefendStatStageChangeAbAttr, slot ctor:0.
// `move.doesFlagEffectApply({ flag: MAKES_CONTACT, user, target })` -> move.flag (same call).
bindCondition(133, 0, CONTACT); // Weak Armor, Defense -1
bindCondition(133, 1, CONTACT); // Weak Armor, Speed +2
bindCondition(221, 0, CONTACT); // Tangling Hair
bindCondition(5602, 0, CONTACT); // Moustache, Speed -1
bindCondition(5647, 0, CONTACT); // Massive Pelt
// `move.category !== STATUS` -> move.damaging.
bindCondition(192, 0, DAMAGING); // Stamina
bindCondition(6002, 0, DAMAGING); // Stamina (second id)
bindCondition(238, 0, DAMAGING); // Cotton Down
bindCondition(5257, 2, DAMAGING); // Crowned Shield
bindCondition(5602, 2, DAMAGING); // Moustache, Defense +1
// `user.getMoveType(move) === T && move.category !== STATUS` (type first, then the category), move.type is effective.
bindCondition(195, 0, { all: [OF_TYPE("WATER"), DAMAGING] }); // Water Compaction
bindCondition(270, 0, { all: [OF_TYPE("FIRE"), DAMAGING] }); // Thermal Exchange
bindCondition(5711, 0, { all: [OF_TYPE("FIRE"), DAMAGING] }); // Thermal Entropy
// `move.category !== STATUS && (moveType === T1 || moveType === T2 ...)` (the category first).
bindCondition(155, 0, { all: [DAMAGING, { any: [OF_TYPE("DARK"), OF_TYPE("BUG"), OF_TYPE("GHOST")] }] }); // Rattled
bindCondition(243, 0, { all: [DAMAGING, { any: [OF_TYPE("FIRE"), OF_TYPE("WATER")] }] }); // Steam Engine
// `(_target, _user, move) => move.hasFlag(MAKES_CONTACT)` (the plain flag, no doesFlagEffectApply).
bindEach(inherentFlag("MAKES_CONTACT"), [
  [183, 0, "Gooey"],
  [5685, 0, "Mucus Membrane"],
  [5734, 1, "Slime Mold"],
]);

// MoveImmunityStatStageChangeAbAttr, slot ctor:0: `pokemon !== attacker && move.hasFlag(WIND_MOVE) && move.category !== STATUS`.
bindCondition(274, 0, { all: [NOT_SELF, inherentFlag("WIND_MOVE"), DAMAGING] }); // Wind Rider

// PostDefendApplyArenaTrapTagAbAttr, slot ctor:0: `move.hasFlag(MAKES_CONTACT)`, the plain flag.
bindCondition(295, 0, inherentFlag("MAKES_CONTACT")); // Toxic Debris

// PostDefendApplyBattlerTagAbAttr, slot ctor:0. `() => true` is the always-true group.
bindCondition(280, 0, { all: [] }); // Electromorphosis
bindCondition(5152, 0, { all: [] }); // Atomic Burst
bindCondition(277, 0, inherentFlag("WIND_MOVE")); // Wind Power: `move.hasFlag(WIND_MOVE)`, the plain flag

// PostDefendHpGatedStatStageChangeAbAttr (Tier B). Slot "gate" is the WHOLE old canApply, in its order: damaging move,
// (not the guard battle effect), the HP line just crossed with `t = toDmgValue(maxHp * hpGate)`: hp <= t && hp + damage > t.
// hp.crossed-below with rounding "damage-value" is that very line (t = max(floor(maxHp * ratio), 1)); gateParams moves
// the ratio with the class's `hpGate`.
const HP_LINE = { id: "hp.crossed-below", who: "holder", ratio: 0.5, rounding: "damage-value" };
bindCondition(271, 0, { all: [DAMAGING, HP_LINE] }, "gate"); // Anger Shell, +2 Attack, Sp. Atk, Speed
bindCondition(271, 1, { all: [DAMAGING, HP_LINE] }, "gate"); // Anger Shell, -1 Defense, Sp. Def
bindCondition(
  5372,
  0,
  { all: [DAMAGING, { not: { id: "tag.has", who: "holder", tag: "NO_RETREAT" } }, HP_LINE] },
  "gate",
); // No Turning Back (guard battle effect NO_RETREAT)

// PreHitResistTypeChangeAbAttr (Tier B). Slot "gate": `pokemon !== opponent && move.category !== STATUS`; the Terastallized,
// typeless and best-type clauses stay in the class as `residual`.
const NOT_MY_OWN_DAMAGING = { all: [{ not: { id: "side.is", kind: "self" } }, DAMAGING] };
bindCondition(16, 0, NOT_MY_OWN_DAMAGING, "gate"); // Color Change
bindCondition(5176, 0, NOT_MY_OWN_DAMAGING, "gate"); // Prismatic Fur

// PostDefendTerrainChangeAbAttr (Tier B). Slot "gate": `hitResult < HitResult.NO_EFFECT` (the hit dealt damage).
// hit.landed-damage is EFFECTIVE, SUPER_EFFECTIVE, NOT_VERY_EFFECTIVE or ONE_HIT_KO: every HitResult below NO_EFFECT.
bindCondition(269, 0, { id: "hit.landed-damage" }, "gate"); // Seed Sower, Grassy Terrain

// ---------------------------------------------------------------------------------------------------------------------
// Chunk 4 (the after-hit status and battle-effect family). Every line below was read from the live attr (fields printed
// from the running game: chance, tag type, turn count, extra condition), not from the source text.
//
// None of the three classes has a constructor closure (no `condition` field), so the only binding of each is its Tier B gate.

// PostDefendPartyStatusHealAbAttr (Tier B). Slot "gate": clause 1 of the old canApply, `!(hitResult >= HitResult.NO_EFFECT)`
// (the hit dealt damage), the same clause as Seed Sower's terrain half. It differs from hit.landed-damage only for an
// undefined hitResult, which the only PostDefendAbAttr dispatch (move-effect-phase.ts) never passes. The residual (a team
// member has a status) stays in the class.
bindCondition(269, 1, { id: "hit.landed-damage" }, "gate"); // Seed Sower, party heal

// EffectSporeAbAttr (Tier B, inherited gate). Slot "gate", in the ORIGINAL clause order of the parent:
//   move.doesFlagEffectApply(MAKES_CONTACT) && !attacker.status && randBattleSeedInt(100) < 10
// The chance atom stays LAST so a non-contact hit or a statused attacker draws no random number. The powder immunity clause
// and the status check (canSetStatus) stay in the class.
bindCondition(
  27,
  0,
  {
    all: [
      { id: "move.flag", flag: "MAKES_CONTACT" },
      { id: "status.has", who: "other", status: "NONE" },
      { id: "rng.chance", pct: 10 },
    ],
  },
  "gate",
);

// PostDefendContactApplyTagChanceAbAttr (Tier B). Slot "gate", in the ORIGINAL clause order:
//   move.doesFlagEffectApply(MAKES_CONTACT) && randBattleSeedInt(100) < chance
// `attacker.canAddTag(tagType)` stays in the class as `residual`. The chance is the live field of each attr (Cute Charm was
// rewritten from 30 to 50 by the ER patcher), and `gateParams` moves it with the slider.
const contactChanceGate = (pct: number): unknown => ({
  all: [
    { id: "move.flag", flag: "MAKES_CONTACT" },
    { id: "rng.chance", pct },
  ],
});
bindCondition(56, 0, contactChanceGate(50), "gate"); // Cute Charm, Infatuated
bindCondition(115, 2, contactChanceGate(10), "gate"); // Ice Body, Frostbite
bindCondition(221, 1, contactChanceGate(50), "gate"); // Tangling Hair, Trapped
bindCondition(5216, 1, contactChanceGate(50), "gate"); // Prim and Proper, Infatuated
bindCondition(5238, 0, contactChanceGate(50), "gate"); // Pure Love, Infatuated
bindCondition(5527, 0, contactChanceGate(50), "gate"); // Tender Affection, Infatuated
bindCondition(5602, 1, contactChanceGate(50), "gate"); // Moustache, Trapped
bindCondition(5632, 5, contactChanceGate(10), "gate"); // Sundae, Frostbite
bindCondition(5647, 1, contactChanceGate(50), "gate"); // Massive Pelt, Trapped
bindCondition(5953, 2, contactChanceGate(10), "gate"); // Ice Body (second id), Frostbite
