import { BiomeId } from "#enums/biome-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import { ER_BIOME_SHOP_KEEPERS, KEEPER_BY_BIOME } from "#ui/biome-shop-ui-handler";
import Phaser from "phaser";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";

describe("biome shop keepers", () => {
  it("preloads exactly the keepers the biomes use, plus the default", () => {
    expect(new Set(ER_BIOME_SHOP_KEEPERS)).toEqual(new Set(["clerk_m", ...Object.values(KEEPER_BY_BIOME)]));
    expect(ER_BIOME_SHOP_KEEPERS.length).toBe(new Set(ER_BIOME_SHOP_KEEPERS).size);
  });
});

describe.runIf(RUN)("biome shop keeper sprite", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
  });
  afterAll(() => phaserGame.destroy(true));

  it("hides the keeper when a Pokemon keeper's icon atlas is missing", async () => {
    await game.classicMode.startBattle(SpeciesId.GARCHOMP);
    const shop = game.scene.ui.handlers[UiMode.BIOME_SHOP] as any;
    shop.keeper.setVisible(true);
    vi.spyOn(game.scene.textures, "exists").mockReturnValue(false);

    shop.setKeeper(BiomeId.SPACE);

    expect(shop.keeper.visible).toBe(false);
  });
});
