/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B11 Unpack proofs: one battle twin per gates.json row of SelfHighestStatBoostOnSummonAbAttr (harness/unpack-twin.ts).
// Each row's key is listed in the declaration's `unpackRows` only because the line here passes.
//
// The holder enters as species whose highest stat differs (Special Defense, Attack, Speed, Defense, Special Attack), in
// the row's own weather, and the declared weathers are completed with their strong forms.
//
// PriorityModifierAbAttr has no row proof: the engine asks a move's priority only in a preview (`Move.getPriority`
// defaults to simulated, and the turn order passes true), so the class never acts outside one and the twin cannot pass.
import { SpeciesId } from "#enums/species-id";
import { WeatherType } from "#enums/weather-type";
import { type ScenarioSpec, TEMPLATES } from "#test/tests/elite-redux/decomp/harness/scenarios";
import {
  expectUnpackRowMatchesClass,
  type UnpackTwinOptions,
} from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = 1_200_000;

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
