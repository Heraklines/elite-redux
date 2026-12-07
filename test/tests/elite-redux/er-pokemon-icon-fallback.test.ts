/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { SpeciesId } from "#enums/species-id";
import { resolvePokemonIcon } from "#ui/pokemon-icon-fallback";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { describe, expect, test } from "vitest";

function makeTextureManager(atlases: Record<string, string[]>): Phaser.Textures.TextureManager {
  return {
    exists: (key: string) => Object.hasOwn(atlases, key),
    get: (key: string) => ({
      has: (frame: string) => (atlases[key] ?? []).includes(frame),
    }),
  } as unknown as Phaser.Textures.TextureManager;
}

describe("Pokemon icon fallback (Discord 5.1 / 5.4)", () => {
  test("falls back to Pidgey shiny/normal frame instead of missing 16_3 in pokemon_icons_1v", () => {
    const pidgey = getPokemonSpecies(SpeciesId.PIDGEY);
    const textures = makeTextureManager({
      pokemon_icons_1v: ["1_2", "16_2"],
      pokemon_icons_1: ["16", "16s"],
      pokemon_icons_0: ["unknown"],
    });

    const resolved = resolvePokemonIcon(textures, pidgey, false, 0, true, 2);
    expect(resolved.atlasKey).toBe("pokemon_icons_1");
    expect(resolved.frameId).toBe("16s");
  });

  test("falls back to base species icon when variant and shiny frames are absent", () => {
    const oshawott = getPokemonSpecies(SpeciesId.OSHAWOTT);
    const textures = makeTextureManager({
      pokemon_icons_5v: ["495_2"],
      pokemon_icons_5: ["501"],
      pokemon_icons_0: ["unknown"],
    });

    const resolved = resolvePokemonIcon(textures, oshawott, false, 0, true, 2);
    expect(resolved.atlasKey).toBe("pokemon_icons_5");
    expect(resolved.frameId).toBe("501");
  });
});
