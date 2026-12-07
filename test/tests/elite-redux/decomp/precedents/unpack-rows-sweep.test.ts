/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Unpack proofs of the ReceivedMoveDamageMultiplierAbAttr rows that the honesty check alone used to open (harness/unpack-twin.ts).
// A row is usable only with its own battle proof, so each key is listed in the declaration's `unpackRows` only because its
// line here passes. Besides the declared probes (Surf, Bite and Ember at full HP and one below), every row runs a critical
// hit and a status move, plus the moves that split its gate: super effective or not, contact or not, physical or special,
// the move type (Weather Ball in sun for Fire), sound moves, the attacker's type, the attacker's gender, and whether the
// holder already moved this turn. Fixed damage only where the class applies to it (`affectsFixedDamage`: Night Shade on a
// Psychic holder); elsewhere the engine never asks the class, so such a scenario would prove nothing.
import { Gender } from "#data/gender";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { scaleTimeout } from "#test/constants";
import { type ScenarioSpec, TEMPLATES, use } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass, type UnpackScenario } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { setTypesOf } from "#test/tests/elite-redux/decomp/harness/world";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

const HIT = TEMPLATES["foe-hits-holder"];
const CRIT = TEMPLATES["foe-crits-holder"];

/** The holder takes `type` as its only type, so moves the default Normal holder is neutral or immune to change effect. */
const holderOfType = (type: PokemonType): ScenarioSpec => ({
  ...HIT,
  id: `unpack-holder-${PokemonType[type].toLowerCase()}`,
  label: `The enemy attacks a holder that is only ${PokemonType[type]} type on two turns`,
  setup: ({ holder }) => {
    setTypesOf(holder, [type]);
  },
});

/** The enemy is of `gender` (the holder, Blissey, is always female). */
const foeOfGender = (gender: Gender): ScenarioSpec => ({
  ...HIT,
  id: `unpack-foe-${Gender[gender].toLowerCase()}`,
  label: `A ${Gender[gender].toLowerCase()} enemy attacks the holder on two turns`,
  setup: ({ foe }) => {
    foe.gender = gender;
  },
});

/**
 * The holder (level 100 Blissey) attacks on both turns, so it has or has not moved when the enemy's hit lands: a level 50
 * Magikarp is slower (and survives two Tackles), a level 100 one is faster.
 */
const HOLDER_ATTACKS: ScenarioSpec = {
  ...HIT,
  id: "unpack-holder-attacks-too",
  label: "The holder and the enemy attack each other on two turns",
  turns: [use(MoveId.TACKLE), use(MoveId.TACKLE)],
};

const COMMON: readonly UnpackScenario[] = [
  { template: CRIT, axes: { foeMove: "TACKLE" } },
  { axes: { foeMove: "GROWL" } },
];

const UNCONDITIONAL: readonly UnpackScenario[] = [...COMMON, { axes: { foeMove: "TACKLE", foeLevel: 100 } }];

const NOT_ACTED: readonly UnpackScenario[] = [
  ...COMMON,
  { template: HOLDER_ATTACKS, axes: { foeLevel: 100 } },
  { template: HOLDER_ATTACKS, axes: { foeLevel: 50 } },
  { template: HOLDER_ATTACKS, axes: { foeLevel: 50, foeMove: "QUICK_ATTACK" } },
  { axes: { foeMove: "QUICK_ATTACK" } },
];

const SUPER_EFFECTIVE: readonly UnpackScenario[] = [
  ...COMMON,
  { axes: { foeMove: "KARATE_CHOP" } },
  { axes: { foeMove: "LOW_KICK" } },
  { axes: { foeMove: "TACKLE" } },
  { template: CRIT, axes: { foeMove: "KARATE_CHOP" } },
  { template: holderOfType(PokemonType.GRASS), axes: { foeMove: "EMBER" } },
  { template: holderOfType(PokemonType.GRASS), axes: { foeMove: "SURF" } },
];

const GHOST_DARK_SOUND: readonly UnpackScenario[] = [
  ...COMMON,
  { axes: { foeMove: "HYPER_VOICE" } },
  { axes: { foeMove: "SNARL" } },
  { template: holderOfType(PokemonType.PSYCHIC), axes: { foeMove: "SHADOW_BALL" } },
  { template: holderOfType(PokemonType.PSYCHIC), axes: { foeMove: "NIGHT_SHADE" } },
  { template: holderOfType(PokemonType.PSYCHIC), axes: { foeMove: "BITE" } },
  { template: holderOfType(PokemonType.PSYCHIC), axes: { foeMove: "CONFUSION" } },
  { template: holderOfType(PokemonType.PSYCHIC), axes: { foeMove: "TACKLE" } },
];

