/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Instance bindings of batch B11 (spec 2.1). Chunk 3 of 5: ReflectDamageOnDefendAbAttr, RemoveScreensOnTypedAttackAbAttr,
// RepeatMovePowerBoostAbAttr, SandStatusImmunityAbAttr, SandSecondaryEffectImmunityAbAttr, SePriorityBonusAbAttr,
// SelfDamageOnAttackAbAttr and SelfHighestStatBoostOnSummonAbAttr.
//
// Every line was read by hand from the live attr (the dump of `condition` and the constructor options) and mapped to the atom that
// calls the SAME engine predicate, or marked as a legacy closure with the reason. `attrIndex` is the position in `ability.attrs`.
// Other chunks of B11 add their bindings below the chunk 3 section.
import { bindCondition, bindLegacyClosure } from "#data/elite-redux/ability-studio/bindings";

// ---------------------------------------------------------------------------------------------------------------
// ReflectDamageOnDefendAbAttr, slot ctor:1, a PokemonDefendCondition (holder, attacker, move). The holder of the frame is the
// defender and `other` is the attacker.
//   Soul Linker: `(_t, attacker) => !(exception != null && attacker?.hasAbility(exception))` with the exception being Soul Linker
//   (`ER_ID_MAP.abilities[332]`, ErAbilityId.SOUL_LINKER 5070). This IS not(mon.has-ability { other }): the atom calls
//   `other?.hasAbility(id) ?? false` and resolves the ER name SOUL_LINKER to 5070.
const NOT_SOUL_LINKER = { not: { id: "mon.has-ability", who: "other", ability: "SOUL_LINKER" } };
bindCondition(5070, 0, NOT_SOUL_LINKER, "ctor:1");

// ---------------------------------------------------------------------------------------------------------------
// RemoveScreensOnTypedAttackAbAttr, slot gate. `pokemon.getMoveType(move) === moveType` is move.type with effective true
// (`moveUser.getMoveType(move)`); gateParams writes the live `type` into the atom.
//   Warrior's Spear: Fighting. Its attr-level condition `holder.isOfType(FIGHTING)` is not a constructor slot (recomposeAttr copies it).
bindCondition(5730, 3, { block: "move.type", params: { type: "FIGHTING", effective: true } }, "gate");

// ---------------------------------------------------------------------------------------------------------------
// RepeatMovePowerBoostAbAttr, slot ctor:1, a PokemonAttackCondition.
//   Rhythmic: `(_p, _t, move) => move.hasFlag(SOUND_BASED)`, the move's own bit = move.inherent-flag (`frame.move?.hasFlag(flag)`).
//   move.flag would ask `doesFlagEffectApply`, which also counts flags that abilities inject, so it is not the same predicate.
bindCondition(5344, 0, { id: "move.inherent-flag", flag: "SOUND_BASED" }, "ctor:1");

// ---------------------------------------------------------------------------------------------------------------
// SandStatusImmunityAbAttr (slot ctor:0) and SandSecondaryEffectImmunityAbAttr (slot gate): `sandActive()`, a sandstorm that is NOT
// suppressed (`weather.weatherType === SANDSTORM && !weather.isEffectSuppressed()`). This IS field.weather-in-effect with the one
// weather SANDSTORM (`!!w && !w.isEffectSuppressed() && weathers.includes(w.weatherType)`): both pure, other clause order only.
//   Desert Cloak (5148) and Dune Veil (5604).
const SANDSTORM_IN_EFFECT = { id: "field.weather-in-effect", weathers: "SANDSTORM" };
for (const abilityId of [5148, 5604]) {
  bindCondition(abilityId, 0, SANDSTORM_IN_EFFECT, "ctor:0");
  bindCondition(abilityId, 1, SANDSTORM_IN_EFFECT, "gate");
}

// ---------------------------------------------------------------------------------------------------------------
// SePriorityBonusAbAttr, slot ctor:1, a PokemonAttackCondition whose target is the FIRST opposing Pokemon (the class wrapper picks it
// and keeps the no-foe and throwing nets). Overzealous: `target.getMoveEffectiveness(user, move) >= 2` = move.effectiveness gte 2.
bindCondition(5529, 0, { block: "move.effectiveness", params: { cmp: "gte", n: 2 } }, "ctor:1");

