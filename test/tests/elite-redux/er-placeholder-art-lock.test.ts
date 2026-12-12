/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isErGenericPoolBanned, isErGenericTrainerSpeciesBanned } from "#data/elite-redux/er-generic-pool-bans";
import { isErLockedSpecies } from "#data/elite-redux/er-locked-species";
import { ErSpeciesId } from "#enums/er-species-id";
import { describe, expect, it } from "vitest";

// Arena.checkLegendBST rejects any isErLockedSpecies id, so locking covers wild rolls too.
describe("ER placeholder-art species", () => {
  it.each([
    ErSpeciesId.SLATE,
    ErSpeciesId.HEATRAN_MEGA,
    ErSpeciesId.DARKRAI_MEGA,
    ErSpeciesId.ZERAORA_MEGA,
  ])("id %i is locked and banned from trainers and generic pools", id => {
    expect(isErLockedSpecies(id)).toBe(true);
    expect(isErGenericTrainerSpeciesBanned(id)).toBe(true);
    expect(isErGenericPoolBanned(id, "x")).toBe(true);
  });
});
