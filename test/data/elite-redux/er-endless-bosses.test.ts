/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { speciesStarterCosts } from "#balance/starters";
import { allSpecies } from "#data/data-lists";
import {
  getErEndlessRaidBossPool,
  pickErEndlessRaidBoss,
  resetErEndlessRaidBossPoolForTests,
} from "#data/elite-redux/er-endless-bosses";
import { ErSpeciesId } from "#enums/er-species-id";
import { afterEach, describe, expect, it } from "vitest";

afterEach(() => resetErEndlessRaidBossPoolForTests());

describe("Elite Redux Endless raid boss pool", () => {
  it("uses at most 20 strongest-form bosses from cost 10+ starter lines", () => {
    const pool = getErEndlessRaidBossPool();
    const starterCosts = speciesStarterCosts as Record<number, number | undefined>;
    expect(pool.length).toBeGreaterThan(1);
    expect(pool.length).toBeLessThanOrEqual(20);
    for (const candidate of pool) {
      if (Number(candidate.species.speciesId) !== ErSpeciesId.CASCOON_PRIMAL) {
        const root = candidate.species.getRootSpeciesId(true);
        expect(starterCosts[root]).toBeGreaterThanOrEqual(10);
        const strongestLineTotal = allSpecies
          .filter(species => species.getRootSpeciesId(true) === root)
          .reduce(
            (best, species) => Math.max(best, species.baseTotal, ...species.forms.map(form => form.baseTotal)),
            0,
          );
        expect(candidate.baseTotal).toBe(strongestLineTotal);
      }
      expect(candidate.species.forms[candidate.formIndex]?.baseTotal ?? candidate.species.baseTotal).toBe(
        candidate.baseTotal,
      );
    }
  });

  it("keeps Primal Cascoon and always uses Mega Moltres Ex", () => {
    const pool = getErEndlessRaidBossPool();
    expect(pool.some(candidate => Number(candidate.species.speciesId) === ErSpeciesId.CASCOON_PRIMAL)).toBe(true);
    const moltresEx = pool.find(candidate => Number(candidate.species.speciesId) === ErSpeciesId.MOLTRES_EX);
    expect(moltresEx).toBeDefined();
    expect(moltresEx?.species.forms[moltresEx.formIndex]?.formKey).toMatch(/mega/i);
  });

  it("never puts a second Primal Cascoon in the same raid", () => {
    const cascoon = ErSpeciesId.CASCOON_PRIMAL;
    const rolls = Array.from({ length: 2000 }, (_, i) => i * 7919);
    // Cascoon is first in the pool, so roll 0 picks it when it is allowed.
    expect(Number(pickErEndlessRaidBoss(0).species.speciesId)).toBe(cascoon);
    for (const roll of rolls) {
      expect(Number(pickErEndlessRaidBoss(roll, [cascoon]).species.speciesId)).not.toBe(cascoon);
      expect(Number(pickErEndlessRaidBoss(roll, [123, cascoon]).species.speciesId)).not.toBe(cascoon);
    }
  });
});
