/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B08 Unpack proofs: one battle twin per gates.json row of DamageReductionAbAttr (harness/unpack-twin.ts). Each row's key
// is listed in the declaration's `unpackRows` only because the line here passes. The unpacked rule multiplies the damage
// taken by 1 - reduction; Dead Bark's 0.176 maps to 0.824 (12 significant digits), and the battle shows no difference.
//
// Besides the declared probes (full HP boundary against Water Gun, Bite and Ember), each row is hit by a level 100 foe with
// moves its filter accepts and refuses, and with critical hits. The twin needs the class evaluated in every scenario, so
// fixed damage (Seismic Toss, Sonic Boom: the engine skips a reduction that does not affect fixed damage) is run only for
// Gulp Missile, the one user that reduces it. Water Gun (+1) and Swift (+2) have priority in Elite Redux, so the weather
// rows (whose abilities also block priority moves in their weather) use Hyper Voice as their special move.
//   - every damaging move, physical, special, contact, full HP: Tackle, Water Gun, Swift, a critical Tackle;
//   - a move type: a physical and a special move of the type, a critical hit of the type and Tackle; Ghost moves need a
//     holder that is not Normal, so those rows are hit as a Psychic type;
//   - a category in a weather: both categories in that weather and in another one;
//   - super effective: Karate Chop on the Normal holder, Tackle, and a Steel holder;
//   - resisted: a Steel holder (Tackle resisted, Karate Chop super effective, Water Gun neutral) and the Normal holder;
//   - critical hits (Bad Omen reads whether the previous hit of the turn was critical): multi-hit and single moves.
// Dead Bark adds the Ghost type on entry, so its rows are hit by Water Gun, Ember and Bite (super effective).
import { PokemonType } from "#enums/pokemon-type";
import { type ScenarioSpec, TEMPLATES } from "#test/tests/elite-redux/decomp/harness/scenarios";
import {
  expectUnpackRowMatchesClass,
  type UnpackScenario,
  type UnpackTwinOptions,
} from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { setTypesOf } from "#test/tests/elite-redux/decomp/harness/world";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = 1_200_000;

const hit = (foeMove: string, axes: Record<string, string> = {}): UnpackScenario => ({
  axes: { foeMove, foeLevel: 100, ...axes },
});
const crit = (foeMove: string): UnpackScenario => ({
  template: TEMPLATES["foe-crits-holder"],
  axes: { foeMove, foeLevel: 100 },
});
/** The foe hits a holder that is only `type`. */
const asType = (type: PokemonType, foeMove: string): UnpackScenario => {
  const template: ScenarioSpec = {
    ...TEMPLATES["foe-hits-holder"],
    id: `unpack-holder-${PokemonType[type]}`,
    label: `The enemy attacks a ${PokemonType[type]}-type holder on two turns`,
    setup: ({ holder }) => setTypesOf(holder, [type]),
  };
  return { template, axes: { foeMove, foeLevel: 100 } };
};

const ANY_MOVE = [hit("TACKLE"), hit("WATER_GUN"), hit("SWIFT"), crit("TACKLE")];
const ANY: UnpackTwinOptions = { scenarios: ANY_MOVE };
const GULP_MISSILE: UnpackTwinOptions = { scenarios: [...ANY_MOVE, hit("SEISMIC_TOSS"), hit("SONIC_BOOM")] };
const FULL_HP: UnpackTwinOptions = { scenarios: [...ANY_MOVE, hit("TACKLE", { hp: "max-1" })] };