const HP_FULL: readonly UnpackScenario[] = [
  ...COMMON,
  { axes: { foeMove: "DOUBLE_SLAP" } },
  { axes: { foeMove: "TACKLE", hp: "max-1" } },
  { axes: { foeMove: "TACKLE", foeLevel: 100 } },
];

const CATEGORY: readonly UnpackScenario[] = [
  ...COMMON,
  { axes: { foeMove: "SWIFT" } },
  { axes: { foeMove: "TACKLE" } },
  { axes: { foeMove: "EARTHQUAKE" } },
  { template: CRIT, axes: { foeMove: "SWIFT" } },
];

const CONTACT: readonly UnpackScenario[] = [
  ...COMMON,
  { axes: { foeMove: "TACKLE" } },
  { axes: { foeMove: "EARTHQUAKE" } },
  { axes: { foeMove: "ROCK_SLIDE" } },
  { axes: { foeMove: "DOUBLE_SLAP" } },
  { axes: { foeMove: "FLAME_WHEEL" } },
];

const FIRE: readonly UnpackScenario[] = [
  ...COMMON,
  { axes: { foeMove: "FLAME_WHEEL" } },
  { axes: { foeMove: "TACKLE" } },
  { axes: { foeMove: "EMBER", weather: "SUNNY" } },
  { axes: { foeMove: "WEATHER_BALL", weather: "SUNNY" } },
  { axes: { foeMove: "WEATHER_BALL" } },
  { template: CRIT, axes: { foeMove: "EMBER" } },
];

const SOUND: readonly UnpackScenario[] = [
  ...COMMON,
  { axes: { foeMove: "HYPER_VOICE" } },
  { axes: { foeMove: "BUG_BUZZ" } },
  { axes: { foeMove: "SNARL" } },
  { axes: { foeMove: "BOOMBURST" } },
  { template: CRIT, axes: { foeMove: "HYPER_VOICE" } },
];

const PSYCHIC_DARK: readonly UnpackScenario[] = [
  ...COMMON,
  { axes: { foeMove: "CONFUSION" } },
  { axes: { foeMove: "PSYCHIC" } },
  { axes: { foeMove: "SNARL" } },
  { axes: { foeMove: "PSYWAVE" } },
  { axes: { foeMove: "TACKLE" } },
  { template: CRIT, axes: { foeMove: "PSYCHIC" } },
];

const NOT_CONTACT: readonly UnpackScenario[] = [
  ...COMMON,
  { axes: { foeMove: "TACKLE" } },
  { axes: { foeMove: "EARTHQUAKE" } },
  { axes: { foeMove: "ROCK_SLIDE" } },
  { axes: { foeMove: "DOUBLE_SLAP" } },
  { template: CRIT, axes: { foeMove: "EARTHQUAKE" } },
];

const ELECTRIC: readonly UnpackScenario[] = [
  ...COMMON,
  { axes: { foeMove: "THUNDER_SHOCK" } },
  { axes: { foeMove: "SPARK" } },
  { axes: { foeMove: "TACKLE" } },
  { template: CRIT, axes: { foeMove: "THUNDER_SHOCK" } },
];

/** The attacker is (or is not) of `type`. */
const foeType = (type: string): readonly UnpackScenario[] => [
  ...COMMON,
  { axes: { foeType: type, foeMove: "TACKLE" } },
  { axes: { foeType: type, foeMove: "SURF" } },
  { axes: { foeType: "NORMAL", foeMove: "TACKLE" } },
  { template: CRIT, axes: { foeType: type, foeMove: "TACKLE" } },
];

const GENDER: readonly UnpackScenario[] = [
  ...COMMON,
  { template: foeOfGender(Gender.MALE), axes: { foeMove: "TACKLE" } },
  { template: foeOfGender(Gender.FEMALE), axes: { foeMove: "TACKLE" } },
  { template: foeOfGender(Gender.GENDERLESS), axes: { foeMove: "TACKLE" } },
];

