import { allSpecies } from "#data/data-lists";
import { getErAbilityDescription } from "#data/elite-redux/er-ability-descriptions";
import { matchesAbilityText } from "#data/elite-redux/er-ability-search";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, describe, expect, it } from "vitest";

describe("ability text search", () => {
  beforeAll(() => {
    new GameManager(new Phaser.Game({ type: Phaser.HEADLESS }));
  });

  it("finds text spelled Pokémon when the player types it without the accent", () => {
    const species = allSpecies.find(s => getErAbilityDescription(s.ability1)?.includes("Pokémon"))!;
    expect(matchesAbilityText(species, "pokemon")).toBe(true);
  });
});