const ofType = (physical: string, special: string, extra?: string): UnpackTwinOptions => ({
  scenarios: [hit(physical), hit(special), ...(extra === undefined ? [] : [hit(extra)]), crit(special), hit("TACKLE")],
});
const ghostType = (): UnpackTwinOptions => ({
  scenarios: [
    asType(PokemonType.PSYCHIC, "LICK"),
    asType(PokemonType.PSYCHIC, "SHADOW_BALL"),
    asType(PokemonType.PSYCHIC, "TACKLE"),
    crit("TACKLE"),
  ],
});
const ROCK = ofType("ROCK_THROW", "POWER_GEM");
const GRASS = ofType("VINE_WHIP", "ABSORB");
const FIRE = ofType("FIRE_PUNCH", "EMBER");
const ICE = ofType("ICE_PUNCH", "POWDER_SNOW");
const ELECTRIC = ofType("THUNDER_PUNCH", "THUNDER_SHOCK");
const WATER = ofType("WATERFALL", "WATER_GUN");
const GHOST = ghostType();
const DARK = ofType("BITE", "SNARL");
const PSYCHIC = ofType("PSYCHO_CUT", "CONFUSION", "PSYWAVE");
const POISON = ofType("POISON_STING", "ACID");
const GROUND = ofType("BONE_CLUB", "MUD_SLAP");

const inWeather = (weather: string, other: string): UnpackTwinOptions => ({
  scenarios: [
    hit("TACKLE", { weather }),
    hit("HYPER_VOICE", { weather }),
    hit("TACKLE", { weather: other }),
    hit("HYPER_VOICE", { weather: other }),
  ],
});

const SUPER_EFFECTIVE: UnpackTwinOptions = {
  scenarios: [
    hit("KARATE_CHOP"),
    crit("KARATE_CHOP"),
    hit("TACKLE"),
    asType(PokemonType.STEEL, "KARATE_CHOP"),
    asType(PokemonType.STEEL, "TACKLE"),
  ],
};
const RESISTED: UnpackTwinOptions = {
  scenarios: [
    asType(PokemonType.STEEL, "TACKLE"),
    asType(PokemonType.STEEL, "KARATE_CHOP"),
    asType(PokemonType.STEEL, "WATER_GUN"),
    hit("TACKLE"),
  ],
};
const CRITICAL: UnpackTwinOptions = {
  scenarios: [crit("DOUBLE_SLAP"), hit("DOUBLE_SLAP"), crit("TACKLE"), hit("SWIFT")],
};
/** Dead Bark (Normal and, after its entry, Ghost): Water Gun and Ember are neutral, Bite is super effective. */
const DEAD_BARK: UnpackTwinOptions = {
  scenarios: [hit("WATER_GUN"), hit("EMBER"), hit("BITE"), crit("BITE")],
};

describe("B08 Unpack rows equal their class in battle (DamageReductionAbAttr, every damaging move)", () => {
  it("241:2", async () => await expectUnpackRowMatchesClass("241:2", GULP_MISSILE), TWIN_TIMEOUT);
  it("5130:0", async () => await expectUnpackRowMatchesClass("5130:0", ANY), TWIN_TIMEOUT);
  it("5136:0", async () => await expectUnpackRowMatchesClass("5136:0", ANY), TWIN_TIMEOUT);
  it("5364:1", async () => await expectUnpackRowMatchesClass("5364:1", ANY), TWIN_TIMEOUT);
  it("5408:0", async () => await expectUnpackRowMatchesClass("5408:0", ANY), TWIN_TIMEOUT);
  it("5412:1", async () => await expectUnpackRowMatchesClass("5412:1", ANY), TWIN_TIMEOUT);
  it("5454:1", async () => await expectUnpackRowMatchesClass("5454:1", ANY), TWIN_TIMEOUT);
  it("5460:3", async () => await expectUnpackRowMatchesClass("5460:3", ANY), TWIN_TIMEOUT);
  it("5645:1", async () => await expectUnpackRowMatchesClass("5645:1", DEAD_BARK), TWIN_TIMEOUT);
  it("5685:1", async () => await expectUnpackRowMatchesClass("5685:1", ANY), TWIN_TIMEOUT);
  it("5705:0", async () => await expectUnpackRowMatchesClass("5705:0", ANY), TWIN_TIMEOUT);
  it("5722:0", async () => await expectUnpackRowMatchesClass("5722:0", ANY), TWIN_TIMEOUT);
  it("5723:0", async () => await expectUnpackRowMatchesClass("5723:0", ANY), TWIN_TIMEOUT);
  it("5732:1", async () => await expectUnpackRowMatchesClass("5732:1", ANY), TWIN_TIMEOUT);
  it("5967:1", async () => await expectUnpackRowMatchesClass("5967:1", ANY), TWIN_TIMEOUT);
});