// ---------------------------------------------------------------------------------------------------------------
// SelfDamageOnAttackAbAttr, slot ctor:1, a PokemonAttackCondition. With the soul-link rules off the default is `() => true`.
//   Super Strain (5217) and Blood Price (5264): always.
bindCondition(5217, 1, { all: [] }, "ctor:1");
bindCondition(5264, 1, { all: [] }, "ctor:1");
//   Soul Linker (5070): the target has NOT fainted (`target?.isFainted()` answers false first) and is not another Soul Linker. With no
//   target both atoms answer no, so the group answers yes, as the closure does.
bindCondition(5070, 1, { all: [{ not: { id: "mon.fainted", who: "other" } }, NOT_SOUL_LINKER] }, "ctor:1");

// ---------------------------------------------------------------------------------------------------------------
// SelfHighestStatBoostOnSummonAbAttr, slot ctor:1, an AbAttrCondition (holder). The weather list test `weather?.weatherType` in the
// list equals an OR of field.weather (arena.weatherType is `weather?.weatherType ?? NONE`); no list at all is always true.
//   Sun Worship: Sun or Extremely harsh sunlight.        Sea Guardian: Rain or Heavy rain.        Greater Spirit: Fog or Eerie fog.
bindCondition(
  5117,
  0,
  {
    any: [
      { block: "field.weather", params: { weather: "SUNNY" } },
      { block: "field.weather", params: { weather: "HARSH_SUN" } },
    ],
  },
  "ctor:1",
);
bindCondition(
  5094,
  0,
  {
    any: [
      { block: "field.weather", params: { weather: "RAIN" } },
      { block: "field.weather", params: { weather: "HEAVY_RAIN" } },
    ],
  },
  "ctor:1",
);
bindCondition(
  5329,
  0,
  {
    any: [
      { block: "field.weather", params: { weather: "FOG" } },
      { block: "field.weather", params: { weather: "EERIE_FOG" } },
    ],
  },
  "ctor:1",
);
//   Majestic Moth, Berserk DNA, Turf War (attr 1): no weather and no terrain list = always.
bindCondition(5068, 0, { all: [] }, "ctor:1");
bindCondition(5258, 0, { all: [] }, "ctor:1");
bindCondition(5608, 1, { all: [] }, "ctor:1");

// =============================================================================================================================
// CHUNK 1 of 5: PostTurnFoeStatDropAbAttr, PostTurnRandomPureTypeAbAttr, PostTurnScriptedMoveAbAttr,
// PostVictoryClearRechargeAbAttr, PostWeatherMoveFollowUpAbAttr, AllyFaintPowerBoostTriggerAbAttr, AllyFaintPowerBoostAbAttr and
// AllyFaintPowerBoostExpireAbAttr. Read by hand from the live attrs (the dump of every user and its fields).
// PostTurnFoeStatDropAbAttr and PostTurnRandomPureTypeAbAttr have no condition slot, so nothing is bound for them.
// =============================================================================================================================

// ---------------------------------------------------------------------------------------------------------------
// PostTurnScriptedMoveAbAttr, slot gate: `turn > 0 && turn % everyNTurns === 0` on `tempSummonData.turnCount`. Both users have
// everyNTurns 2 (a locked setting, so no gateParams). This IS time.turn-count-multiple n 2 (the same expression on the holder).
//   Sumo Wrestler (5638) and Cool Exit (5641).
const EVERY_OTHER_TURN = { id: "time.turn-count-multiple", n: 2 };
bindCondition(5638, 0, EVERY_OTHER_TURN, "gate");
bindCondition(5641, 0, EVERY_OTHER_TURN, "gate");

// ---------------------------------------------------------------------------------------------------------------
// PostVictoryClearRechargeAbAttr, slot gate: `pokemon.getTag(BattlerTagType.RECHARGING) !== undefined`. This IS the atom tag.has
// (`target.getTag(BattlerTagType[tag]) !== undefined`, the same call with the same enum value) on the holder.
//   Rampage (5013), Berserker Rage (5211 attr 2), Master Hand (5387 attr 1), Raging Goddess (5424), Qigong (5463),
//   Drake Of Rage (5512 attr 1) and Going Berserk (5693 attr 1).
const RECHARGING = { block: "tag.has", params: { who: "holder", tag: "RECHARGING" } } as const;
bindCondition(5013, 0, RECHARGING, "gate");
bindCondition(5211, 2, RECHARGING, "gate");
bindCondition(5387, 1, RECHARGING, "gate");
bindCondition(5424, 0, RECHARGING, "gate");
bindCondition(5463, 0, RECHARGING, "gate");
bindCondition(5512, 1, RECHARGING, "gate");
bindCondition(5693, 1, RECHARGING, "gate");

