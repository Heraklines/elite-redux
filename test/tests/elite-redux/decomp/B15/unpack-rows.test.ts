/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B15 Unpack proofs (harness/unpack-twin.ts). A row's key is listed in its declaration's `unpackRows` only because its line
// here passes and nothing structural keeps it closed.
//
// PostTurnHurtNonTypedAbAttr: battle-equal for stock abilities, but the rows STAY CLOSED (moment gate): the end-of-turn
// trigger adds "the holder is not fainted", which the class does not check, so no key is listed. Besides the declared
// weather probes, every row sits through quiet turns against a foe of each spared type of the shipped users (Poison, Fire,
// Ghost, Dark, Ice), a Magic Guard foe, a hurt Poison Heal foe (healed instead when the row says so) and a double battle (an
// ally is hurt only by the field-wide rows). The weather-gated row (Christmas Nightmare, hail or snow) runs them in hail.
//
// RelativityDefenseReductionAbAttr 5911:1 (opened by the automatic check; this is its battle proof): the attacker must have
// moved before me this turn. A level 30 enemy is slower than the holder (no reduction), a level 100 enemy is faster
// (reduced), Swift has +2 priority in Elite Redux (reduced even from the slow enemy), and a critical hit from the fast one.
import { MoveId } from "#enums/move-id";
import { scaleTimeout } from "#test/constants";
import { type Axes, type ScenarioSpec, TEMPLATES } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

const QUIET_DOUBLES: ScenarioSpec = {
  ...TEMPLATES["doubles-ally"],
  id: "unpack-quiet-doubles",
  label: "Doubles: two quiet turns next to an ally",
  foeMoves: [MoveId.CELEBRATE],
};

function hurtScenarios(weather?: string) {
  const inWeather = (axes: Axes): Axes => (weather === undefined ? axes : { ...axes, weather });
  return {
    scenarios: [
      { axes: inWeather({}) },
      ...["POISON", "FIRE", "GHOST", "DARK", "ICE"].map(foeType => ({ axes: inWeather({ foeType }) })),
      { axes: inWeather({ foeAbility: "MAGIC_GUARD" }) },
      { axes: inWeather({ foeAbility: "POISON_HEAL", foeHp: "50%" }) },
      { template: QUIET_DOUBLES, axes: inWeather({}) },
    ],
  };
}

describe("B15 PostTurnHurtNonTyped rows: battle-equal for stock abilities; stays closed: moment gate", () => {
  it("5314:0", async () => await expectUnpackRowMatchesClass("5314:0", hurtScenarios()), TWIN_TIMEOUT);
  it("5367:0", async () => await expectUnpackRowMatchesClass("5367:0", hurtScenarios()), TWIN_TIMEOUT);
  it("5427:2", async () => await expectUnpackRowMatchesClass("5427:2", hurtScenarios()), TWIN_TIMEOUT);
  it("5476:0", async () => await expectUnpackRowMatchesClass("5476:0", hurtScenarios()), TWIN_TIMEOUT);
  it("5575:0", async () => await expectUnpackRowMatchesClass("5575:0", hurtScenarios()), TWIN_TIMEOUT);
  it("5643:0", async () => await expectUnpackRowMatchesClass("5643:0", hurtScenarios("HAIL")), TWIN_TIMEOUT);
  it("5945:0", async () => await expectUnpackRowMatchesClass("5945:0", hurtScenarios()), TWIN_TIMEOUT);
});

describe("B15 Unpack rows equal their class in battle (RelativityDefenseReductionAbAttr)", () => {
  it(
    "5911:1",
    async () =>
      await expectUnpackRowMatchesClass("5911:1", {
        scenarios: [
          { axes: { foeMove: "TACKLE" } },
          { axes: { foeMove: "TACKLE", foeLevel: 100 } },
          { axes: { foeMove: "SURF", foeLevel: 100 } },
          { axes: { foeMove: "SWIFT" } },
          { template: TEMPLATES["foe-crits-holder"], axes: { foeMove: "TACKLE", foeLevel: 100 } },
        ],
      }),
    TWIN_TIMEOUT,
  );
});