describe("B08 Unpack rows equal their class in battle (DamageReductionAbAttr, category, contact, full HP)", () => {
  it("5034:0", async () => await expectUnpackRowMatchesClass("5034:0", ANY), TWIN_TIMEOUT);
  it("5539:0", async () => await expectUnpackRowMatchesClass("5539:0", ANY), TWIN_TIMEOUT);
  it("5010:0", async () => await expectUnpackRowMatchesClass("5010:0", ANY), TWIN_TIMEOUT);
  it("5267:0", async () => await expectUnpackRowMatchesClass("5267:0", ANY), TWIN_TIMEOUT);
  it("5286:0", async () => await expectUnpackRowMatchesClass("5286:0", ANY), TWIN_TIMEOUT);
  it("5574:0", async () => await expectUnpackRowMatchesClass("5574:0", ANY), TWIN_TIMEOUT);
  it("5627:0", async () => await expectUnpackRowMatchesClass("5627:0", ANY), TWIN_TIMEOUT);
  it("5662:0", async () => await expectUnpackRowMatchesClass("5662:0", ANY), TWIN_TIMEOUT);
  it("5049:0", async () => await expectUnpackRowMatchesClass("5049:0", ANY), TWIN_TIMEOUT);
  it("5382:0", async () => await expectUnpackRowMatchesClass("5382:0", ANY), TWIN_TIMEOUT);
  it("5455:0", async () => await expectUnpackRowMatchesClass("5455:0", ANY), TWIN_TIMEOUT);
  it("6036:0", async () => await expectUnpackRowMatchesClass("6036:0", ANY), TWIN_TIMEOUT);
  it("5656:0", async () => await expectUnpackRowMatchesClass("5656:0", FULL_HP), TWIN_TIMEOUT);
});

describe("B08 Unpack rows equal their class in battle (DamageReductionAbAttr, category in a weather)", () => {
  it("5213:0", async () => await expectUnpackRowMatchesClass("5213:0", inWeather("SANDSTORM", "RAIN")), TWIN_TIMEOUT);
  it("5293:0", async () => await expectUnpackRowMatchesClass("5293:0", inWeather("SUNNY", "SANDSTORM")), TWIN_TIMEOUT);
  it("5506:1", async () => await expectUnpackRowMatchesClass("5506:1", inWeather("SANDSTORM", "RAIN")), TWIN_TIMEOUT);
  it("5601:2", async () => await expectUnpackRowMatchesClass("5601:2", inWeather("SANDSTORM", "RAIN")), TWIN_TIMEOUT);
  it("5660:0", async () => await expectUnpackRowMatchesClass("5660:0", inWeather("RAIN", "HEAVY_RAIN")), TWIN_TIMEOUT);
  it("5660:2", async () => await expectUnpackRowMatchesClass("5660:2", inWeather("HEAVY_RAIN", "RAIN")), TWIN_TIMEOUT);
});

