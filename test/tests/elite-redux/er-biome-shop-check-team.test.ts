/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Biome Market advertises "C Team": the Stats key (C) must reach the shop and open Check Team,
// not toggle the field stat overlay. Gated behind ER_SCENARIO=1.

import type { InputsController } from "#app/inputs-controller";
import { UiInputs } from "#app/ui-inputs";
import { allMoves } from "#data/data-lists";
import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { getPlayerShopModifierTypeOptionsForWave, TmModifierType } from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import { PartyUiMode } from "#ui/party-ui-handler";
import Phaser from "phaser";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";

describe.skipIf(!RUN)("Biome Market: C opens Check Team", () => {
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

  it("the Stats key is forwarded to the shop, which opens the party in check mode", async () => {
    await game.classicMode.startBattle(SpeciesId.GARCHOMP);
    const shop = game.scene.ui.handlers[UiMode.BIOME_SHOP];
    const options = getPlayerShopModifierTypeOptionsForWave(10, 1000, true);
    shop.show([options, game.scene.arena.biomeId, vi.fn(), options.map(() => 1)]);
    vi.spyOn(game.scene.ui, "getHandler").mockReturnValue(shop);
    const openParty = vi.spyOn(game.scene.ui, "setModeWithoutClear").mockResolvedValue(undefined as never);
    const statOverlay = vi.spyOn(UiInputs.prototype, "buttonStats");

    new UiInputs({ events: new Phaser.Events.EventEmitter() } as unknown as InputsController).buttonGoToFilter(
      Button.STATS,
    );

    expect(openParty).toHaveBeenCalledWith(UiMode.PARTY, PartyUiMode.CHECK, -1, expect.any(Function));
    expect(statOverlay).not.toHaveBeenCalled();
  });

  it("closing Check Team brings the shop back with its stock and cursor kept", async () => {
    await game.classicMode.startBattle(SpeciesId.GARCHOMP);
    const shop = game.scene.ui.handlers[UiMode.BIOME_SHOP] as any;
    const options = getPlayerShopModifierTypeOptionsForWave(10, 1000, true);
    shop.show([options, game.scene.arena.biomeId, vi.fn(), options.map(() => 1)]);
    shop.processInput(Button.RIGHT);
    expect(shop.cursor).toBe(1);
    const openParty = vi.spyOn(game.scene.ui, "setModeWithoutClear").mockResolvedValue(undefined as never);
    vi.spyOn(game.scene.ui, "revertMode").mockResolvedValue(true);

    shop.processInput(Button.STATS);
    expect(shop.active).toBe(false);
    openParty.mock.calls[0][3]();

    await vi.waitFor(() => expect(shop.active).toBe(true));
    expect(shop.options).toBe(options);
    expect(shop.cursor).toBe(1);
  });

  it("a TM shows its move effect, not the dead 'Hold C' hint", async () => {
    await game.classicMode.startBattle(SpeciesId.GARCHOMP);
    const shop = game.scene.ui.handlers[UiMode.BIOME_SHOP] as any;
    const tm = new TmModifierType(MoveId.TACKLE);
    shop.show([[{ type: tm, cost: 100 }], game.scene.arena.biomeId, vi.fn(), [1]]);
    const text = shop.descText.text as string;
    expect(text).not.toContain("Hold C");
    expect(text).toContain(allMoves[MoveId.TACKLE].effect);
  });
});
