/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Instance bindings of batch B07 (chunk 1 of 4), keyed by (abilityId, attrIndex[, slot]). Written by hand from the live
// attrs: the dump printed every closure source and field of every user (nothing here is generated).
//
// Only two classes of the chunk carry a closure or a gate:
//   MoveAbilityBypassAbAttr              slot ctor:0, `(pokemon, move) => boolean` (six users)
//   SuperEffectiveMoveAbilityBypassAbAttr slot ctor:0 (the inherited closure) and slot gate (three users)
// The other six classes are presence flags or number holders without a closure, so they need no binding.
//
// The `(pokemon, move)` closures use the condition context "holder-move" (holder = move user = pokemon), and the WHEN
// calc.ability-bypass provides `other` (the defender) and `moveUser`, so the atoms `move.type`, `move.category` and
// `move.effectiveness` evaluate there.
import { bindCondition, bindLegacyClosure } from "#data/elite-redux/ability-studio/bindings";

// =============================================================================================
// MoveAbilityBypassAbAttr, slot ctor:0, `(pokemon, move) => boolean`.
// =============================================================================================
// The constructor default `() => true`: an empty ALL group, which is always true.
bindCondition(104, 1, { all: [] }); // Mold Breaker
bindCondition(163, 1, { all: [] }); // Turboblaze
bindCondition(164, 1, { all: [] }); // Teravolt
bindCondition(5397, 3, { all: [] }); // Blind Rage

// `(_pokemon, move) => move.category === MoveCategory.STATUS` (category 2)
bindCondition(298, 2, { id: "move.category", category: "STATUS" }); // Mycelium Might

// `(pokemon, move) => pokemon.getMoveType(move) === PokemonType.ROCK` (type 5): the type after ability changes of the move user.
bindCondition(5582, 2, { id: "move.type", type: "ROCK", effective: true }); // Stonecutter

// =============================================================================================
// SuperEffectiveMoveAbilityBypassAbAttr (Tier B).
// Slot ctor:0: the inherited closure, `() => true` for all three users.
// Slot gate: the original second clause of canApply, `target != null && target.getMoveEffectiveness(pokemon, move) > 1` =
// move.effectiveness above 1x (defender = other = params.target; a missing foe answers false, as in the class).
// =============================================================================================
for (const [abilityId, attrIndex] of [
  [5495, 1], // Deadly Precision
  [5622, 1], // Flawless Precision
  [5635, 1], // Mach 3
] as const) {
  bindCondition(abilityId, attrIndex, { all: [] }, "ctor:0");
  bindCondition(abilityId, attrIndex, { id: "move.effectiveness", cmp: "gt", n: 1 }, "gate");
}

// =============================================================================================
// Chunk 3 of 4 (added). Three classes carry a closure or a gate; the other five (MoneyAbAttr, IllusionPreSummonAbAttr,
// PostDefendIllusionBreakAbAttr, IllusionPostBattleAbAttr and the parked IllusionBreakAbAttr) have none, so they need no binding.
// Each line below was read from the dump of the live attrs (closure source and fields), nothing is generated.
// =============================================================================================

// FormBlockDamageAbAttr, slot ctor:3, a PokemonDefendCondition `(target, user, move)`. The frame's holder is the target.
// Disguise (209, attr 2): the constructor default `() => true`, so an empty ALL group (always true).
bindCondition(209, 2, { all: [] }, "ctor:3"); // Disguise
// Ice Face (248, attr 4): `(_target, _user, move) => move.category === MoveCategory.PHYSICAL` (category 0).
bindCondition(248, 4, { id: "move.category", category: "PHYSICAL" }, "ctor:3"); // Ice Face

// PostSummonStatStageChangeOnArenaAbAttr (Tier B), slot gate: the original first clause of canApply,
// `arena.getTagOnSide(arenaTagType, holder's own side) ?? false`, with the tag TAILWIND. The tag is the `arenaTag` setting, which
// `gateParams` writes into the atom, so a moved setting moves this gate.
bindCondition(274, 1, { id: "field.arena-tag", tag: "TAILWIND", side: "holder-side" }, "gate"); // Wind Rider