// ---------------------------------------------------------------------------------------------------------------
// PostWeatherMoveFollowUpAbAttr, slot gate: `source.getBattlerIndex() === pokemon.getBattlerIndex()` (the mover is the holder,
// side.is self: the frame's `other` is `params.source`) AND `move.getMove().hasAttr("WeatherChangeAttr")` (move.sets-weather; the
// frame's `move` is `params.move.getMove()`). The index test is the identity test here: the dispatch only reaches Pokemon on the
// field, and two Pokemon on the field never share a battler index.
//   Forecast (59, attr 3).
bindCondition(59, 3, { all: [{ id: "side.is", kind: "self" }, { id: "move.sets-weather" }] }, "gate");

// ---------------------------------------------------------------------------------------------------------------
// AllyFaintPowerBoostTriggerAbAttr, slot gate: `victim.id !== pokemon.id && victim.isPlayer() === pokemon.isPlayer()`. In the
// PostKnockOut frame `other` is the victim, so this IS side.is ally (`other !== holder && other.isPlayer() === holder.isPlayer()`).
//   Avenger (5030 attr 0) and Cursed Spirit (6095 attr 1).
bindCondition(5030, 0, { block: "side.is", params: { kind: "ally" } }, "gate");
bindCondition(6095, 1, { block: "side.is", params: { kind: "ally" } }, "gate");

// ---------------------------------------------------------------------------------------------------------------
// AllyFaintPowerBoostAbAttr (slot ctor:1, a PokemonAttackCondition) and AllyFaintPowerBoostExpireAbAttr (slot gate): both read the
// holder's private Symbol timer (`isActive(pokemon)`), which the trigger attr arms. No library atom can read it (request R-B11-C1-09).
//   Avenger (5030: boost attr 1, expire attr 2) and Cursed Spirit (6095: boost attr 2, expire attr 3).
const TIMER_REASON =
  "The condition is 'the holder's teammate-faint boost timer is running', a private per-Pokemon Symbol number armed by the trigger attr. No library atom can read a timed effect. Needs an atom 'my timed effect is running' with the matching arm and tick-down effects (R-B11-C1-09, R-B11-C1-10, R-B11-C1-11).";
bindLegacyClosure(5030, 1, TIMER_REASON, "ctor:1");
bindLegacyClosure(6095, 2, TIMER_REASON, "ctor:1");
bindLegacyClosure(5030, 2, TIMER_REASON, "gate");
bindLegacyClosure(6095, 3, TIMER_REASON, "gate");

// =============================================================================================================================
// CHUNK 2 of 5: PreFaintReviveAbAttr, PostSummonRetrieverSnapshotAbAttr, PreSwitchOutItemRestoreAbAttr,
// PreemptivePriorityCounterAbAttr, PriorityModifierAbAttr, RechargeChargedOnElectricTerrainAbAttr,
// RechargeChargedOnElectricKoAbAttr and RecoilDamageMultiplierAbAttr. Read by hand from the live attrs (the dump of every user, its
// options object and its position in `ability.attrs`).
// PostSummonRetrieverSnapshotAbAttr, PreemptivePriorityCounterAbAttr and RecoilDamageMultiplierAbAttr have no condition slot, so nothing
// is bound for them (Surprise!'s fog test is an attr-level condition that recomposeAttr carries over).
// =============================================================================================================================

// ---------------------------------------------------------------------------------------------------------------
// PreFaintReviveAbAttr, slot gate: `matchesGate(hp / maxHp, isFullHp())`. Lucky Halo (5426 attr 1) is built with
// `{ kind: "hp-threshold", threshold: 0 }`: `hp / maxHp >= 0` is true at every HP, so the gate is an always-true condition. (Its usage
// policy, the first hit of the battle, is the `firstHitsOnly` setting of the residual, not part of the gate.)
bindCondition(5426, 1, { all: [] }, "gate");

// ---------------------------------------------------------------------------------------------------------------
// PreSwitchOutItemRestoreAbAttr, slot gate: `ateBerry || canRestoreItem`, with
//   ateBerry = `summonData.berriesEatenLast.length > 0` and canRestoreItem = `getHeldItems().length === 0 && memory.length > 0`.
// item.none is the second half's first test (`getHeldItems().length === 0`), but the berry record and the remembered-items memory have no
// atom, and one gate slot holds one binding, so the whole gate is a legacy closure (requests R-B11-C2-04 and R-B11-C2-05).
//   Retriever (5244, attr 1).
bindLegacyClosure(
  5244,
  1,
  "The gate is 'a berry was eaten (summonData.berriesEatenLast is not empty) OR I hold nothing and remember items from entry'. The library has item.none for 'I hold nothing' but no atom for the eaten-berry record or for the remembered-items memory, and one gate holds one binding. Needs the two atoms (R-B11-C2-04, R-B11-C2-05).",
  "gate",
);