describe("precedents Unpack rows equal their class in battle (ReceivedMoveDamageMultiplierAbAttr sweep)", () => {
  // Every hit, no condition.
  it("4:1", async () => await expectUnpackRowMatchesClass("4:1", { scenarios: UNCONDITIONAL }), TWIN_TIMEOUT);
  it("75:1", async () => await expectUnpackRowMatchesClass("75:1", { scenarios: UNCONDITIONAL }), TWIN_TIMEOUT);
  // Prismatic Fur changes the holder's type to resist the move before the hit (attr 0); with Tackle and Growl the class is
  // never reached, so its extra scenarios use the moves the declared probes showed reaching it (Surf, Ember).
  it(
    "5176:2",
    async () =>
      await expectUnpackRowMatchesClass("5176:2", {
        scenarios: [
          { template: CRIT, axes: { foeMove: "SURF" } },
          { axes: { foeMove: "SURF", foeLevel: 100 } },
          { axes: { foeMove: "EMBER", foeLevel: 100 } },
        ],
      }),
    TWIN_TIMEOUT,
  );
  it("5460:1", async () => await expectUnpackRowMatchesClass("5460:1", { scenarios: UNCONDITIONAL }), TWIN_TIMEOUT);
  it("5667:1", async () => await expectUnpackRowMatchesClass("5667:1", { scenarios: UNCONDITIONAL }), TWIN_TIMEOUT);
  it("5669:2", async () => await expectUnpackRowMatchesClass("5669:2", { scenarios: UNCONDITIONAL }), TWIN_TIMEOUT);
  it("5698:1", async () => await expectUnpackRowMatchesClass("5698:1", { scenarios: UNCONDITIONAL }), TWIN_TIMEOUT);
  it("5703:2", async () => await expectUnpackRowMatchesClass("5703:2", { scenarios: UNCONDITIONAL }), TWIN_TIMEOUT);
  it("5716:4", async () => await expectUnpackRowMatchesClass("5716:4", { scenarios: UNCONDITIONAL }), TWIN_TIMEOUT);
  it("5958:2", async () => await expectUnpackRowMatchesClass("5958:2", { scenarios: UNCONDITIONAL }), TWIN_TIMEOUT);
  it("6098:1", async () => await expectUnpackRowMatchesClass("6098:1", { scenarios: UNCONDITIONAL }), TWIN_TIMEOUT);
  it("20004:2", async () => await expectUnpackRowMatchesClass("20004:2", { scenarios: UNCONDITIONAL }), TWIN_TIMEOUT);
  it("20005:1", async () => await expectUnpackRowMatchesClass("20005:1", { scenarios: UNCONDITIONAL }), TWIN_TIMEOUT);
  it("20006:1", async () => await expectUnpackRowMatchesClass("20006:1", { scenarios: UNCONDITIONAL }), TWIN_TIMEOUT);
  it("20021:2", async () => await expectUnpackRowMatchesClass("20021:2", { scenarios: UNCONDITIONAL }), TWIN_TIMEOUT);

  // The holder has not moved yet this turn.
  it("100:0", async () => await expectUnpackRowMatchesClass("100:0", { scenarios: NOT_ACTED }), TWIN_TIMEOUT);
  it("5442:1", async () => await expectUnpackRowMatchesClass("5442:1", { scenarios: NOT_ACTED }), TWIN_TIMEOUT);
  it("5561:0", async () => await expectUnpackRowMatchesClass("5561:0", { scenarios: NOT_ACTED }), TWIN_TIMEOUT);

  // Super effective hits.
  it("111:0", async () => await expectUnpackRowMatchesClass("111:0", { scenarios: SUPER_EFFECTIVE }), TWIN_TIMEOUT);
  it("116:0", async () => await expectUnpackRowMatchesClass("116:0", { scenarios: SUPER_EFFECTIVE }), TWIN_TIMEOUT);
  it("232:0", async () => await expectUnpackRowMatchesClass("232:0", { scenarios: SUPER_EFFECTIVE }), TWIN_TIMEOUT);
  it("5229:0", async () => await expectUnpackRowMatchesClass("5229:0", { scenarios: SUPER_EFFECTIVE }), TWIN_TIMEOUT);
  it("5703:0", async () => await expectUnpackRowMatchesClass("5703:0", { scenarios: SUPER_EFFECTIVE }), TWIN_TIMEOUT);
  it("5995:0", async () => await expectUnpackRowMatchesClass("5995:0", { scenarios: SUPER_EFFECTIVE }), TWIN_TIMEOUT);

  // Ghost, Dark or sound moves, fixed damage included.
  it("134:1", async () => await expectUnpackRowMatchesClass("134:1", { scenarios: GHOST_DARK_SOUND }), TWIN_TIMEOUT);
  it("5549:6", async () => await expectUnpackRowMatchesClass("5549:6", { scenarios: GHOST_DARK_SOUND }), TWIN_TIMEOUT);

  // At full HP.
  it("136:0", async () => await expectUnpackRowMatchesClass("136:0", { scenarios: HP_FULL }), TWIN_TIMEOUT);
  it("231:0", async () => await expectUnpackRowMatchesClass("231:0", { scenarios: HP_FULL }), TWIN_TIMEOUT);
  it("5480:0", async () => await expectUnpackRowMatchesClass("5480:0", { scenarios: HP_FULL }), TWIN_TIMEOUT);
  it("5523:2", async () => await expectUnpackRowMatchesClass("5523:2", { scenarios: HP_FULL }), TWIN_TIMEOUT);
  it("5938:4", async () => await expectUnpackRowMatchesClass("5938:4", { scenarios: HP_FULL }), TWIN_TIMEOUT);
  it("5961:0", async () => await expectUnpackRowMatchesClass("5961:0", { scenarios: HP_FULL }), TWIN_TIMEOUT);
  it("20016:1", async () => await expectUnpackRowMatchesClass("20016:1", { scenarios: HP_FULL }), TWIN_TIMEOUT);

  // Special moves, physical moves.
  it("142:2", async () => await expectUnpackRowMatchesClass("142:2", { scenarios: CATEGORY }), TWIN_TIMEOUT);
  it("246:0", async () => await expectUnpackRowMatchesClass("246:0", { scenarios: CATEGORY }), TWIN_TIMEOUT);
  it("169:0", async () => await expectUnpackRowMatchesClass("169:0", { scenarios: CATEGORY }), TWIN_TIMEOUT);
  it("5317:0", async () => await expectUnpackRowMatchesClass("5317:0", { scenarios: CATEGORY }), TWIN_TIMEOUT);

  // Contact moves.
  it("218:0", async () => await expectUnpackRowMatchesClass("218:0", { scenarios: CONTACT }), TWIN_TIMEOUT);
  it("5647:2", async () => await expectUnpackRowMatchesClass("5647:2", { scenarios: CONTACT }), TWIN_TIMEOUT);
  it("5946:0", async () => await expectUnpackRowMatchesClass("5946:0", { scenarios: CONTACT }), TWIN_TIMEOUT);
  it("6001:0", async () => await expectUnpackRowMatchesClass("6001:0", { scenarios: CONTACT }), TWIN_TIMEOUT);
  it("6069:0", async () => await expectUnpackRowMatchesClass("6069:0", { scenarios: CONTACT }), TWIN_TIMEOUT);

  // Fire moves (double damage).
  it("218:1", async () => await expectUnpackRowMatchesClass("218:1", { scenarios: FIRE }), TWIN_TIMEOUT);
  it("5647:3", async () => await expectUnpackRowMatchesClass("5647:3", { scenarios: FIRE }), TWIN_TIMEOUT);
  it("5946:1", async () => await expectUnpackRowMatchesClass("5946:1", { scenarios: FIRE }), TWIN_TIMEOUT);
  it("6001:1", async () => await expectUnpackRowMatchesClass("6001:1", { scenarios: FIRE }), TWIN_TIMEOUT);
  it("6069:1", async () => await expectUnpackRowMatchesClass("6069:1", { scenarios: FIRE }), TWIN_TIMEOUT);

  // Sound moves.
  it("244:1", async () => await expectUnpackRowMatchesClass("244:1", { scenarios: SOUND }), TWIN_TIMEOUT);
  it("5253:3", async () => await expectUnpackRowMatchesClass("5253:3", { scenarios: SOUND }), TWIN_TIMEOUT);
  it("5428:4", async () => await expectUnpackRowMatchesClass("5428:4", { scenarios: SOUND }), TWIN_TIMEOUT);

  // Psychic or Dark moves; non-contact moves; Electric moves (double damage).
  it("6018:1", async () => await expectUnpackRowMatchesClass("6018:1", { scenarios: PSYCHIC_DARK }), TWIN_TIMEOUT);
  it("6041:0", async () => await expectUnpackRowMatchesClass("6041:0", { scenarios: NOT_CONTACT }), TWIN_TIMEOUT);
  it("6041:1", async () => await expectUnpackRowMatchesClass("6041:1", { scenarios: ELECTRIC }), TWIN_TIMEOUT);

  // The attacker's type.
  it("5051:1", async () => await expectUnpackRowMatchesClass("5051:1", { scenarios: foeType("DRAGON") }), TWIN_TIMEOUT);
  it("5178:1", async () => await expectUnpackRowMatchesClass("5178:1", { scenarios: foeType("FAIRY") }), TWIN_TIMEOUT);
  it("5181:1", async () => await expectUnpackRowMatchesClass("5181:1", { scenarios: foeType("GRASS") }), TWIN_TIMEOUT);
  it("5255:1", async () => await expectUnpackRowMatchesClass("5255:1", { scenarios: foeType("DARK") }), TWIN_TIMEOUT);
  it("5505:1", async () => await expectUnpackRowMatchesClass("5505:1", { scenarios: foeType("FIRE") }), TWIN_TIMEOUT);
  it("6042:1", async () => await expectUnpackRowMatchesClass("6042:1", { scenarios: foeType("STEEL") }), TWIN_TIMEOUT);

  // The attacker's gender.
  it("79:1", async () => await expectUnpackRowMatchesClass("79:1", { scenarios: GENDER }), TWIN_TIMEOUT);
  it("5625:2", async () => await expectUnpackRowMatchesClass("5625:2", { scenarios: GENDER }), TWIN_TIMEOUT);
});
