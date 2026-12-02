/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B11 Unpack proofs: one battle twin per gates.json row of SelfHighestStatBoostOnSummonAbAttr and PriorityModifierAbAttr
// (harness/unpack-twin.ts). Each row's key is listed in its declaration's `unpackRows` only because the line here passes.
//
// SelfHighestStatBoostOnSummon: the holder enters as species whose highest stat differs (Special Defense, Attack, Speed,
// Defense, Special Attack), in the row's own weather, and the declared weathers are completed with their strong forms.
// These six rows STAY CLOSED although their twins pass (their keys are not in `unpackRows`): Endless Ability Echo applies
// the class twice and the rule's PostSummonAbAttr carrier once, which no twin shows (gate-row.ts structuralUnpackCauses).
//
// PriorityModifier: the engine asks a move's priority only in a preview (`Move.getPriority` defaults to simulated, and the
// turn order passes true), so the class acts through the turn order alone; the helper counts that preview because a
// battle with the class's apply made a no-op shows the other turn order. A +1 row: slow Shuckle uses the row's move
// against a fast Ninjask that attacks (the bonus decides who moves first), uses it again below full HP after the hit
// (the full-HP rows refuse) and then uses Tackle (no row takes it). A -3 row: fast Ninjask uses an inaccurate move
// against a slow Shuckle that attacks, then Tackle. The declared scenarios add the HP levels and the foe's moves.
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { WeatherType } from "#enums/weather-type";
import { scaleTimeout } from "#test/constants";
import { type ScenarioSpec, TEMPLATES, use } from "#test/tests/elite-redux/decomp/harness/scenarios";
import {
  expectUnpackRowMatchesClass,
  type UnpackTwinOptions,
} from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

/** The holder enters as `holder`, in `weather` from the battle start (a template weather, not an axis set after the entry). */
const enters = (holder: SpeciesId, weather?: WeatherType): ScenarioSpec => ({
  ...TEMPLATES.entry,
  id: `unpack-entry-${SpeciesId[holder]}`,
  label: `The holder enters as ${SpeciesId[holder]}`,
  holder,
  ...(weather === undefined ? {} : { weather }),
});
const SPECIES = [SpeciesId.BLISSEY, SpeciesId.MACHAMP, SpeciesId.ELECTRODE, SpeciesId.SHUCKLE, SpeciesId.ALAKAZAM];

/** Entry as each species in `weather` (the row's own, or none), plus the strong forms the declared probes lack. */
function highestScenarios(weather?: WeatherType): UnpackTwinOptions {
  return {
    scenarios: [
      ...SPECIES.map(holder => ({ template: enters(holder, weather) })),
      ...["HARSH_SUN", "HEAVY_RAIN", "EERIE_FOG"].map(strong => ({ axes: { weather: strong } })),
    ],
  };
}

/** The turn-order scenario of a +1 row (slow holder, fast foe) or a -3 row (fast holder, slow foe) with `move`. */
function turnOrder(move: MoveId, holderFaster = false): UnpackTwinOptions {
  const [holder, foe] = holderFaster ? [SpeciesId.NINJASK, SpeciesId.SHUCKLE] : [SpeciesId.SHUCKLE, SpeciesId.NINJASK];
  const template: ScenarioSpec = {
    ...TEMPLATES["holder-hits-foe"],
    id: `unpack-priority-${SpeciesId[holder]}-${MoveId[move]}`,
    label: `${SpeciesId[holder]} uses ${MoveId[move]} against ${SpeciesId[foe]}, which attacks`,
    holder,
    foe,
    foeLevel: 100,
    foeMoves: [MoveId.TACKLE],
    holderMoves: [move, MoveId.TACKLE, MoveId.CELEBRATE],
    turns: holderFaster ? [use(move), use(MoveId.TACKLE)] : [use(move), use(move), use(MoveId.TACKLE)],
  };
  return { scenarios: [{ template }] };
}

