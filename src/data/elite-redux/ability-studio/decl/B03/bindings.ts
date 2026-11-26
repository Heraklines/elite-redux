/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Instance bindings of batch B03 (spec 2.1): the library form of every constructor closure (slot "ctor:N") and every
// Tier B gate (slot "gate") of the eight classes, keyed by (abilityId, attrIndex). "attr N" is the position in
// `ability.attrs`, as printed by the live dump of every site.
//
// Every line below was read by hand from the live attr (closure source, chance, flags) and mapped to atoms that call the
// SAME engine predicate. A closure that has no such atom is a legacy-closure with the missing piece named; the
// request itself is in requests/B03.md. The L1 differential evaluates each original closure and its library form.
import { bindCondition, bindLegacyClosure } from "#data/elite-redux/ability-studio/bindings";

type Site = readonly [abilityId: number, attrIndex: number, name: string];

function bindEach(spec: unknown, sites: readonly Site[], slot: string): void {
  for (const [abilityId, attrIndex] of sites) {
    bindCondition(abilityId, attrIndex, spec, slot);
  }
}

// =============================================================================================
// PostAttackApplyBattlerTagAbAttr (Tier B, RNG). Slot "gate", in the ORIGINAL order:
//   move.damaging, contact (only when contactRequired), the chance roll, then the yes/no part of the chance closure.
// The roll is drawn BEFORE the closure is read in the original (`randBattleSeedInt(100) < this.chance(...)`), so a
// condition that the closure folds into "N or 0" sits AFTER `rng.chance`: same draw count, same answer.
// =============================================================================================
const damaging = { id: "move.damaging" };
const contact = { id: "move.flag", flag: "MAKES_CONTACT" };
const roll = (pct: number): unknown => ({ id: "rng.chance", pct });

// `() => 50`, contactRequired = true
bindEach(
  { all: [damaging, contact, roll(50)] },
  [
    [56, 1, "Cute Charm"],
    [5216, 2, "Prim and Proper"],
    [5238, 1, "Pure Love"],
    [5527, 1, "Tender Affection"],
  ],
  "gate",
);
// `() => 20`, contactRequired = true
bindEach({ all: [damaging, contact, roll(20)] }, [[12, 3, "Oblivious"]], "gate");
// `() => 20` and `() => 10`, contactRequired = false (two separate attrs of one ability)
bindEach({ all: [damaging, roll(20)] }, [[5631, 0, "Wings of Pestilence (bleed)"]], "gate");
bindEach({ all: [damaging, roll(10)] }, [[5631, 1, "Wings of Pestilence (curse)"]], "gate");

// `user.isOfType(WATER) && user.getMoveType(move) === WATER ? 10 : 0`
bindEach(
  {
    all: [
      damaging,
      roll(10),
      { id: "mon.has-type", who: "holder", type: "WATER" },
      { id: "move.type", type: "WATER", effective: true },
    ],
  },
  [
    [5053, 2, "Hydrate"],
    [5689, 2, "Waterborne"],
    [5955, 2, "Waterborne (second id)"],
  ],
  "gate",
);
// Spectralize (5123 attr 2, Ghost, 10): the library form would be the same as the Water and Dark ones, but the L2
// battle twin cannot reach it: the scenario foe is a Normal type, so a Ghost move never lands and the attr is never
// evaluated. Legacy until the harness has a foe-species axis (request in requests/B03.md).
bindLegacyClosure(
  5123,
  2,
  "Spectralize (Ghost user, Ghost move, 10): the layout is the same as Hydrate and Deviate, but no L2 scenario can reach it (every foe the harness offers is Normal and immune to Ghost moves); needs a foe-species axis in the L2 harness (request in requests/B03.md)",
  "gate",
);
// `user.isOfType(DARK) && user.getMoveType(move) === DARK ? 10 : 0`
bindEach(
  {
    all: [
      damaging,
      roll(10),
      { id: "mon.has-type", who: "holder", type: "DARK" },
      { id: "move.type", type: "DARK", effective: true },
    ],
  },
  [
    [5501, 2, "Deviate"],
    [5714, 3, "Mob Boss"],
  ],
  "gate",
);
// `hangry(user) && user.getMoveType(move) === DARK && user.isOfType(DARK) ? 10 : 0`, hangry = `user.getFormKey() === "hangry"`
bindEach(
  {
    all: [
      damaging,
      roll(10),
      { id: "mon.in-form", who: "holder", key: "hangry" },
      { id: "move.type", type: "DARK", effective: true },
      { id: "mon.has-type", who: "holder", type: "DARK" },
    ],
  },
  [[5486, 12, "Two-Faced"]],
  "gate",
);