// ---------------------------------------------------------------------------------------------------------------
// PriorityModifierAbAttr, slot gate: `matchesFilter(filter, holder, move) && matchesCondition(condition, holder)`.
//   type filter: `holder.getMoveType(move) === type`  = move.type with effective true (`matchesAbilityStudioMoveFilter(moveUser, move,
//     { type })`, the same call; moveUser is the holder in the priority frame).
//   full-hp condition: `holder.isFullHp()` = hp.full on the holder (the same call).
//   maxBasePower filter: `!(move.power > n)` = move.power lte n (a status move has power -1 and qualifies in both).
//   The tests run filter first, then condition, and `all` keeps that order.
const FULL_HP = { block: "hp.full", params: { who: "holder" } } as const;
const movesOfType = (type: string) => ({ block: "move.type", params: { type, effective: true } }) as const;
const typeAtFullHp = (type: string) => ({ all: [movesOfType(type), FULL_HP] }) as const;
//   Galeforce Wings (5624) and Sky Sovereign (20023): Flying moves, no HP condition.
bindCondition(5624, 0, movesOfType("FLYING"), "gate");
bindCondition(20023, 0, movesOfType("FLYING"), "gate");
//   Flaming Soul (5089) and Flame Bubble (5368 attr 4): Fire moves at full HP.
bindCondition(5089, 0, typeAtFullHp("FIRE"), "gate");
bindCondition(5368, 4, typeAtFullHp("FIRE"), "gate");
//   Frozen Soul (5100): Ice.   Volt Rush (5166) and Ultra Recon Hunter (20002 attr 1): Electric.   Early Grave (5251): Ghost.
//   Stygian Rush (5279): Dark.   Tidal Rush (5281) and Ebb and Flow (6073): Water.   Pretty Privilege (5332): Fairy. All at full HP.
bindCondition(5100, 0, typeAtFullHp("ICE"), "gate");
bindCondition(5166, 0, typeAtFullHp("ELECTRIC"), "gate");
bindCondition(20002, 1, typeAtFullHp("ELECTRIC"), "gate");
bindCondition(5251, 0, typeAtFullHp("GHOST"), "gate");
bindCondition(5279, 0, typeAtFullHp("DARK"), "gate");
bindCondition(5281, 0, typeAtFullHp("WATER"), "gate");
bindCondition(6073, 0, typeAtFullHp("WATER"), "gate");
bindCondition(5332, 0, typeAtFullHp("FAIRY"), "gate");
//   Perfectionist (5026 attr 1): moves with 25 base power or less, no HP condition.
bindCondition(5026, 1, { block: "move.power", params: { cmp: "lte", n: 25 } }, "gate");
//   Punching or sound moves at full HP: `move.hasFlag(flag)`, the move's own bit = move.inherent-flag (`frame.move?.hasFlag(flag)`),
//   then `holder.isFullHp()`, in that order. move.flag would ask doesFlagEffectApply, which also counts flags that abilities inject.
const ownFlagAtFullHp = (flag: string) => ({ all: [{ id: "move.inherent-flag", flag }, FULL_HP] }) as const;
//   Blitz Boxer (5015): punching moves.   Presto (5468) and Siren's Song (20015): sound moves.
bindCondition(5015, 0, ownFlagAtFullHp("PUNCHING_MOVE"), "gate");
bindCondition(5468, 0, ownFlagAtFullHp("SOUND_BASED"), "gate");
bindCondition(20015, 0, ownFlagAtFullHp("SOUND_BASED"), "gate");
//   Accuracy limit: `move.accuracy >= 0 && move.accuracy < 80` (an always-hit move, accuracy -1, never qualifies) = move.accuracy lt 80
//   (`accuracy >= 0 && compare(accuracy, lt, 80)`).
//   Sighting System (5106 attr 1) and Iron Barrage (5132 attr 2): priority -3.
const ACCURACY_BELOW_80 = { id: "move.accuracy", cmp: "lt", n: 80 };
bindCondition(5106, 1, ACCURACY_BELOW_80, "gate");
bindCondition(5132, 2, ACCURACY_BELOW_80, "gate");

// ---------------------------------------------------------------------------------------------------------------
// RechargeChargedOnElectricTerrainAbAttr, slot gate: `terrain === TerrainType.ELECTRIC` on the terrain slot of the event (the terrain
// that was just set). The atom is field.terrain-just-set (`!!terrains.find(t => t === frame.terrain)`, frame.terrain = `params.terrain`),
// but a gate binding is proven by the L1 attr differential, which needs an engine-parameter builder for event.terrain-changed in the
// shared harness (harness/world.ts PARAM_BUILDERS) and has none, so the gate stays a legacy closure until that builder exists.
//   Generator (5208, attr 1) and Energized (5402, attr 1).
const TERRAIN_REASON =
  "The gate is 'the terrain that just began is Electric Terrain' (the event's own terrain). The atom field.terrain-just-set { terrains: ELECTRIC } is the same expression, but the L1 attr differential that proves a gate binding has no engine-parameter builder for event.terrain-changed (harness/world.ts PARAM_BUILDERS), so the binding cannot be proven yet.";