// PreventBypassSpeedChanceAbAttr, slot ctor:0, `(_pokemon, move) => move.category === MoveCategory.STATUS` (category 2). The class
// itself reads the chosen move from the turn command and hands it to the closure, so the holder-move context suffices.
bindCondition(298, 1, { id: "move.category", category: "STATUS" }); // Mycelium Might

// MoneyAbAttr (Tier B), slot gate: the original second clause of canApply, `victory` (the battle that just ended was won). The WHEN
// event.after-battle provides no victory slot and no library atom reads it, so this is a legacy closure until atom battle.won exists
// (R-B07-10, merged with B06 R-B06-19). The first clause, `!simulated`, is feasibility and stays in the class (guards).
bindLegacyClosure(
  118,
  0,
  "Honey Gather: gate `victory` (the battle was won), read from the PostBattle frame. Library form once event.after-battle provides the victory flag and the atom battle.won exists (R-B07-10).",
  "gate",
); // Honey Gather

// PostDefendIllusionBreakAbAttr (Tier B), slot gate: the original first clause of canApply, `hitResult` is EFFECTIVE, SUPER_EFFECTIVE,
// NOT_VERY_EFFECTIVE or ONE_HIT_KO = the atom hit.landed-damage (`frame.hitResult`, = params.hitResult, in DAMAGING_HIT_RESULTS, the
// same four members). The second clause (a disguise is on) is feasibility and stays in the class (residual).
bindCondition(149, 2, { id: "hit.landed-damage" }, "gate"); // Illusion

// =============================================================================================
// Chunk 4 of 4: AiMovegenMoveStatsAbAttr (exempt, `when: "unexposed"`), 43 closures, slot ctor:0. Written by hand from the live dump
// of the attrs (the source of every closure was printed; nothing here is generated).
//
// Why every line is a legacy closure: the signature is `(params) => void` over `{ pokemon, move, powerMult, accMult, instantCharge,
// maxMultiHit }`. It is not a yes/no condition at all: each closure is a CONDITION (a move category, type, flag, priority or id) fused to
// an EFFECT (a rating number). build-attr.ts has no context for it and the library has no AI-rating effect (R-B07-15; the moment stays
// unexposed, LIBRARY-DECISIONS section 5). Each reason carries the exact formula and the library form that would replace it.
// =============================================================================================
// MoveCategory: PHYSICAL 0, SPECIAL 1, STATUS 2. PokemonType: FIRE 9, WATER 10, DRAGON 15, FLYING 2.

// ---------------------------------------------------------------------------------------------------------------------
// Accuracy only: `accMult.value *= factor` for every move (no condition).
// ---------------------------------------------------------------------------------------------------------------------
bindLegacyClosure(
  14,
  1,
  "Compound Eyes: `accMult.value *= 1.3` for every move. Library form once R-B07-15 exists: the AI-accuracy effect with factor 1.3, no condition.",
); // Compound Eyes
bindLegacyClosure(
  162,
  2,
  "Victory Star: `accMult.value *= 1.1` for every move. Library form once R-B07-15 exists: the AI-accuracy effect with factor 1.1, no condition.",
); // Victory Star
bindLegacyClosure(
  219,
  2,
  "Dazzling: `accMult.value *= 1.2` for every move. Library form once R-B07-15 exists: the AI-accuracy effect with factor 1.2, no condition.",
); // Dazzling
bindLegacyClosure(
  5686,
  2,
  "Lucha Libre: `accMult.value *= 1.2` for every move. Library form once R-B07-15 exists: the AI-accuracy effect with factor 1.2, no condition.",
); // Lucha Libre
bindLegacyClosure(
  20019,
  4,
  "Radiant Jewel (composed ability): `accMult.value *= 1.2` for every move. Library form once R-B07-15 exists: the AI-accuracy effect with factor 1.2, no condition.",
); // Radiant Jewel
bindLegacyClosure(
  55,
  2,
  "Hustle: `if (move.category !== STATUS) accMult.value *= 0.9`. Library form once R-B07-15 exists: the AI-accuracy effect with factor 0.9 under NOT (the atom move.category STATUS).",
); // Hustle