// Stench and Pungency: `!move.hasAttr('FlinchAttr') && !move.hitsSubstitute(user, target) ? 10 : 0`. One draw either way,
// and `d < (cond ? 10 : 0)` is `d < 10 && cond`, so the move test sits after the roll. move.has-flinch-effect is the same
// `move.hasAttr("FlinchAttr")`; move.hits-substitute calls `move.hitsSubstitute(moveUser, defender)` with the holder as
// the move user and the foe as the defender (the closure's user and target).
bindEach(
  { all: [damaging, roll(10), { not: { id: "move.has-flinch-effect" } }, { not: { id: "move.hits-substitute" } }] },
  [
    [1, 0, "Stench"],
    [6085, 0, "Pungency"],
  ],
  "gate",
);

// `cond ? 100 : 0`: the original STILL draws randBattleSeedInt(100) at 100, so the roll keeps its draw (alwaysRoll).
const alwaysRoll = { id: "rng.chance", pct: 100, alwaysRoll: true };
const isMove = (moveId: string): unknown => ({ id: "move.is-move", moveId });
bindEach(
  { all: [damaging, alwaysRoll, { any: [isMove("EXPLOSION"), isMove("SELF_DESTRUCT"), isMove("MISTY_EXPLOSION")] }] },
  [[5318, 2, "Balloon Bomb"]],
  "gate",
);
// `user.getMoveType(move) === ICE ? 100 : 0`: move.type with effective is `moveUser.getMoveType(move)`, the holder.
bindEach(
  { all: [damaging, alwaysRoll, { id: "move.type", type: "ICE", effective: true }] },
  [[5680, 0, "Hollow Ice Zone"]],
  "gate",
);
// `move?.id === FLYING_PRESS ? 100 : 0`
bindEach({ all: [damaging, alwaysRoll, isMove("FLYING_PRESS")] }, [[5663, 1, "Wrestle Showman"]], "gate");

// `move.hasFlag(FLAG) ? N : 0`: the plain flag, move.inherent-flag (the same `hasFlag`; move.flag would ask
// doesFlagEffectApply, which also honours flag injectors).
const inherentFlag = (flag: string): unknown => ({ id: "move.inherent-flag", flag });
bindEach({ all: [damaging, roll(50), inherentFlag("BITING_MOVE")] }, [[5395, 0, "Frostmaw"]], "gate");
bindEach(
  { all: [damaging, roll(50), inherentFlag("SLICING_MOVE")] },
  [
    [5438, 0, "Deep Cuts"],
    [5942, 0, "Puncture"],
  ],
  "gate",
);
bindEach({ all: [damaging, roll(50), inherentFlag("KICKING_MOVE")] }, [[5651, 0, "Sharp Talons"]], "gate");
bindEach({ all: [damaging, roll(30), inherentFlag("PUNCHING_MOVE")] }, [[5718, 1, "Icicle Fist"]], "gate");

// =============================================================================================
// PostAttackAbilityGiveAbAttr (Tier B). Slot "gate": a damaging move that makes contact.
// =============================================================================================
bindEach({ all: [damaging, contact] }, [[5377, 5, "Blood Stain"]], "gate");

// =============================================================================================
// PostDefendStealHeldItemAbAttr (Tier A). Slot ctor:0, a PokemonDefendCondition (target, user, move):
// `move.doesFlagEffectApply({ flag: MAKES_CONTACT, user, target })` with user = the attacker.
// =============================================================================================
bindEach({ id: "move.flag", flag: "MAKES_CONTACT" }, [[124, 0, "Pickpocket"]], "ctor:0");

// =============================================================================================
// SynchronizeStatusAbAttr (Tier B). Slot "gate": the status carried by the dispatch is Burn, Paralysis, Poison or Toxic.
// =============================================================================================
// `syncStatuses.has(effect)` is exactly status.just-set { BURN, PARALYSIS, POISON, TOXIC } (frame.status = the dispatch's
// `effect`; completion-rebinds.test.ts compares the two for every status), but the L1 attr differential has no
// engine-parameter builder for event.got-status, and a rebuildable Tier B gate without one fails L1. Legacy until the
// harness has the builder.
bindLegacyClosure(
  28,
  1,
  "Synchronize: the gate is `syncStatuses.has(effect)`, which is status.just-set { BURN, PARALYSIS, POISON, TOXIC }; it stays legacy until the L1 harness has an engine-parameter builder for event.got-status (a rebuilt Tier B gate needs one to be proven)",
  "gate",
);

// =============================================================================================
// PostVictoryFormChangeAbAttr (Tier A). Slot ctor:0 is a form function (pokemon) => form number, not a yes/no closure.
// =============================================================================================
bindLegacyClosure(
  210,
  0,
  "Battle Bond (Greninja): the closure is `() => 2`, a form NUMBER; the library has no 'I am already in my target form' atom and no form-function slot (request in requests/B03.md)",
  "ctor:0",
);
bindLegacyClosure(
  210,
  3,
  "Battle Bond (other species): the closure is `getBattleBondTargetFormIndex(p) ?? p.formIndex`, read from the species' form-change table; needs the same atom and slot as attr 0 (request in requests/B03.md)",
  "ctor:0",
);