bindLegacyClosure(5208, 1, TERRAIN_REASON, "gate");
bindLegacyClosure(5402, 1, TERRAIN_REASON, "gate");

// ---------------------------------------------------------------------------------------------------------------
// RechargeChargedOnElectricKoAbAttr, slot gate: the holder's most recent move exists and its PRINTED type is Electric
// (`allMoves[last.move]?.type === ELECTRIC`) = time.last-move-type on the holder (the same expression).
//   Energized (5402, attr 2).
bindCondition(5402, 2, { id: "time.last-move-type", who: "holder", type: "ELECTRIC" }, "gate");

// =================================================================================================================================
// CHUNK 4 of 5: SelfHighestStatMultiplierAbAttr, SelfPersistentBleedAbAttr, SelfSwitchOnMoveTypeAbAttr, SelfSwitchOnStatLowerAbAttr,
// SetFogOnHitAbAttr, SetTargetAbilityOnMoveAbAttr, SkipChargeTurnAbAttr and SpeedBonusToStatAbAttr.
// Every line was read by hand from the live attr (the dump of the fields and the constructor options). `attrIndex` is the position
// in `ability.attrs`.
// =================================================================================================================================

// ---------------------------------------------------------------------------------------------------------------
// SelfHighestStatMultiplierAbAttr, slot ctor:1, an AbAttrCondition (holder): the weather list test `weather?.weatherType` is in the
// list, which equals an OR of field.weather (`arena.weatherType` is `weather?.weatherType ?? NONE`). All users: Attack and Sp. Atk, 1.5.
const SUN = {
  any: [
    { id: "field.weather", weather: "SUNNY" },
    { id: "field.weather", weather: "HARSH_SUN" },
  ],
};
//   Sun or Extremely harsh sunlight: Solar Power (94), Big Leaves (5111 attrs 4 and 5), Rite Of Spring (5503), Photovoltaic (6030).
//   Attr 4 of Big Leaves also carries an attr-level condition (addCondition) that the rebuild copies.
bindCondition(94, 0, SUN, "ctor:1");
bindCondition(5111, 4, SUN, "ctor:1");
bindCondition(5111, 5, SUN, "ctor:1");
bindCondition(5503, 1, SUN, "ctor:1");
bindCondition(6030, 0, SUN, "ctor:1");
//   Sandstorm only: Sand Force (159 attr 1), Sand Bender (5445 attr 3), Sand Fiend (5601 attr 1).
const SAND = { id: "field.weather", weather: "SANDSTORM" };
bindCondition(159, 1, SAND, "ctor:1");
bindCondition(5445, 3, SAND, "ctor:1");
bindCondition(5601, 1, SAND, "ctor:1");
//   Whiteout (5007): Hail or Snow.   Ectoplasm (5325): Fog or Eerie fog.   Raging Storm (5636): Rain or Heavy rain.
bindCondition(
  5007,
  0,
  {
    any: [
      { id: "field.weather", weather: "HAIL" },
      { id: "field.weather", weather: "SNOW" },
    ],
  },
  "ctor:1",
);
bindCondition(
  5325,
  0,
  {
    any: [
      { id: "field.weather", weather: "FOG" },
      { id: "field.weather", weather: "EERIE_FOG" },
    ],
  },
  "ctor:1",
);
bindCondition(
  5636,
  0,
  {
    any: [
      { id: "field.weather", weather: "RAIN" },
      { id: "field.weather", weather: "HEAVY_RAIN" },
    ],
  },
  "ctor:1",
);

// ---------------------------------------------------------------------------------------------------------------
// SelfPersistentBleedAbAttr, slot gate: `!pokemon.getTag(ER_BLEED)` = not(tag.has { holder, ER_BLEED }). Blood Stain (5377, attr 1).
bindCondition(5377, 1, { not: { id: "tag.has", who: "holder", tag: "ER_BLEED" } }, "gate");

// ---------------------------------------------------------------------------------------------------------------
// SelfSwitchOnMoveTypeAbAttr, slot gate: `super.canApply` (the default attack condition: `move.category !== STATUS`) and
// `pokemon.getMoveType(move) === moveType` (move.type with effective true, the same call). gateParams writes the live `type`.
//   Hollow Ice Zone (5680, attr 1): Ice.
bindCondition(5680, 1, { all: [{ id: "move.damaging" }, { id: "move.type", type: "ICE", effective: true }] }, "gate");

