/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B04 Unpack proofs: one battle twin per gates.json row (harness/unpack-twin.ts). A row key is listed in its
// declaration's `unpackRows` only because the line here passes. Every row here is blocked by the dump only by the
// honesty check (the class's feasibility line is worded differently from the block's).
//
// Clear the weather (Cloud Nine, In the Clouds): the declared probes plus an ordinary, a primal and no weather at the
// start of the battle, so the holder's entry meets it.
//
// Forecast 59:1 and Flower Gift 122:1 have no proof (requests/completion/work/B04.md, "Wave 3 outcome"): Castform and
// Cherrim carry the ability as an always-on form-driving innate that runs again next to the rebuild, and with their
// innate slots locked the rebuild still shows an extra ability flyout in every weather.
import { SpeciesId } from "#enums/species-id";
import { WeatherType } from "#enums/weather-type";
import { scaleTimeout } from "#test/constants";
import { type ScenarioSpec, TEMPLATES } from "#test/tests/elite-redux/decomp/harness/scenarios";
import {
  expectUnpackRowMatchesClass,
  type UnpackTwinOptions,
} from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

/** The holder enters a battle that starts in `weather` (undefined: no weather). */
function entersIn(weather: WeatherType | undefined): ScenarioSpec {
  const name = weather === undefined ? "no weather" : WeatherType[weather];
  return {
    ...TEMPLATES.entry,
    id: `unpack-entry-${name}`,
    label: `The holder enters a battle that starts in ${name} and sits through two quiet turns`,
    holder: SpeciesId.BLISSEY,
    ...(weather === undefined ? {} : { weather }),
  };
}

const CLEAR_WEATHER: UnpackTwinOptions = {
  scenarios: [undefined, WeatherType.RAIN, WeatherType.SANDSTORM, WeatherType.HEAVY_RAIN].map(weather => ({
    template: entersIn(weather),
  })),
};

describe("B04 Unpack rows equal their class in battle", () => {
  describe("PostSummonClearWeatherAbAttr (effect.clear-weather, primal weather too)", () => {
    it("13:1", async () => await expectUnpackRowMatchesClass("13:1", CLEAR_WEATHER), TWIN_TIMEOUT);
    it("6020:2", async () => await expectUnpackRowMatchesClass("6020:2", CLEAR_WEATHER), TWIN_TIMEOUT);
  });
});
