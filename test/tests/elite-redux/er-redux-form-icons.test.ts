/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Every Redux form of a vanilla species (Whismur Redux was reported with the wrong party/select
// icon) must resolve its menu icon to its own er_icon__<slug> atlas, frame 0001.png, through the
// species-level accessors that party, box, starter select and the Pokedex all use.

import { ER_SPRITE_MANIFEST } from "#data/elite-redux/er-sprite-manifest";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Redux form menu icons", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    void game;
  });

  it("Whismur Redux resolves to its own icon atlas", () => {
    const species = getPokemonSpecies(SpeciesId.WHISMUR);
    const formIndex = species.forms.findIndex(f => f.formKey === "redux");
    expect(formIndex).toBeGreaterThan(0);
    expect(species.getIconAtlasKey(formIndex, false, 0)).toBe("er_icon__whismur_redux");
    expect(species.getIconId(false, formIndex, false, 0)).toBe("0001.png");
    expect(species.getIconAtlasKey(formIndex, true, 0)).toBe("er_icon__whismur_redux");
  });

  it("every Redux form on a vanilla species points at a slug with an icon in the sprite manifest", () => {
    const slugsWithIcon = new Set(
      ER_SPRITE_MANIFEST
        .filter(e => e.paths.icon)
        .map(e => e.slug),
    );
    let checked = 0;
    for (let id = 1; id < 2000; id++) {
      let species: ReturnType<typeof getPokemonSpecies>;
      try {
        species = getPokemonSpecies(id);
      } catch {
        continue;
      }
      species?.forms?.forEach((form, formIndex) => {
        if (form.formKey !== "redux") {
          return;
        }
        const atlas = species.getIconAtlasKey(formIndex, false, 0);
        expect(atlas, `${species.name} redux icon atlas`).toMatch(/^er_icon__/);
        expect(species.getIconId(false, formIndex, false, 0), `${species.name} redux icon frame`).toBe("0001.png");
        expect(slugsWithIcon.has(atlas.slice("er_icon__".length)), `${atlas} in manifest`).toBe(true);
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(10);
  });
});