// ---------------------------------------------------------------------------------------------------------------
// SelfSwitchOnStatLowerAbAttr, slot gate, in the class order: the once-per-battle memory (the per-wave Set under the key the class
// writes itself), then `stages < 0`. Tactical Retreat (5282).
bindCondition(
  5282,
  0,
  {
    all: [
      { id: "time.once-per", scope: "wave", key: "erTacticalRetreat.used" },
      { id: "stage.just-changed", direction: "lowered" },
    ],
  },
  "gate",
);

// ---------------------------------------------------------------------------------------------------------------
// SetFogOnHitAbAttr, slot gate: `move?.is("AttackMove")` and the active weather is not the weather to set. Both clauses now have
// atoms (move.is-attack-move, not field.weather), but the binding would offer this attr for Unpack as effect.set-weather, which is not
// the class's apply, so it stays a legacy closure until the declaration's effect is corrected (completion plan B11, SETFOG-EFFECT).
//   Fog Machine (5606): Eerie fog.
bindLegacyClosure(
  5606,
  0,
  "The gate is 'the move is an attack (move.is-attack-move) and the weather is not already up (not field.weather)'. Both atoms exist, but bound, the rule would be offered for Unpack as effect.set-weather, which is not the class's apply (that block refuses a lasting weather and works out its own turns; the class calls trySetWeather). Waits for the declaration's effect fix (completion plan B11, SETFOG-EFFECT).",
  "gate",
);

// ---------------------------------------------------------------------------------------------------------------
// SetTargetAbilityOnMoveAbAttr, slot gate: `move.id === moveId` = move.is-move. Temporal Rupture (5531): Roar of Time. The setting
// `move` is read-only, so the move lives in the atom only.
bindCondition(5531, 0, { id: "move.is-move", moveId: "ROAR_OF_TIME" }, "gate");

// ---------------------------------------------------------------------------------------------------------------
// SkipChargeTurnAbAttr, slot gate: any of the four charging tags is present on the holder. Accelerate (5205, attr 0).
bindCondition(
  5205,
  0,
  {
    any: [
      { id: "tag.has", who: "holder", tag: "CHARGING" },
      { id: "tag.has", who: "holder", tag: "UNDERGROUND" },
      { id: "tag.has", who: "holder", tag: "UNDERWATER" },
      { id: "tag.has", who: "holder", tag: "FLYING" },
    ],
  },
  "gate",
);

// ---------------------------------------------------------------------------------------------------------------
// SpeedBonusToStatAbAttr, slot ctor:1, a PokemonAttackCondition called as (holder, null, move). With no filter the default test is
// always true; with a contact filter it tests the move's RAW contact bit (`move.hasFlag(MAKES_CONTACT)`).
//   Every move: Slipstream (5398 attrs 0, 1), Max Acceleration (5379 attrs 1, 2), Mach 3 (5635 attrs 2, 3), Sky Sovereign (20023 attrs
//   1, 2), Power Core (5105 attrs 0, 1), Unstable Core (5721 attrs 0, 1), Sleek Scales (5731 attrs 0, 1).
for (const [abilityId, attrIndexes] of [
  [5398, [0, 1]],
  [5379, [1, 2]],
  [5635, [2, 3]],
  [20023, [1, 2]],
  [5105, [0, 1]],
  [5721, [0, 1]],
  [5731, [0, 1]],
] as const) {
  for (const attrIndex of attrIndexes) {
    bindCondition(abilityId, attrIndex, { all: [] }, "ctor:1");
  }
}
//   Contact moves only (`move.hasFlag(MAKES_CONTACT)`, the RAW bit) = move.inherent-flag (`frame.move?.hasFlag(flag)`, needs only the
//   move slot); non-contact only = its negation. The class asks the test only when a move is passed, so the atom always has its move.
//   Speed Force (5093 attrs 0, 1, 2), Juggernaut (5059 attr 0), Iron Giant (5386 attr 3), Sumo Guard (5637 attr 0), Blur (5510 attrs 0, 1).
const CONTACT_MOVE = { id: "move.inherent-flag", flag: "MAKES_CONTACT" };
for (const [abilityId, attrIndexes] of [
  [5093, [0, 1, 2]],
  [5059, [0]],
  [5386, [3]],
  [5637, [0]],
  [5510, [0, 1]],
] as const) {
  for (const attrIndex of attrIndexes) {
    bindCondition(abilityId, attrIndex, CONTACT_MOVE, "ctor:1");
  }
}
//   Moves that do NOT make contact: Terminal Velocity (5275 attrs 0, 1), Impulse (5274 attrs 0, 1), Elude (5511 attrs 0, 1).
for (const [abilityId, attrIndexes] of [
  [5275, [0, 1]],
  [5274, [0, 1]],
  [5511, [0, 1]],
] as const) {
  for (const attrIndex of attrIndexes) {
    bindCondition(abilityId, attrIndex, { not: CONTACT_MOVE }, "ctor:1");
  }
}