// =============================================================================================
// CopyFaintedAllyAbilityAbAttr (Tier B). Slot "gate": `pokemon.isPlayer() === victim.isPlayer()`, the fainted Pokemon is
// on my side. side.is "ally" is `other !== holder && same side`; adding "self" gives exactly `same side` (the original
// is also true when the victim is the holder itself).
// =============================================================================================
bindEach(
  {
    any: [
      { id: "side.is", kind: "self" },
      { id: "side.is", kind: "ally" },
    ],
  },
  [[222, 0, "Receiver"]],
  "gate",
);

// =============================================================================================
// IgnoreOpponentStatStagesAbAttr (Tier A, chunk 2). Optional slot ctor:1, `opponentCondition(opponent)`. Only the two
// "trapped foe" abilities pass one; the other eight need no binding.
// =============================================================================================
// `opponent => opponent.getTag(TrappedTag) !== undefined`. The slot is ctx "holder", so the foe the class passes is the
// frame's holder; tag.trapped is `!!holder.getTag(TrappedTag)` (getTag returns a tag object or undefined).
bindEach(
  { id: "tag.trapped", who: "holder" },
  [
    [5110, 1, "Grip Pincer (Defense and Sp. Def ignored while the foe is trapped)"],
    [5354, 3, "Venoblaze Pincers (Defense and Sp. Def ignored while the foe is trapped)"],
  ],
  "ctor:1",
);

// =============================================================================================
// Chunk 3. PostSummonRemoveBattlerTagAbAttr (Tier B). Slot "gate": `immuneTags.some(t => !!pokemon.getTag(t))`, spelled as
// an `any` over `tag.has` (`pokemon.getTag(BattlerTagType[tag]) !== undefined`, the same test). The list of effects is
// the constructor argument of each user, read from the live attr.
// =============================================================================================
const tagHas = (tag: string): unknown => ({ id: "tag.has", who: "holder", tag });
// Oblivious: Infatuation and Taunt
bindEach({ any: [tagHas("INFATUATED"), tagHas("TAUNT")] }, [[12, 1, "Oblivious"]], "gate");
// Own Tempo: Confusion
bindEach({ any: [tagHas("CONFUSED")] }, [[20, 1, "Own Tempo"]], "gate");

// =============================================================================================
// PostSummonHealStatusAbAttr (Tier B). Slot "gate": the status I have is one of the listed ones (the list of every user is
// non-empty, so the 'empty list = any status' branch of the class is not used by anyone). `status.has` reads
// `pokemon.status?.effect === StatusEffect[status]`; the class's own residual 'I have a status at all' stays in the class.
// =============================================================================================
const statusHas = (status: string): unknown => ({ id: "status.has", who: "holder", status });
const anyOf = (...statuses: string[]): unknown => ({ any: statuses.map(statusHas) });
// paralysis: Limber, Steadfast, Superheavy
bindEach(
  anyOf("PARALYSIS"),
  [
    [7, 1, "Limber"],
    [80, 2, "Steadfast"],
    [5549, 2, "Superheavy"],
  ],
  "gate",
);
// sleep: Insomnia, Vital Spirit, Brainpower
bindEach(
  anyOf("SLEEP"),
  [
    [15, 1, "Insomnia"],
    [72, 1, "Vital Spirit"],
    [5940, 4, "Brainpower"],
  ],
  "gate",
);
// poison and bad poison: Immunity
bindEach(anyOf("POISON", "TOXIC"), [[17, 1, "Immunity"]], "gate");
// freeze: Magma Armor
bindEach(anyOf("FREEZE"), [[40, 1, "Magma Armor"]], "gate");
// burn: Water Veil (two ids), Water Bubble, Thermal Exchange, Purifying Waters, Flame Bubble, Thermal Entropy
bindEach(
  anyOf("BURN"),
  [
    [41, 1, "Water Veil"],
    [5947, 1, "Water Veil (second id)"],
    [199, 3, "Water Bubble"],
    [270, 2, "Thermal Exchange"],
    [5231, 2, "Purifying Waters"],
    [5368, 3, "Flame Bubble"],
    [5711, 2, "Thermal Entropy"],
  ],
  "gate",
);

// =============================================================================================
// DownloadAbAttr (Tier B). Slot "gate": `enemyDef <= enemySpDef`, the foes' rounded average Defense is not higher than
// their rounded average Sp. Def (a tie is true). foe.average-defense-not-higher recomputes the same rounded sums over the
// adjacent foes and also answers "a foe exists and both averages are above 0", which is the class's residual: whenever the
// gate is read (in apply, after the residual passed) the two answers are equal.
// =============================================================================================
bindEach({ id: "foe.average-defense-not-higher" }, [[88, 0, "Download"]], "gate");

