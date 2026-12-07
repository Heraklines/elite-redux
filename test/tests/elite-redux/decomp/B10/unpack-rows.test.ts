/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B10 Unpack battle twins of PostTurnDrainAbAttr (harness/unpack-twin.ts): Life Steal 5439:0, Soul Tap 5521:0 (fog only) and
// Poseidon's Dominion 5485:3 (a sixth, trapped foes only). Battle-equal for stock abilities, but the rows STAY CLOSED (moment
// gate): the end-of-turn trigger adds "the holder is not fainted", which the class does not check, so no key is listed in
// the declaration's `unpackRows`.
//
// Every row sits through quiet turns at half HP (so the heal shows): plain, in fog and in eerie fog, against a Liquid Ooze
// enemy (I am hurt instead), a Magic Guard enemy (it loses nothing, so I gain nothing), an enemy at 1 HP (the drain knocks it
// out), next to an ally in a double battle (both enemies are adjacent), and after trapping the enemy with Mean Look
// (permanent) and with Whirlpool (it runs out). Soul Tap's rows run in fog, where its gate is open, except the plain one.
import { MoveId } from "#enums/move-id";
import { scaleTimeout } from "#test/constants";
import {
  type Axes,
  celebrate,
  type ScenarioSpec,
  TEMPLATES,
  use,
} from "#test/tests/elite-redux/decomp/harness/scenarios";
import {
  expectUnpackRowMatchesClass,
  type UnpackTwinOptions,
} from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

const QUIET_DOUBLES: ScenarioSpec = {
  ...TEMPLATES["doubles-ally"],
  id: "unpack-quiet-doubles",
  label: "Doubles: two quiet turns next to an ally",
  foeMoves: [MoveId.CELEBRATE],
};

const MEAN_LOOK_THEN_QUIET: ScenarioSpec = {
  ...TEMPLATES["quiet-turns"],
  id: "unpack-mean-look",
  label: "The holder traps the enemy with Mean Look, then two quiet turns",
  holderMoves: [MoveId.MEAN_LOOK, MoveId.CELEBRATE],
  turns: [use(MoveId.MEAN_LOOK), celebrate(), celebrate()],
};

const WHIRLPOOL_THEN_QUIET: ScenarioSpec = {
  ...TEMPLATES["quiet-turns"],
  id: "unpack-whirlpool",
  label: "The holder traps the enemy with Whirlpool, then sits until the trap runs out",
  holderMoves: [MoveId.WHIRLPOOL, MoveId.CELEBRATE],
  turns: [use(MoveId.WHIRLPOOL), celebrate(), celebrate(), celebrate(), celebrate(), celebrate(), celebrate()],
};

function drainScenarios(weather?: string): UnpackTwinOptions {
  const inWeather = (axes: Axes): Axes => (weather === undefined ? axes : { ...axes, weather });
  return {
    scenarios: [
      { axes: { hp: "50%" } },
      { axes: inWeather({ hp: "50%" }) },
      { axes: { hp: "50%", weather: "FOG" } },
      { axes: { hp: "50%", weather: "EERIE_FOG" } },
      { axes: inWeather({ hp: "50%", foeAbility: "LIQUID_OOZE" }) },
      { axes: inWeather({ hp: "50%", foeAbility: "MAGIC_GUARD" }) },
      { axes: inWeather({ hp: "50%", foeHp: 1 }) },
      { template: QUIET_DOUBLES, axes: inWeather({ hp: "50%" }) },
      { template: MEAN_LOOK_THEN_QUIET, axes: inWeather({ hp: "50%" }) },
      { template: WHIRLPOOL_THEN_QUIET, axes: inWeather({ hp: "50%", foeLevel: 100 }) },
    ],
  };
}

describe("B10 PostTurnDrain rows: battle-equal for stock abilities; stays closed: moment gate", () => {
  it("5439:0", async () => await expectUnpackRowMatchesClass("5439:0", drainScenarios()), TWIN_TIMEOUT);
  it("5521:0", async () => await expectUnpackRowMatchesClass("5521:0", drainScenarios("FOG")), TWIN_TIMEOUT);
  it("5485:3", async () => await expectUnpackRowMatchesClass("5485:3", drainScenarios()), TWIN_TIMEOUT);
});