// ===============================================================================================================
// Chunk 5 of 5: StabAddAbAttr, StabSuppressAuraAbAttr, StatBlendAbAttr and StatChangeOnAttackAbAttr.
// Same rule as above: every line was read by hand from the live attr dump and mapped to the atom that calls the SAME engine predicate,
// or marked as a legacy closure with the reason.

// ---------------------------------------------------------------------------------------------------------------
// StabAddAbAttr, slot ctor:1 (which moves) and slot ctor:2 (the move's type is not one of my own types), both PokemonAttackConditions
// called as (holder, target, move).
//   ctor:1 is `pokemon.getMoveType(move) === targetType` (no target type: always true) = move.type with effective true
//   (`moveUser.getMoveType(move)`). ctor:2 is `!pokemon.getTypes(false, false).includes(pokemon.getMoveType(move))` = not
//   move.type-is-mine with includeTera false (`holder.getTypes(includeTera, false).includes(holder.getMoveType(move))`; the attack
//   adapter's holder is the class's `pokemon`, and calc.move-power always passes the move).
const OFF_TYPE = { not: { id: "move.type-is-mine", includeTera: false } };
// [abilityId, attrIndex, type or "ANY"]; every user has the multiplier 1.5.
for (const [abilityId, attrIndex, type] of [
  [5017, 1, "FIRE"], // Immolate
  [5025, 0, "ANY"], // Mystic Power
  [5029, 0, "ICE"], // Aurora Borealis
  [5035, 0, "WATER"], // Amphibious
  [5038, 1, "FIGHTING"], // Fighting Spirit
  [5046, 1, "GROUND"], // Tectonize
  [5053, 1, "WATER"], // Hydrate
  [5063, 1, "POISON"], // Intoxicate
  [5103, 0, "FAIRY"], // Lunar Eclipse
  [5103, 1, "DARK"],
  [5104, 2, "FIRE"], // Solar Flare
  [5118, 1, "BUG"], // Pollinate
  [5123, 1, "GHOST"], // Spectralize
  [5140, 1, "ROCK"], // Mineralize
  [5149, 1, "DRAGON"], // Draconize
  [5190, 1, "PSYCHIC"], // Emanate
  [5209, 0, "FAIRY"], // Moon Spirit
  [5209, 1, "DARK"],
  [5219, 1, "PSYCHIC"], // Enlightened
  [5224, 0, "ANY"], // Arcane Force
  [5237, 1, "GRASS"], // Fertilize
  [5324, 2, "WATER"], // Old Mariner
  [5351, 3, "FAIRY"], // Unicorn
  [5403, 2, "ANY"], // Color Spectrum
  [5404, 3, "BUG"], // Steel Beetle
  [5428, 1, "POISON"], // Sludgy Mix
  [5457, 2, "FAIRY"], // Twinkle Toes
  [5461, 2, "POISON"], // Acidic Slime
  [5463, 3, "FIGHTING"], // Qigong
  [5477, 0, "ANY"], // Unown Power
  [5486, 11, "DARK"], // Two-Faced (attr-level condition: hangry form)
  [5501, 1, "DARK"], // Deviate
  [5527, 2, "FAIRY"], // Tender Affection
  [5530, 5, "STEEL"], // Stainless Steel
  [5542, 1, "DRAGON"], // Draconic Might
  [5552, 1, "DRAGON"], // Komodo
  [5557, 1, "ROCK"], // Molten Coat
  [5619, 1, "DRAGON"], // Dragonfruit
  [5621, 2, "ROCK"], // Lead Claws
  [5668, 1, "WATER"], // Hand Barnacles
  [5688, 1, "ELECTRIC"], // Storm Cloud
  [5689, 1, "WATER"], // Waterborne
  [5714, 2, "DARK"], // Mob Boss
  [5730, 2, "FIGHTING"], // Warrior's Spear
  [5936, 0, "ANY"], // Brain Food
  [5940, 1, "PSYCHIC"], // Brainpower
  [5955, 1, "WATER"], // Waterborne (second id)
  [5956, 1, "DRAGON"], // Dragonfruit (second id)
  [5957, 1, "DRAGON"], // Komodo (second id)
  [6003, 5, "STEEL"], // Stainless Steel (second id)
  [6036, 3, "PSYCHIC"], // Nucleus
  [6053, 1, "STELLAR"], // Stellarize
  [6074, 1, "FAIRY"], // Moonarch
  [6074, 2, "DARK"],
  [6076, 1, "WATER"], // Bodhisattva
  [6108, 1, "FIRE"], // Blaze Release
  [6111, 3, "STELLAR"], // Bejeweled
  [20000, 0, "ANY"], // Psychic Supremacy
  [20008, 4, "FIGHTING"], // Heartless Style
] as const) {
  bindCondition(
    abilityId,
    attrIndex,
    type === "ANY" ? { all: [] } : { block: "move.type", params: { type, effective: true } },
    "ctor:1",
  );
  bindCondition(abilityId, attrIndex, OFF_TYPE, "ctor:2");
}

