/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getBiomeHasProps } from "#data/biome-props";
import { ER_BOOT_BIOMES, ER_BOOT_SHOP_KEEPERS } from "#data/elite-redux/er-boot-asset-config";
import {
  ER_ALL_DEFERRED_BGM_FILES,
  ER_DEFERRED_ITEM_ICON_KEYS,
  getBiomeCoreAssetSpecs,
  getDeferredItemIconPath,
} from "#data/elite-redux/er-deferred-assets";
import {
  arePackedErIconAtlasesLoaded,
  ER_PACKED_ICON_ATLAS_KEYS,
  hasErIconTexture,
  resolveErIconAtlasKey,
  resolveErIconFrame,
} from "#data/elite-redux/er-icon-atlas";
import { ER_MOBILE_DEFERRED_BGM_FILES } from "#data/elite-redux/er-mobile-performance";
import { ER_SPRITE_MANIFEST } from "#data/elite-redux/er-sprite-manifest";
import { BiomeId } from "#enums/biome-id";
import { describe, expect, it, vi } from "vitest";

describe("ER initial-load performance optimizations", () => {
  it("resolves direct R2 asset URLs when base is configured and leaves local files relative", async () => {
    const { resolveDirectAssetUrl } = await vi.importActual<typeof import("#utils/fetch-utils")>("#utils/fetch-utils");
    const base = "https://assets.pkex.uk";
    const sha = "7434736330000000000000000000000000000000";

    expect(resolveDirectAssetUrl("images/er_pokemon_icons_0.png", base, sha)).toBe(
      `${base}/images/er_pokemon_icons_0.png?v=${sha}`,
    );
    expect(resolveDirectAssetUrl("./fonts/pokemon-bw.ttf", base, sha)).toBe(`${base}/fonts/pokemon-bw.ttf?v=${sha}`);
    expect(resolveDirectAssetUrl("starter-colors.json", base, sha)).toBe(`${base}/starter-colors.json?v=${sha}`);
    // Already-absolute URLs and local Pages files stay untouched
    expect(resolveDirectAssetUrl(`${base}/images/items.png?v=${sha}`, base, sha)).toBe(
      `${base}/images/items.png?v=${sha}`,
    );
    expect(resolveDirectAssetUrl("./locales/en/menu.json", base, sha)).toBe("./locales/en/menu.json");
    expect(resolveDirectAssetUrl("manifest.json", base, sha)).toBe("manifest.json");
    // Unset base (dev/prod/test) is a strict no-op
    expect(resolveDirectAssetUrl("images/items.png", "", sha)).toBe("images/items.png");
  });

  it("compacted ER_SPRITE_MANIFEST preserves all 1906 entries and exact 11 path fields", () => {
    expect(ER_SPRITE_MANIFEST.length).toBe(1906);
    const bulba = ER_SPRITE_MANIFEST[0];
    expect(bulba).toEqual({
      speciesId: 1,
      speciesConst: "SPECIES_BULBASAUR",
      slug: "bulbasaur",
      paths: {
        front: "assets/images/pokemon/elite-redux/bulbasaur/front.png",
        back: "assets/images/pokemon/elite-redux/bulbasaur/back.png",
        icon: "assets/images/pokemon/elite-redux/bulbasaur/icon.png",
        animFront: "assets/images/pokemon/elite-redux/bulbasaur/anim_front.png",
        footprint: "assets/images/pokemon/elite-redux/bulbasaur/footprint.png",
        shinyFront: "assets/images/pokemon/elite-redux/bulbasaur/shiny.png",
        shinyBack: "assets/images/pokemon/elite-redux/bulbasaur/shiny-back.png",
        shinyPlusFront: "assets/images/pokemon/elite-redux/bulbasaur/shiny-2.png",
        shinyPlusBack: "assets/images/pokemon/elite-redux/bulbasaur/shiny-back-2.png",
        shinyUltraFront: "assets/images/pokemon/elite-redux/bulbasaur/shiny-3.png",
        shinyUltraBack: "assets/images/pokemon/elite-redux/bulbasaur/shiny-back-3.png",
      },
    });
  });

  it("packed ER icon atlas falls back transparently to per-slug er_icon__ when sheets are unloaded", () => {
    expect(ER_PACKED_ICON_ATLAS_KEYS).toEqual(["er_pokemon_icons_0", "er_pokemon_icons_1"]);
    expect(arePackedErIconAtlasesLoaded(undefined)).toBe(false);
    expect(resolveErIconAtlasKey("rattata_redux")).toBe("er_icon__rattata_redux");
    expect(resolveErIconFrame("rattata_redux")).toBe("0001.png");
    expect(hasErIconTexture("rattata_redux")).toBe(false);
  });

  it("Round 2 deferred BGM map is a strict superset of mobile deferred BGM + menu/fanfares", () => {
    for (const [key, file] of ER_MOBILE_DEFERRED_BGM_FILES.entries()) {
      expect(ER_ALL_DEFERRED_BGM_FILES.get(key)).toBe(file);
    }
    expect(ER_ALL_DEFERRED_BGM_FILES.get("menu")).toBe("menu.mp3");
    expect(ER_ALL_DEFERRED_BGM_FILES.get("level_up_fanfare")).toBe("bw/level_up_fanfare.mp3");
    expect(ER_ALL_DEFERRED_BGM_FILES.get("item_fanfare")).toBe("bw/item_fanfare.mp3");
    expect(ER_ALL_DEFERRED_BGM_FILES.get("minor_fanfare")).toBe("bw/minor_fanfare.mp3");
    expect(ER_ALL_DEFERRED_BGM_FILES.get("heal")).toBe("bw/heal.mp3");
    expect(ER_ALL_DEFERRED_BGM_FILES.get("evolution_fanfare")).toBe("bw/evolution_fanfare.mp3");
  });

  it("Round 2 biome core specs & boot allowlists preserve exact animated bases/props", () => {
    expect(ER_BOOT_BIOMES.has(BiomeId.TOWN)).toBe(true);
    expect(ER_BOOT_BIOMES.has(BiomeId.PLAINS)).toBe(true);
    expect(ER_BOOT_BIOMES.has(BiomeId.DOJO)).toBe(false);
    expect(ER_BOOT_SHOP_KEEPERS.size).toBe(2);

    const endSpecs = getBiomeCoreAssetSpecs(BiomeId.END);
    expect(endSpecs.find(s => s.key === "end_a")?.atlas).toBe(true);
    expect(endSpecs.find(s => s.key === "end_b")?.atlas).toBe(true);
    expect(endSpecs.find(s => s.key === "end_b_3")?.atlas).toBe(true);

    const ppSpecs = getBiomeCoreAssetSpecs(BiomeId.POWER_PLANT);
    expect(getBiomeHasProps(BiomeId.POWER_PLANT)).toBe(true);
    expect(ppSpecs.find(s => s.key === "power_plant_b_3")?.atlas).toBe(true);
    expect(ppSpecs.find(s => s.key === "power_plant_b_1")?.atlas).toBe(false);

    expect(ER_DEFERRED_ITEM_ICON_KEYS.length).toBe(66);
    expect(getDeferredItemIconPath("er_life_orb")).toBe("images/items/er/er_life_orb.png");
  });
});