// ---------------------------------------------------------------------------------------------------------------------
// Power by move category: `if (move.category === X) powerMult.value *= factor`.
// ---------------------------------------------------------------------------------------------------------------------
bindLegacyClosure(
  37,
  1,
  "Huge Power: `if (move.category === PHYSICAL) powerMult.value *= 2`. Library form once R-B07-15 exists: the AI-power effect, factor 2, under the atom move.category PHYSICAL.",
); // Huge Power
bindLegacyClosure(
  74,
  1,
  "Pure Power: `if (move.category === SPECIAL) powerMult.value *= 2`. Library form once R-B07-15 exists: the AI-power effect, factor 2, under the atom move.category SPECIAL.",
); // Pure Power
bindLegacyClosure(
  255,
  1,
  "Gorilla Tactics: `if (move.category === PHYSICAL) powerMult.value *= 1.5`. Library form once R-B07-15 exists: the AI-power effect, factor 1.5, under move.category PHYSICAL.",
); // Gorilla Tactics
bindLegacyClosure(
  285,
  1,
  "Sword of Ruin: `if (move.category === PHYSICAL) powerMult.value *= 1.25`. Library form once R-B07-15 exists: the AI-power effect, factor 1.25, under move.category PHYSICAL.",
); // Sword of Ruin
bindLegacyClosure(
  5392,
  2,
  "Sword of Damnation: `if (move.category === PHYSICAL) powerMult.value *= 1.25`. Library form once R-B07-15 exists: the AI-power effect, factor 1.25, under move.category PHYSICAL.",
); // Sword of Damnation
bindLegacyClosure(
  6023,
  1,
  "Sword's Nature: `if (move.category === PHYSICAL) powerMult.value *= 1.25`. Library form once R-B07-15 exists: the AI-power effect, factor 1.25, under move.category PHYSICAL.",
); // Sword's Nature
bindLegacyClosure(
  287,
  1,
  "Beads of Ruin: `if (move.category === SPECIAL) powerMult.value *= 1.25`. Library form once R-B07-15 exists: the AI-power effect, factor 1.25, under move.category SPECIAL.",
); // Beads of Ruin
bindLegacyClosure(
  289,
  2,
  "Hadron Engine: `if (move.category === SPECIAL) powerMult.value *= 4 / 3`. Library form once R-B07-15 exists: the AI-power effect, factor 4/3 (1.3333), under move.category SPECIAL.",
); // Hadron Engine

// Intrepid Sword and Crowned Sword: a physical move that does NOT use the Defense stat (DefAtkAttr is Body Press).
bindLegacyClosure(
  234,
  1,
  "Intrepid Sword: `if (move.category === PHYSICAL && !move.hasAttr(\"DefAtkAttr\")) powerMult.value *= 1.5`. Library form once R-B07-15 exists: factor 1.5 under (move.category PHYSICAL and not the move flag/attr 'attacks with Defense'); that attr test has no atom yet either.",
); // Intrepid Sword
bindLegacyClosure(
  5256,
  1,
  'Crowned Sword: `if (move.category === PHYSICAL && !move.hasAttr("DefAtkAttr")) powerMult.value *= 1.5`. Same library form as Intrepid Sword (R-B07-15).',
); // Crowned Sword
// Dauntless Shield and Crowned Shield: only the Defense-attacking move (Body Press).
bindLegacyClosure(
  235,
  1,
  "Dauntless Shield: `if (move.hasAttr(\"DefAtkAttr\")) powerMult.value *= 1.5`. Library form once R-B07-15 exists: factor 1.5 under the move attr 'attacks with Defense' (no atom for a move attr yet).",
); // Dauntless Shield
bindLegacyClosure(
  5257,
  1,
  'Crowned Shield: `if (move.hasAttr("DefAtkAttr")) powerMult.value *= 1.5`. Same library form as Dauntless Shield (R-B07-15).',
); // Crowned Shield