// ---------------------------------------------------------------------------------------------------------------
// StabSuppressAuraAbAttr, slot ctor:0 (another battler on the field has my ability) and slot ctor:1 (the move's type is one of my own
// types, Tera type counted). Users: Relic Stone (5567 attr 0) and Titan (5934 attr 1).
//   ctor:0 has no atom: the request for it (R-B11-C5-02) was rejected as a one-class atom, so it stays a legacy closure.
//   ctor:1 is `pokemon.getTypes(true).includes(pokemon.getMoveType(move))` (getTypes(true, false)) = move.type-is-mine with
//   includeTera true.
const STAB_AURA_REASON =
  "The test is 'another battler on the field (not fainted, not me) has my ability as its ability or its passive' (field.some(p => p !== pokemon && (p.hasAbility(id) || p.getPassiveAbility().id === id))). The library has no atom for it (party.ally-ability only looks at the ally); request R-B11-C5-02 was rejected as a one-class atom.";
for (const [abilityId, attrIndex] of [
  [5567, 0],
  [5934, 1],
] as const) {
  bindLegacyClosure(abilityId, attrIndex, STAB_AURA_REASON, "ctor:0");
  bindCondition(abilityId, attrIndex, { id: "move.type-is-mine", includeTera: true }, "ctor:1");
}

// ---------------------------------------------------------------------------------------------------------------
// StatBlendAbAttr, slot gate: `appliesTo.includes(stat)` with Attack and Sp. Atk (a locked setting, so no gateParams) = stat.is
// (`frame.stat !== undefined && stats.includes(frame.stat)`; calc.stat-value hands over one `stat`).
//   Best Offense (5545 attr 1) and Magus Blades (5547 attr 1).
const ATTACK_STATS = { id: "stat.is", stats: "ATK, SPATK" };
bindCondition(5545, 1, ATTACK_STATS, "gate");
bindCondition(5547, 1, ATTACK_STATS, "gate");

// ---------------------------------------------------------------------------------------------------------------
// StatChangeOnAttackAbAttr, slot gate: [damaging move (the parent test `move.category !== STATUS`), the flag or the type test, the chance
// roll], in the class's own order. The type test is the RAW `move.type !== moveType`, so move.type with effective false; the flag test
// is `move.doesFlagEffectApply({ flag, user: holder, target })`, the same call as move.flag; the chance roll is
// `chance !== 100 && randBattleSeedInt(100) >= chance`, the same draw as rng.chance (which draws nothing at 100 or when simulated).
//   Sinister Claws (5712 attr 2): SLICING_MOVE, chance 100.
bindCondition(
  5712,
  2,
  {
    all: [
      { block: "move.damaging" },
      { block: "move.flag", params: { flag: "SLICING_MOVE" } },
      { block: "rng.chance", params: { pct: 100 } },
    ],
  },
  "gate",
);
//   Archmage (5186 attrs 8 to 11) and Familiar (5941 attrs 9 to 12): a move type each, chance 30.
for (const [abilityId, attrIndexes] of [
  [5186, [8, 9, 10, 11]],
  [5941, [9, 10, 11, 12]],
] as const) {
  // Fighting, Flying, Steel, Dragon, in this order.
  for (const [offset, type] of [
    [0, "FIGHTING"],
    [1, "FLYING"],
    [2, "STEEL"],
    [3, "DRAGON"],
  ] as const) {
    bindCondition(
      abilityId,
      attrIndexes[offset],
      {
        all: [
          { block: "move.damaging" },
          { block: "move.type", params: { type, effective: false } },
          { block: "rng.chance", params: { pct: 30 } },
        ],
      },
      "gate",
    );
  }
}
