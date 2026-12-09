import { speciesStarterCosts } from "#data/balance/starters";
import { allSpecies } from "#data/data-lists";
import { initEliteReduxCustomMons } from "#data/elite-redux/init-elite-redux-custom-mons";
import { initEliteReduxStarterCosts } from "#data/elite-redux/init-elite-redux-starter-costs";
import { ErSpeciesId } from "#enums/er-species-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import type { StarterSelectUiHandler } from "#ui/handlers/starter-select-ui-handler";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Phaser from "phaser";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";

describe("StarterSelectUiHandler pre-PR grid visibility (source guards)", () => {
  it("does not consolidate regional/Grotom/Redux starters or render form pip overlays", () => {
    const handlerSource = readFileSync(resolve(process.cwd(), "src/ui/handlers/starter-select-ui-handler.ts"), "utf8");
    expect(handlerSource).not.toContain("uncaughtHiddenReduxIds");
    expect(handlerSource).not.toContain("hasBaseWithReduxForm");
    expect(handlerSource).not.toContain("getStarterSiblingIds");
    expect(handlerSource).not.toContain("GROTOM_FAMILY_IDS");
    expect(handlerSource).not.toContain("formPipLabel");
    expect(handlerSource).not.toContain("formatStarterFormLabel");
    expect(handlerSource).not.toMatch(/species\.speciesId\s*>=\s*2000\s*&&\s*species\.speciesId\s*<\s*10000/);

    const containerSource = readFileSync(resolve(process.cwd(), "src/ui/containers/starter-container.ts"), "utf8");
    expect(containerSource).not.toContain("formPipLabel");
  });
});

describe.skipIf(!RUN)("StarterSelectUiHandler pre-PR grid visibility (runtime)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    initEliteReduxCustomMons();
    initEliteReduxStarterCosts();
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  afterAll(() => {
    phaserGame.destroy(true);
  });

  it("includes separate-ID regional, Grotom, and 10xxx Redux starters while hiding battle-only form dumps", async () => {
    await game.runToTitle();
    const handler = game.scene.ui.handlers[UiMode.STARTER_SELECT] as StarterSelectUiHandler;
    const starterSpeciesList = (handler as unknown as { allSpecies: { speciesId: number; generation: number }[] })
      .allSpecies;
    const starterIds = new Set(starterSpeciesList.map(s => s.speciesId));

    const expectedRegionals: [SpeciesId, number][] = [
      [SpeciesId.ALOLA_RATTATA, 7],
      [SpeciesId.ALOLA_SANDSHREW, 7],
      [SpeciesId.ALOLA_VULPIX, 7],
      [SpeciesId.ALOLA_DIGLETT, 7],
      [SpeciesId.ALOLA_MEOWTH, 7],
      [SpeciesId.ALOLA_GEODUDE, 7],
      [SpeciesId.ALOLA_GRIMER, 7],
      [SpeciesId.GALAR_MEOWTH, 8],
      [SpeciesId.GALAR_PONYTA, 8],
      [SpeciesId.GALAR_ZIGZAGOON, 8],
      [SpeciesId.GALAR_DARUMAKA, 8],
      [SpeciesId.HISUI_GROWLITHE, 8],
      [SpeciesId.HISUI_ZORUA, 8],
      [SpeciesId.PALDEA_TAUROS, 9],
      [SpeciesId.PALDEA_WOOPER, 9],
    ];

    for (const [speciesId, expectedGen] of expectedRegionals) {
      expect(Object.hasOwn(speciesStarterCosts, speciesId)).toBe(true);
      expect(starterIds.has(speciesId)).toBe(true);
      const sp = starterSpeciesList.find(s => s.speciesId === speciesId);
      expect(sp?.generation).toBe(expectedGen);
    }

    for (const grotomId of [10069, 10632, 10633, 10634, 10635, 10636]) {
      expect(Object.hasOwn(speciesStarterCosts, grotomId)).toBe(true);
      expect(starterIds.has(grotomId)).toBe(true);
    }

    const reduxStarters = allSpecies.filter(
      s => s.speciesId >= 10000 && /\sRedux$/i.test(s.name) && Object.hasOwn(speciesStarterCosts, s.speciesId),
    );
    expect(reduxStarters.length).toBeGreaterThanOrEqual(60);
    for (const sp of reduxStarters) {
      expect(starterIds.has(sp.speciesId)).toBe(true);
    }

    expect(starterIds.has(ErSpeciesId.POLARTIC_BLUEMOON)).toBe(false);
    expect(starterIds.has(ErSpeciesId.LUMBERING_SLOTH_ENGULFED)).toBe(false);
  });
});
