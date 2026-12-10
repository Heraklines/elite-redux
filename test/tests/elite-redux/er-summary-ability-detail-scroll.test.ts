/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The Summary > Abilities detail overlay showed only the top of a long composite description
// (Dreamscape = Comatose + Dreamcatcher) and Up/Down did nothing. Up/Down now scrolls it.

import { allAbilities } from "#data/data-lists";
import { Button } from "#enums/buttons";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import type { SummaryUiHandler } from "#ui/summary-ui-handler";
import Phaser from "phaser";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SUMMARY_PAGE_ABILITIES = 1;

type SummaryInternals = {
  pokemon: unknown;
  cursor: number;
  abilitiesSelectMode: boolean;
  abilitiesRowCount: number;
  abilityDetailText: Phaser.GameObjects.Text | null;
  abilityDetailScroll: number;
  abilityDetailVisibleH: number;
  summaryPageContainer: Phaser.GameObjects.Container;
  populatePageContainer(pageContainer: Phaser.GameObjects.Container, page?: number): void;
  openAbilityDetail(): void;
};

const RUN = process.env.ER_SCENARIO === "1";

describe.skipIf(!RUN)("Summary ability detail overlay scrolls", () => {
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

  it("Up/Down moves a long description and clamps at both ends", async () => {
    await game.classicMode.startBattle(SpeciesId.GARCHOMP);
    const dreamscape = allAbilities.find(a => a?.name === "Dreamscape")!;
    expect(dreamscape, "Dreamscape registered").toBeDefined();
    vi.spyOn(game.scene.getPlayerPokemon()!, "getAbility").mockReturnValue(dreamscape);
    const summaryHandler = game.scene.ui.handlers[UiMode.SUMMARY] as SummaryUiHandler;
    const summary = summaryHandler as unknown as SummaryInternals;
    summary.pokemon = game.scene.getPlayerPokemon();
    summary.cursor = SUMMARY_PAGE_ABILITIES;
    summary.populatePageContainer(summary.summaryPageContainer, SUMMARY_PAGE_ABILITIES);
    summary.abilitiesSelectMode = true;
    summary.openAbilityDetail();

    const text = summary.abilityDetailText!;
    expect(text, "detail text exists").not.toBeNull();
    // The headless text mock has no layout; give the description a height that overflows the panel.
    (text as { displayHeight: number }).displayHeight = summary.abilityDetailVisibleH + 40;

    const setY = vi.spyOn(text, "setY");
    expect(summaryHandler.processInput(Button.UP)).toBe(false);
    expect(summaryHandler.processInput(Button.DOWN)).toBe(true);
    expect(setY).toHaveBeenLastCalledWith(28 - 12);
    for (let i = 0; i < 100; i++) {
      summaryHandler.processInput(Button.DOWN);
    }
    expect(summary.abilityDetailScroll).toBe(40);
    summaryHandler.processInput(Button.UP);
    expect(summary.abilityDetailScroll).toBe(28);
  });
});
