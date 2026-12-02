/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B16 Unpack battle twins: one per gates.json row of ErWeatherSummonAbAttr and ErTerrainSummonAbAttr (harness/unpack-twin.ts).
// Battle-equal outside Endless Ability Echo; the rows STAY CLOSED (echo name rule: the class names lack "PostSummon", so under
// Ability Echo the class applies twice and the unpacked rule once), so no key is listed in the declarations' `unpackRows`.
//
// The rows keep class checks the block bundles as its own feasibility (a lasting weather cannot be overwritten, the
// weather or terrain must differ) and the length patch, so besides the declared entry scenario each row runs:
//   - the battle starting in its own weather (nothing to do) and in Heavy rain (a lasting weather refuses an ordinary one);
//   - a long battle, so a weather or terrain that lasts 5 turns instead of 8 ends on a different turn;
//   - a re-entry with a Mystical Rock while another weather or terrain is up: the replacement and the extender (+2 turns);
//   - a re-entry while its own terrain is still up (nothing to do).
import { modifierTypes } from "#data/data-lists";
import { TerrainType } from "#data/terrain";
import { SpeciesId } from "#enums/species-id";
import { WeatherType } from "#enums/weather-type";
import { scaleTimeout } from "#test/constants";
import {
  celebrate,
  type ScenarioContext,
  type ScenarioSpec,
  TEMPLATES,
} from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { setTerrainOf, setWeatherOf } from "#test/tests/elite-redux/decomp/harness/world";
import { getModifierType } from "#utils/modifier-utils";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(600_000);
const QUIET_TURNS = Array.from({ length: 11 }, () => celebrate());

/** The holder enters and the battle goes on long enough for any weather or terrain it set to run out. */
const LONG_ENTRY: ScenarioSpec = {
  ...TEMPLATES.entry,
  id: "unpack-long-entry",
  label: "The holder enters and sits through eleven quiet turns",
  turns: QUIET_TURNS,
};

/** After its first entry, the holder gets `setup`, switches out and comes back in, then sits through eleven turns. */
function reentry(id: string, label: string, setup?: (ctx: ScenarioContext) => void): ScenarioSpec {
  return {
    ...TEMPLATES.entry,
    id,
    label,
    party: [SpeciesId.MAGIKARP],
    ...(setup === undefined ? {} : { setup }),
    turns: [{ switchTo: 1 }, { switchTo: 1 }, ...QUIET_TURNS],
  };
}

function giveMysticalRock({ game, holder }: ScenarioContext): void {
  game.scene.addModifier(getModifierType(modifierTypes.MYSTICAL_ROCK).newModifier(holder), true);
}

const weatherScenarios = (own: keyof typeof WeatherType) => ({
  scenarios: [
    { axes: { weather: own } },
    { axes: { weather: "HEAVY_RAIN" } },
    { template: LONG_ENTRY },
    {
      template: reentry(
        "unpack-weather-reentry",
        "The holder comes back with a Mystical Rock into another weather",
        ctx => {
          giveMysticalRock(ctx);
          setWeatherOf(ctx.game, own === "RAIN" ? WeatherType.SUNNY : WeatherType.RAIN);
        },
      ),
    },
  ],
});

const terrainScenarios = (own: keyof typeof TerrainType) => ({
  scenarios: [
    { template: LONG_ENTRY },
    {
      template: reentry(
        "unpack-terrain-reentry",
        "The holder comes back with a Mystical Rock into another terrain",
        ctx => {
          giveMysticalRock(ctx);
          setTerrainOf(ctx.game, own === "ELECTRIC" ? TerrainType.GRASSY : TerrainType.ELECTRIC);
        },
      ),
    },
    { template: reentry("unpack-terrain-reentry-same", "The holder comes back while its own terrain is still up") },
  ],
});

describe("B16 weather and terrain summon rows: battle-equal outside Endless Ability Echo; stays closed: echo name rule", () => {
  it(
    "ErWeatherSummonAbAttr rows",
    async () => {
      await expectUnpackRowMatchesClass("2:0", weatherScenarios("RAIN"));
      await expectUnpackRowMatchesClass("45:0", weatherScenarios("SANDSTORM"));
      await expectUnpackRowMatchesClass("70:0", weatherScenarios("SUNNY"));
      await expectUnpackRowMatchesClass("117:0", weatherScenarios("HAIL"));
      await expectUnpackRowMatchesClass("288:0", weatherScenarios("SUNNY"));
      await expectUnpackRowMatchesClass("5232:0", weatherScenarios("RAIN"));
      await expectUnpackRowMatchesClass("5445:0", weatherScenarios("SANDSTORM"));
      await expectUnpackRowMatchesClass("5568:0", weatherScenarios("RAIN"));
      await expectUnpackRowMatchesClass("5632:0", weatherScenarios("HAIL"));
      await expectUnpackRowMatchesClass("6028:0", weatherScenarios("SUNNY"));
    },
    TWIN_TIMEOUT,
  );

  it(
    "ErTerrainSummonAbAttr rows",
    async () => {
      await expectUnpackRowMatchesClass("227:0", terrainScenarios("PSYCHIC"));
      await expectUnpackRowMatchesClass("228:0", terrainScenarios("MISTY"));
      await expectUnpackRowMatchesClass("229:0", terrainScenarios("GRASSY"));
      await expectUnpackRowMatchesClass("289:0", terrainScenarios("ELECTRIC"));
      await expectUnpackRowMatchesClass("20000:2", terrainScenarios("PSYCHIC"));
    },
    TWIN_TIMEOUT,
  );
});