// ---------------------------------------------------------------------------------------------------------------------
// Power for a move of lower priority: `if (move.priority < 0) powerMult.value *= 1.3`.
// ---------------------------------------------------------------------------------------------------------------------
bindLegacyClosure(
  148,
  1,
  "Analytic: `if (move.priority < 0) powerMult.value *= 1.3`. Library form once R-B07-15 exists: the AI-power effect, factor 1.3, under the atom move.priority below 0.",
); // Analytic
bindLegacyClosure(
  5494,
  1,
  "Calculative: `if (move.priority < 0) powerMult.value *= 1.3`. Library form once R-B07-15 exists: factor 1.3 under move.priority below 0.",
); // Calculative
bindLegacyClosure(
  5561,
  2,
  "Haste Makes Waste: `if (move.priority < 0) powerMult.value *= 1.3`. Library form once R-B07-15 exists: factor 1.3 under move.priority below 0.",
); // Haste Makes Waste

// ---------------------------------------------------------------------------------------------------------------------
// Power for a move that always crits: `if (move.hasAttr("CritOnlyAttr")) powerMult.value *= 1.5`.
// ---------------------------------------------------------------------------------------------------------------------
bindLegacyClosure(
  97,
  1,
  "Sniper: `if (move.hasAttr(\"CritOnlyAttr\")) powerMult.value *= 1.5`. Library form once R-B07-15 exists: factor 1.5 under the move attr 'always a critical hit' (no atom for a move attr yet).",
); // Sniper
bindLegacyClosure(
  5507,
  1,
  'Super Sniper: `if (move.hasAttr("CritOnlyAttr")) powerMult.value *= 1.5`. Same library form as Sniper (R-B07-15).',
); // Super Sniper
bindLegacyClosure(
  6107,
  1,
  'Fourth Degree: `if (move.hasAttr("CritOnlyAttr")) powerMult.value *= 1.5`. Same library form as Sniper (R-B07-15).',
); // Fourth Degree
bindLegacyClosure(
  6109,
  3,
  'Kagutsuchi: `if (move.hasAttr("CritOnlyAttr")) powerMult.value *= 1.5`. Same library form as Sniper (R-B07-15).',
); // Kagutsuchi

// ---------------------------------------------------------------------------------------------------------------------
// Maximum multi-hit: `maxMultiHit.value = true` for every move (the AI assumes the best hit count).
// ---------------------------------------------------------------------------------------------------------------------
bindLegacyClosure(
  92,
  1,
  "Skill Link: `maxMultiHit.value = true` for every move. Library form once R-B07-15 exists: the effect 'the AI assumes my multi-hit moves hit the maximum number of times', no condition.",
); // Skill Link
bindLegacyClosure(
  5191,
  2,
  "Ninja's Blade: `maxMultiHit.value = true` for every move. Same library form as Skill Link (R-B07-15).",
); // Ninja's Blade

// ---------------------------------------------------------------------------------------------------------------------
// One-off rules.
// ---------------------------------------------------------------------------------------------------------------------
bindLegacyClosure(
  6,
  1,
  "Damp: `if (move.hasCondition(failIfDampCondition)) powerMult.value = 0` (the self-destruct moves rated as useless). Library form once R-B07-15 exists: the AI-power effect, SET to 0, under a move rule 'fails while a Damp holder is on the field' (no atom).",
); // Damp
bindLegacyClosure(
  185,
  2,
  "Parental Bond: `if (move.canBeMultiStrikeEnhanced(pokemon, false, null)) powerMult.value *= 1.25`. Library form once R-B07-15 exists: factor 1.25 under a move rule 'can be hit a second time by a double-strike ability' (no atom).",
); // Parental Bond
bindLegacyClosure(
  228,
  2,
  "Misty Surge: `if (move.type === DRAGON) powerMult.value *= 0.5`, THEN `if (levitate float || pokemon.isOfType(FLYING)) return`, THEN `if (move.id === MISTY_EXPLOSION) *= 1.5 else if (move.id === TERRAIN_PULSE) *= 1.5`. Library form once R-B07-15 exists: three rated rules, the last two under the atoms mon.grounded (the same engine query as the closure) and move.is-move.",
); // Misty Surge

