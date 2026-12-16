/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */
// Player report: in the Biome Market, Check Team -> Summary -> back out left every key dead.
// Walks the real UI chain (no mocked mode changes).
import { Button } from "#enums/buttons";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { getPlayerShopModifierTypeOptionsForWave } from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import { PartyOption } from "#ui/party-ui-handler";
import Phaser from "phaser";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";

describe.skipIf(!RUN)("Biome Market: Check Team round trip keeps input alive", () => {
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

  async function openShop() {
    const ui = game.scene.ui;
    const onSelect = vi.fn();
    const options = getPlayerShopModifierTypeOptionsForWave(10, 1000, true);
    await ui.setMode(
      UiMode.BIOME_SHOP,
      options,
      game.scene.arena.biomeId,
      onSelect,
      options.map(() => 1),
    );
    const shop = ui.handlers[UiMode.BIOME_SHOP] as unknown as { active: boolean };
    await vi.waitFor(() => expect(shop.active).toBe(true));
    return { ui, shop, onSelect };
  }

  it("Check Team, then straight back", async () => {
    await game.classicMode.startBattle(SpeciesId.GARCHOMP);
    const { ui, shop, onSelect } = await openShop();

    ui.processInput(Button.STATS);
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.PARTY));
    ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.BIOME_SHOP), { timeout: 5000 });
    await vi.waitFor(() => expect(shop.active).toBe(true));

    ui.processInput(Button.CANCEL);
    expect(onSelect).toHaveBeenCalledWith(-1);
  });

  it("Check Team -> Summary -> back -> back", async () => {
    await game.classicMode.startBattle(SpeciesId.GARCHOMP);
    const { ui, shop, onSelect } = await openShop();
    const party = ui.handlers[UiMode.PARTY] as unknown as { options: number[]; optionsCursor: number };

    ui.processInput(Button.STATS);
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.PARTY));
    ui.processInput(Button.ACTION); // open the mon's option menu
    await vi.waitFor(() => expect(party.options.length).toBeGreaterThan(0));
    const summaryAt = party.options.indexOf(PartyOption.SUMMARY);
    for (let i = 0; i < summaryAt; i++) {
      ui.processInput(Button.DOWN);
    }
    ui.processInput(Button.ACTION);
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.SUMMARY), { timeout: 5000 });
    ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.PARTY), { timeout: 5000 });
    ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.BIOME_SHOP), { timeout: 5000 });
    await vi.waitFor(() => expect(shop.active).toBe(true));

    ui.processInput(Button.CANCEL);
    expect(onSelect).toHaveBeenCalledWith(-1);
  });
});
