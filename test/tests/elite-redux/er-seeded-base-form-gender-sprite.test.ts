/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ER seeds a "Normal" base form on species it adds a Mega to. That form must keep the species'
// genderDiffs flag, or a female Pyroar (and Meowstic, Hippopotas, ...) loads the male back sprite.

import { allSpecies } from "#data/data-lists";
import { SpeciesId } from "#enums/species-id";
import { describe, expect, it } from "vitest";

describe("ER seeded base forms keep the species' gender sprite lookup", () => {
  it("female Pyroar back sprite key is the female atlas", () => {
    const pyroar = allSpecies.find(s => s.speciesId === SpeciesId.PYROAR)!;
    const baseForm = pyroar.forms.find(f => f.formKey === "")!;
    expect(baseForm.genderDiffs).toBe(true);
    expect(baseForm.getBaseSpriteKey(true, 0)).toBe(`female__${SpeciesId.PYROAR}`);
  });

  it("every species with a plain base form agrees with the species on genderDiffs", () => {
    const bad = allSpecies
      .filter(s => s.genderDiffs && s.forms.length > 0)
      .filter(s => s.forms.find(f => f.formKey === "")?.genderDiffs === false)
      .map(s => SpeciesId[s.speciesId]);
    expect(bad).toEqual([]);
  });
});