// =============================================================================================
// PostSummonFormChangeAbAttr (Tier A). Slot ctor:0 is a FORM FUNCTION (pokemon) => form number, not a yes/no closure. The
// class only asks `formFunc(p) !== p.formIndex` ("the form I should have is not my form"), so the yes/no rule behind each
// function is written below as the gate it will become. None can be bound yet: the library has no slot kind that compiles a
// yes/no rule into a form function ("form function" request, chunk 1), no `mon.form-number` atom (the closures compare the
// form NUMBER, `mon.in-form` compares the form KEY text), no `mon.level` atom (Schooling) and no whole-percent HP rounding (the
// closures call `getHpRatio()`, which rounds to the nearest 1%, so `hp.at-most` exact differs at 50.1%). Requests: requests/B03.md.
// =============================================================================================
// Zen Mode (161 attr 1): formFunc = hp <= 0.5 ? 1 : 0.
//   gate = any[ all[hp.at-most 50% whole-percent, not form-number 1], all[not hp.at-most 50% whole-percent, not form-number 0] ]
bindLegacyClosure(
  161,
  1,
  "Zen Mode: the form function is `hp <= 0.5 ? 1 : 0`; needs the atom mon.form-number (the closure compares the form number, mon.in-form compares the form key) and the form-function slot (requests/B03.md)",
  "ctor:0",
);
// Shields Down (197 attr 1): formFunc = formIndex >= 7 ? formIndex : formIndex % 7 + (hp <= 0.5 ? 7 : 0).
//   (below form 7 the target is formIndex + 7 at or below half HP and formIndex itself above it; from form 7 up it is formIndex)
//   gate = all[ form-number < 7, hp.at-most 50% whole-percent ]
bindLegacyClosure(
  197,
  1,
  "Shields Down: the form function is `formIndex >= 7 ? formIndex : formIndex % 7 + (hp <= 0.5 ? 7 : 0)`, arithmetic on the form number; needs mon.form-number (with a cmp and a number) and the form-function slot (requests/B03.md)",
  "ctor:0",
);
// Schooling (208 attr 1): formFunc = level < 20 || hp <= 0.25 ? 0 : 1.
//   gate = any[ all[any[level < 20, hp.at-most 25%], not form-number 0], all[not any[level < 20, hp.at-most 25%], not form-number 1] ]
bindLegacyClosure(
  208,
  1,
  "Schooling: the form function is `level < 20 || hp <= 0.25 ? 0 : 1`; needs the atoms mon.level and mon.form-number and the form-function slot (requests/B03.md)",
  "ctor:0",
);
// Power Construct (211 attr 1): formFunc = formIndex + 2, only ever asked when the attr-level condition
// `hp <= 0.5 && (formIndex is 2 or 3)` holds (that condition is carried verbatim on the rebuild, see the `extra` slot request).
//   gate = always true once the attr-level condition holds, because `formIndex + 2` never equals `formIndex`
bindLegacyClosure(
  211,
  1,
  "Power Construct: the form function is `formIndex + 2` (always a different form once the attr-level HP and form condition holds); needs the form-function slot and the extra slot (requests/B03.md)",
  "ctor:0",
);
// Ice Face (248 attr 2): formFunc = () => 0, attr-level condition = Hail or Snow weather (not suppressed).
//   gate = not form-number 0
bindLegacyClosure(
  248,
  2,
  "Ice Face: the form function is `() => 0`; needs mon.form-number and the form-function slot, and the attr-level weather condition needs the extra slot (requests/B03.md)",
  "ctor:0",
);
// Tera Shift (307 attr 0): formFunc = getFormKey() ? 0 : 1.
//   gate = any[ all[not in-form "", not form-number 0], all[in-form "", not form-number 1] ]
bindLegacyClosure(
  307,
  0,
  "Tera Shift: the form function is `getFormKey() ? 0 : 1`; needs mon.form-number (to compare the number it returns) and the form-function slot (requests/B03.md)",
  "ctor:0",
);
// Revelation (5586 attr 1): formFunc = hp > 0.25 ? revelationIndex : (formIndex === revelationIndex ? 0 : formIndex).
//   gate = all[ hp above 25%, not form-number revelationIndex ] or all[ hp at most 25%, form-number revelationIndex ]
bindLegacyClosure(
  5586,
  1,
  "Revelation: the form function is `hp > 0.25 ? revelationIndex : (formIndex === revelationIndex ? 0 : formIndex)`, with a form number found at start-up; needs mon.form-number and the form-function slot (requests/B03.md)",
  "ctor:0",
);
