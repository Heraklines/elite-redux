/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Pokedex grid: the value label on evolved tiles and the form tray cursor clamp.

import { speciesStarterCosts } from "#balance/starters";
import { SpeciesId } from "#enums/species-id";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import type { PokedexMonContainer } from "#ui/pokedex-mon-container";
import { PokedexUiHandler } from "#ui/pokedex-ui-handler";
import { getTextColor } from "#ui/text";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Pokedex grid leftovers", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
  });
  afterAll(() => {
    phaserGame.destroy(true);
  });

  async function openPokedex(): Promise<PokedexUiHandler> {
    await game.runToTitle();
    await game.scene.ui.setOverlayMode(UiMode.POKEDEX);
    const handler = game.scene.ui.getHandler();
    expect(handler).toBeInstanceOf(PokedexUiHandler);
    return handler as PokedexUiHandler;
  }

  it("shows the reduced-cost colour on an evolved tile, not NaN", async () => {
    const handler = await openPokedex();
    // Ivysaur has no cost of its own; its cost and reduction live on Bulbasaur.
    expect(Object.hasOwn(speciesStarterCosts, SpeciesId.IVYSAUR)).toBe(false);
    game.scene.gameData.starterData[SpeciesId.BULBASAUR].valueReduction = 1;

    const label = { setText: vi.fn(), setColor: vi.fn(), setShadowColor: vi.fn() };
    const tile = { species: getPokemonSpecies(SpeciesId.IVYSAUR), label, cost: 0 };
    handler.updateStarterValueLabel(tile as unknown as PokedexMonContainer);

    expect(tile.cost).toBe(speciesStarterCosts[SpeciesId.BULBASAUR] - 1);
    expect(label.setText).toHaveBeenCalledWith(String(tile.cost));
    expect(label.setColor).toHaveBeenCalledWith(getTextColor(TextStyle.SUMMARY_BLUE));
  });

  it("clamps the form tray cursor into the tray", async () => {
    const handler = await openPokedex();
    const h = handler as unknown as {
      showingTray: boolean;
      trayContainers: object[];
      trayForms: { formIndex: number }[];
      trayCursor: number;
      trayCursorObj: { setPosition: (x: number, y: number) => void };
      lastSpecies: unknown;
      setSpeciesDetails: (...args: unknown[]) => void;
    };
    h.showingTray = true;
    h.trayContainers = [{}, {}, {}];
    h.trayForms = [{ formIndex: 0 }, { formIndex: 1 }, { formIndex: 2 }];
    h.trayCursorObj = { setPosition: vi.fn() };
    h.setSpeciesDetails = vi.fn();

    handler.setTrayCursor(7);
    expect(h.trayCursor).toBe(2);
    handler.setTrayCursor(-3);
    expect(h.trayCursor).toBe(0);
  });

  it("reads the tray form props from the tray species, not the last highlighted one", async () => {
    const handler = await openPokedex();
    const deoxys = getPokemonSpecies(SpeciesId.DEOXYS);
    (handler as unknown as { lastSpecies: unknown }).lastSpecies = getPokemonSpecies(SpeciesId.BULBASAUR);
    const spy = vi.spyOn(game.scene.gameData, "getSpeciesDexAttrProps");

    handler.openFormTray(deoxys);

    expect(spy.mock.calls.some(([sp]) => sp === deoxys)).toBe(true);
    expect(spy.mock.calls.every(([sp]) => sp !== getPokemonSpecies(SpeciesId.BULBASAUR))).toBe(true);
  });
});
