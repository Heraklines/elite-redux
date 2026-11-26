/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B04 Unpack proofs: one battle twin per gates.json row (harness/unpack-twin.ts). A row key is listed in its
// declaration's `unpackRows` only because the line here passes. Every row here is blocked by the dump only by the
// honesty check (the class's feasibility line is worded differently from the block's).
//
// The weather is the battle's starting weather, so an entry meets it:
//   - weather forms (Forecast, Flower Gift): the declared probes (the default holder has no weather form, so nothing
//     happens) plus Castform or Cherrim coming in for the holder in each weather and in none, and back out. Both species
//     carry the ability as an innate too, and a form-driving innate is always on: in the rebuild (the ability under a
//     shadow id) that innate would run as well, so the switched-in Pokemon's innate slots are locked (Curiosity lock,
//     `erLockedAbilitySlots`) in both battles before it enters, and only its ability acts;
//   - clear the weather (Cloud Nine, In the Clouds): the declared probes plus an ordinary, a primal and no weather.
import { SpeciesId } from "#enums/species-id";
import { WeatherType } from "#enums/weather-type";
import { celebrate, type ScenarioSpec, TEMPLATES } from "#test/tests/elite-redux/decomp/harness/scenarios";
import {
  expectUnpackRowMatchesClass,
  type UnpackTwinOptions,
} from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = 1_200_000;

/** `holder` enters a battle that starts in `weather` (undefined: no weather). */
function enters(holder: SpeciesId, weather: WeatherType | undefined): ScenarioSpec {
  const name = weather === undefined ? "no weather" : WeatherType[weather];
  return {
    ...TEMPLATES.entry,
    id: `unpack-entry-${SpeciesId[holder]}-${name}`,
    label: `${SpeciesId[holder]} enters a battle that starts in ${name} and sits through two quiet turns`,
    holder,
    ...(weather === undefined ? {} : { weather }),
  };
}

/** `species` (innates locked) comes in for the holder in a battle that starts in `weather`, then goes back out. */
function switchesIn(species: SpeciesId, weather: WeatherType | undefined): ScenarioSpec {
  const name = weather === undefined ? "no weather" : WeatherType[weather];
  return {
    ...TEMPLATES.entry,
    id: `unpack-switch-in-${SpeciesId[species]}-${name}`,
    label: `${SpeciesId[species]} (innate slots locked) comes in during ${name}, then the holder comes back`,
    party: [species],
    ...(weather === undefined ? {} : { weather }),
    setup: ({ game }) => {
      game.scene.getPlayerParty()[1].customPokemonData.erLockedAbilitySlots = [1, 2, 3];
    },
    turns: [{ switchTo: 1 }, { switchTo: 1 }, celebrate()],
  };
}

const WEATHERS = [undefined, WeatherType.SUNNY, WeatherType.RAIN, WeatherType.HAIL, WeatherType.SNOW];

const FORECAST: UnpackTwinOptions = {
  scenarios: WEATHERS.map(weather => ({ template: switchesIn(SpeciesId.CASTFORM, weather) })),
};
const FLOWER_GIFT: UnpackTwinOptions = {
  scenarios: WEATHERS.map(weather => ({ template: switchesIn(SpeciesId.CHERRIM, weather) })),
};
const CLEAR_WEATHER: UnpackTwinOptions = {
  scenarios: [undefined, WeatherType.RAIN, WeatherType.SANDSTORM, WeatherType.HEAVY_RAIN].map(weather => ({
    template: enters(SpeciesId.BLISSEY, weather),
  })),
};

describe("B04 Unpack rows equal their class in battle", () => {
  describe("PostSummonFormChangeByWeatherAbAttr (effect.match-weather-form)", () => {
    it("59:1", async () => await expectUnpackRowMatchesClass("59:1", FORECAST), TWIN_TIMEOUT);
    it("122:1", async () => await expectUnpackRowMatchesClass("122:1", FLOWER_GIFT), TWIN_TIMEOUT);
  });

  describe("PostSummonClearWeatherAbAttr (effect.clear-weather, primal weather too)", () => {
    it("13:1", async () => await expectUnpackRowMatchesClass("13:1", CLEAR_WEATHER), TWIN_TIMEOUT);
    it("6020:2", async () => await expectUnpackRowMatchesClass("6020:2", CLEAR_WEATHER), TWIN_TIMEOUT);
  });
});