describe("B11 Unpack rows equal their class in battle (SelfHighestStatBoostOnSummonAbAttr)", () => {
  it("5068:0", async () => await expectUnpackRowMatchesClass("5068:0", highestScenarios()), TWIN_TIMEOUT);
  it(
    "5094:0",
    async () => await expectUnpackRowMatchesClass("5094:0", highestScenarios(WeatherType.RAIN)),
    TWIN_TIMEOUT,
  );
  it(
    "5117:0",
    async () => await expectUnpackRowMatchesClass("5117:0", highestScenarios(WeatherType.SUNNY)),
    TWIN_TIMEOUT,
  );
  it("5258:0", async () => await expectUnpackRowMatchesClass("5258:0", highestScenarios()), TWIN_TIMEOUT);
  it(
    "5329:0",
    async () => await expectUnpackRowMatchesClass("5329:0", highestScenarios(WeatherType.FOG)),
    TWIN_TIMEOUT,
  );
  it("5608:1", async () => await expectUnpackRowMatchesClass("5608:1", highestScenarios()), TWIN_TIMEOUT);
});

describe("B11 Unpack rows equal their class in battle (PriorityModifierAbAttr)", () => {
  // Punching moves at full HP.
  it("5015:0", async () => await expectUnpackRowMatchesClass("5015:0", turnOrder(MoveId.MEGA_PUNCH)), TWIN_TIMEOUT);
  // 25 base power or less (Double Slap is 25).
  it("5026:1", async () => await expectUnpackRowMatchesClass("5026:1", turnOrder(MoveId.DOUBLE_SLAP)), TWIN_TIMEOUT);
  // Fire at full HP.
  it("5089:0", async () => await expectUnpackRowMatchesClass("5089:0", turnOrder(MoveId.EMBER)), TWIN_TIMEOUT);
  it("5368:4", async () => await expectUnpackRowMatchesClass("5368:4", turnOrder(MoveId.EMBER)), TWIN_TIMEOUT);
  // Ice at full HP.
  it("5100:0", async () => await expectUnpackRowMatchesClass("5100:0", turnOrder(MoveId.ICE_BEAM)), TWIN_TIMEOUT);
  // Accuracy below 80, -3 priority (Zap Cannon is 50).
  it(
    "5106:1",
    async () => await expectUnpackRowMatchesClass("5106:1", turnOrder(MoveId.ZAP_CANNON, true)),
    TWIN_TIMEOUT,
  );
  it(
    "5132:2",
    async () => await expectUnpackRowMatchesClass("5132:2", turnOrder(MoveId.ZAP_CANNON, true)),
    TWIN_TIMEOUT,
  );
  // Electric at full HP.
  it("5166:0", async () => await expectUnpackRowMatchesClass("5166:0", turnOrder(MoveId.THUNDER_SHOCK)), TWIN_TIMEOUT);
  it(
    "20002:1",
    async () => await expectUnpackRowMatchesClass("20002:1", turnOrder(MoveId.THUNDER_SHOCK)),
    TWIN_TIMEOUT,
  );
  // Ghost, Dark at full HP.
  it("5251:0", async () => await expectUnpackRowMatchesClass("5251:0", turnOrder(MoveId.LICK)), TWIN_TIMEOUT);
  it("5279:0", async () => await expectUnpackRowMatchesClass("5279:0", turnOrder(MoveId.BITE)), TWIN_TIMEOUT);
  // Water at full HP (not Water Gun: it already has +1 in Elite Redux).
  it("5281:0", async () => await expectUnpackRowMatchesClass("5281:0", turnOrder(MoveId.WATER_PULSE)), TWIN_TIMEOUT);
  it("6073:0", async () => await expectUnpackRowMatchesClass("6073:0", turnOrder(MoveId.WATER_PULSE)), TWIN_TIMEOUT);
  // Fairy at full HP.
  it("5332:0", async () => await expectUnpackRowMatchesClass("5332:0", turnOrder(MoveId.DAZZLING_GLEAM)), TWIN_TIMEOUT);
  // Sound moves at full HP.
  it("5468:0", async () => await expectUnpackRowMatchesClass("5468:0", turnOrder(MoveId.HYPER_VOICE)), TWIN_TIMEOUT);
  it("20015:0", async () => await expectUnpackRowMatchesClass("20015:0", turnOrder(MoveId.HYPER_VOICE)), TWIN_TIMEOUT);
  // Flying, always.
  it("5624:0", async () => await expectUnpackRowMatchesClass("5624:0", turnOrder(MoveId.WING_ATTACK)), TWIN_TIMEOUT);
  it("20023:0", async () => await expectUnpackRowMatchesClass("20023:0", turnOrder(MoveId.WING_ATTACK)), TWIN_TIMEOUT);
});
