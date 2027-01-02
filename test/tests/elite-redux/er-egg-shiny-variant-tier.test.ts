/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */
// The shiny tiers a species can unlock must never depend on the downloaded sprite list (`variantData`):
// ER customs are not in it at all, and a failed download used to save tier 2/3 shinies without their tier.
import { allSpecies } from "#data/data-lists";
import { DexAttr } from "#enums/dex-attr";
import { clearVariantData, variantData } from "#sprites/variant";
import { afterEach, describe, expect, it } from "vitest";

describe("shiny tier eligibility", () => {
  const original = { ...variantData };
  afterEach(() => {
    Object.assign(variantData, original);
  });

  it("every species can unlock tiers 2 and 3 without the sprite list", () => {
    clearVariantData();
    const tiers = DexAttr.VARIANT_2 | DexAttr.VARIANT_3;
    const blocked = allSpecies.filter(s => s && (s.getFullUnlocksData() & tiers) !== tiers).map(s => s.speciesId);
    expect(blocked).toEqual([]);
  });
});