// ---------------------------------------------------------------------------------------------------------------------
// Weather families. The shared helpers read: Weather Ball (id 311), moves with the accuracy attrs of Thunder, Hurricane and Blizzard, the
// anti-sunlight attr, and charging moves whose charge attr skips in a weather.
// ---------------------------------------------------------------------------------------------------------------------
const RAIN_REASON =
  'drizzleAiMovegenEffect: `if (move.id === WEATHER_BALL) { powerMult *= 3; return } switch (move.type) { FIRE: powerMult *= 0.5; WATER: powerMult *= 1.5 } if (move.hasAttr("ThunderAccuracyAttr") || move.hasAttr("StormAccuracyAttr")) accMult = Infinity; if (move.hasAttr("AntiSunlightPowerDecreaseAttr")) powerMult *= 0.5`. Library form once R-B07-15 exists: four rated rules (Weather Ball x3 and stop; Fire x0.5 and Water x1.5; moves that never miss in rain; the anti-sunlight move x0.5).';
bindLegacyClosure(2, 2, `Drizzle: ${RAIN_REASON}`); // Drizzle
bindLegacyClosure(5232, 2, `Seaborne: ${RAIN_REASON}`); // Seaborne
bindLegacyClosure(5568, 2, `Supercell: ${RAIN_REASON}`); // Supercell
bindLegacyClosure(
  189,
  3,
  `Primordial Sea: \`if (move.type === FIRE) powerMult *= 0 else <drizzleAiMovegenEffect>\`. ${RAIN_REASON}`,
); // Primordial Sea

const SUN_REASON =
  'droughtAiMovegenEffect: `if (move.id === WEATHER_BALL) { powerMult *= 3; return } if (move.id === HYDRO_STEAM || move.type === FIRE) powerMult *= 1.5 else if (move.type === WATER) powerMult *= 0.5; if (move.hasAttr("ThunderAccuracyAttr")) accMult *= 0.5; if (move.isChargingMove() && move.getChargeAttrs("WeatherInstantChargeAttr").some(a => a.weatherTypes.includes(SUNNY))) instantCharge = true`. Library form once R-B07-15 exists: four rated rules (Weather Ball x3 and stop; Hydro Steam or Fire x1.5 and Water x0.5; Thunder accuracy x0.5; a move that charges instantly in sun).';
bindLegacyClosure(70, 2, `Drought: ${SUN_REASON}`); // Drought
bindLegacyClosure(6028, 2, `Solar Panel: ${SUN_REASON}`); // Solar Panel
bindLegacyClosure(
  288,
  3,
  `Orichalcum Pulse: \`<droughtAiMovegenEffect>; if (move.category === PHYSICAL) powerMult *= 4 / 3\`. ${SUN_REASON}`,
); // Orichalcum Pulse
const HARSH_SUN_REASON = `\`if (move.type === WATER) powerMult *= 0 else <droughtAiMovegenEffect>\`. ${SUN_REASON}`;
bindLegacyClosure(190, 3, `Desolate Land: ${HARSH_SUN_REASON}`); // Desolate Land
bindLegacyClosure(5447, 3, `Desolate Sun: ${HARSH_SUN_REASON}`); // Desolate Sun
bindLegacyClosure(5570, 3, `Fire Aspect: ${HARSH_SUN_REASON}`); // Fire Aspect
bindLegacyClosure(5572, 3, `Blistering Sun: ${HARSH_SUN_REASON}`); // Blistering Sun

const SNOW_REASON =
  'Snow closure: `if (move.id === WEATHER_BALL) { powerMult *= 2; return } if (move.hasAttr("BlizzardAccuracyAttr")) accMult = Infinity; if (move.hasAttr("AntiSunlightPowerDecreaseAttr")) powerMult *= 0.5; if (move.isChargingMove() && move.getChargeAttrs("WeatherInstantChargeAttr").some(a => a.weatherTypes.includes(SNOW))) instantCharge = true`. Library form once R-B07-15 exists: four rated rules (Weather Ball x2 and stop; Blizzard-style moves never miss; the anti-sunlight move x0.5; a move that charges instantly in snow).';
bindLegacyClosure(117, 2, `Snow Warning: ${SNOW_REASON}`); // Snow Warning
bindLegacyClosure(5632, 2, `Sundae: ${SNOW_REASON}`); // Sundae
