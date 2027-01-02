/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  buildErVanillaActionAtlasTarget,
  ER_VANILLA_ACTION_CLIP_SLUGS,
  resolveErVanillaActionSlug,
} from "#data/elite-redux/er-vanilla-action-clips";
import { describe, expect, it } from "vitest";

describe("er-vanilla-action-clips", () => {
  it("resolves verified vanilla species, Megas, Primals, and Regional forms", () => {
    expect(ER_VANILLA_ACTION_CLIP_SLUGS.size).toBeGreaterThan(1500);
    expect(resolveErVanillaActionSlug("Gyarados")).toBe("gyarados");
    expect(resolveErVanillaActionSlug("Mewtwo")).toBe("mewtwo");
    expect(resolveErVanillaActionSlug("Groudon", "primal")).toBe("groudon_primal");
    expect(resolveErVanillaActionSlug("Charizard", "mega-x")).toBe("charizard_mega_x");
    expect(resolveErVanillaActionSlug("Charizard", "mega-y")).toBe("charizard_mega_y");
    expect(resolveErVanillaActionSlug("Raichu", "alola")).toBe("raichu_alolan");
    expect(resolveErVanillaActionSlug("Ponyta", "galar")).toBe("ponyta_galarian");
    expect(resolveErVanillaActionSlug("Arcanine", "hisui")).toBe("arcanine_hisuian");
    expect(resolveErVanillaActionSlug("Mr. Mime")).toBe("mr_mime");
    expect(resolveErVanillaActionSlug("Ho-Oh")).toBe("ho_oh");
  });

  it("excludes visually audited broken sprites (wrong mon / Mega reversion / duplicate)", () => {
    expect(resolveErVanillaActionSlug("Pidgeot", "mega")).toBeNull();
    expect(resolveErVanillaActionSlug("Sunkern")).toBeNull();
    expect(resolveErVanillaActionSlug("Deoxys", "speed")).toBeNull();
    expect(resolveErVanillaActionSlug("Crobat", "mega")).toBeNull();
    expect(resolveErVanillaActionSlug("Barbaracle", "mega")).toBeNull();
  });

  it("builds exact front, back, shiny, and black-shiny atlas keys & paths", () => {
    expect(buildErVanillaActionAtlasTarget("gyarados", { back: false, shiny: false, variant: 0 })).toEqual({
      slug: "gyarados",
      key: "pkmn__eract__gyarados",
      atlasPath: "elite-redux/gyarados/front",
    });
    expect(buildErVanillaActionAtlasTarget("gyarados", { back: true, shiny: true, variant: 1 })).toEqual({
      slug: "gyarados",
      key: "pkmn__back__eract__gyarados_shiny2",
      atlasPath: "elite-redux/gyarados/shiny-back-2",
    });
    expect(
      buildErVanillaActionAtlasTarget("mewtwo", { back: false, shiny: true, variant: 0, blackShiny: true }),
    ).toEqual({
      slug: "mewtwo",
      key: "pkmn__eract__mewtwo-erblack",
      atlasPath: "black/elite-redux/mewtwo/front",
    });
  });
});