describe("B08 Unpack rows equal their class in battle (DamageReductionAbAttr, move type)", () => {
  it("5041:1", async () => await expectUnpackRowMatchesClass("5041:1", ROCK), TWIN_TIMEOUT);
  it("5582:1", async () => await expectUnpackRowMatchesClass("5582:1", ROCK), TWIN_TIMEOUT);
  it("5075:1", async () => await expectUnpackRowMatchesClass("5075:1", GRASS), TWIN_TIMEOUT);
  it("5733:1", async () => await expectUnpackRowMatchesClass("5733:1", GRASS), TWIN_TIMEOUT);
  it("5465:2", async () => await expectUnpackRowMatchesClass("5465:2", FIRE), TWIN_TIMEOUT);
  it("5590:0", async () => await expectUnpackRowMatchesClass("5590:0", FIRE), TWIN_TIMEOUT);
  it("5696:0", async () => await expectUnpackRowMatchesClass("5696:0", FIRE), TWIN_TIMEOUT);
  it("5590:1", async () => await expectUnpackRowMatchesClass("5590:1", ICE), TWIN_TIMEOUT);
  it("5696:1", async () => await expectUnpackRowMatchesClass("5696:1", ELECTRIC), TWIN_TIMEOUT);
  it("5696:2", async () => await expectUnpackRowMatchesClass("5696:2", WATER), TWIN_TIMEOUT);
  it("5605:0", async () => await expectUnpackRowMatchesClass("5605:0", WATER), TWIN_TIMEOUT);
  it("5605:1", async () => await expectUnpackRowMatchesClass("5605:1", GROUND), TWIN_TIMEOUT);
  it("5523:1", async () => await expectUnpackRowMatchesClass("5523:1", GHOST), TWIN_TIMEOUT);
  it("5961:2", async () => await expectUnpackRowMatchesClass("5961:2", GHOST), TWIN_TIMEOUT);
  it("5666:1", async () => await expectUnpackRowMatchesClass("5666:1", GHOST), TWIN_TIMEOUT);
  it("5697:1", async () => await expectUnpackRowMatchesClass("5697:1", GHOST), TWIN_TIMEOUT);
  it("6069:3", async () => await expectUnpackRowMatchesClass("6069:3", GHOST), TWIN_TIMEOUT);
  it("5697:0", async () => await expectUnpackRowMatchesClass("5697:0", DARK), TWIN_TIMEOUT);
  it("6069:2", async () => await expectUnpackRowMatchesClass("6069:2", DARK), TWIN_TIMEOUT);
  it("5697:2", async () => await expectUnpackRowMatchesClass("5697:2", PSYCHIC), TWIN_TIMEOUT);
  it("6069:4", async () => await expectUnpackRowMatchesClass("6069:4", PSYCHIC), TWIN_TIMEOUT);
  it("5556:1", async () => await expectUnpackRowMatchesClass("5556:1", POISON), TWIN_TIMEOUT);
});

describe("B08 Unpack rows equal their class in battle (DamageReductionAbAttr, effectiveness, critical hits)", () => {
  it("5055:0", async () => await expectUnpackRowMatchesClass("5055:0", SUPER_EFFECTIVE), TWIN_TIMEOUT);
  it("5056:0", async () => await expectUnpackRowMatchesClass("5056:0", SUPER_EFFECTIVE), TWIN_TIMEOUT);
  it("5291:0", async () => await expectUnpackRowMatchesClass("5291:0", SUPER_EFFECTIVE), TWIN_TIMEOUT);
  it("5415:0", async () => await expectUnpackRowMatchesClass("5415:0", SUPER_EFFECTIVE), TWIN_TIMEOUT);
  it("5645:2", async () => await expectUnpackRowMatchesClass("5645:2", DEAD_BARK), TWIN_TIMEOUT);
  it("5664:2", async () => await expectUnpackRowMatchesClass("5664:2", SUPER_EFFECTIVE), TWIN_TIMEOUT);
  it("6004:0", async () => await expectUnpackRowMatchesClass("6004:0", SUPER_EFFECTIVE), TWIN_TIMEOUT);
  it("5705:1", async () => await expectUnpackRowMatchesClass("5705:1", RESISTED), TWIN_TIMEOUT);
  it("5375:0", async () => await expectUnpackRowMatchesClass("5375:0", CRITICAL), TWIN_TIMEOUT);
});
