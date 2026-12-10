import { allBiomes, biomeDepths } from "#data/data-lists";
import { computeBiomeDepths } from "#data/elite-redux/world-studio/er-world-core";
import {
  getVanillaBiomeLinksSnapshot,
  isDailyBiomeDepthDeferred,
} from "#data/elite-redux/world-studio/init-biome-overrides";
import type { BiomeId } from "#enums/biome-id";

/**
 * Populate `biomeDepths` via the shared pure `computeBiomeDepths()` walk in
 * `er-world-core` so Editor Depth Rings, publish validation, and game boot
 * compute the exact same `[depth, linkWeight]` map (with END synthetic max+1).
 */
export function initBiomeDepths(): void {
  for (const key of Object.keys(biomeDepths)) {
    delete biomeDepths[Number(key)];
  }

  const useVanillaSnapshot = isDailyBiomeDepthDeferred();
  const vanillaLinks = getVanillaBiomeLinksSnapshot();
  const linksByBiome = new Map<number, readonly (number | readonly [number, number])[]>();

  for (const [biomeId, biome] of allBiomes.entries()) {
    const links =
      useVanillaSnapshot && vanillaLinks.has(biomeId as BiomeId)
        ? vanillaLinks.get(biomeId as BiomeId)!
        : biome.biomeLinks;
    linksByBiome.set(biomeId, links as readonly (number | readonly [number, number])[]);
  }

  const { depths } = computeBiomeDepths(linksByBiome, { allBiomeIds: [...linksByBiome.keys()] });
  for (const [idStr, tuple] of Object.entries(depths)) {
    biomeDepths[Number(idStr)] = tuple;
  }
}
