/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { gigaSpawn } from "#app/dev-tools/test-suite/gigatriage-review";
import { ER_LICKILICKING_SPECIES_ID } from "#data/elite-redux/er-fakemon-pitch-species";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("gigatriage spawn any", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.battleStyle("single").enemySpecies(SpeciesId.MAGIKARP).enemyMoveset(MoveId.SPLASH);
  });

  it("replaces the player lead and the enemy with a locked species", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);

    await gigaSpawn("Lickilicking", { shiny: true, variant: 2 });
    const lead = game.scene.getPlayerParty()[0];
    expect(lead.species.speciesId).toBe(ER_LICKILICKING_SPECIES_ID);
    expect(lead.isShiny()).toBe(true);
    expect(lead.variant).toBe(2);

    await gigaSpawn(SpeciesId.CRYOGONAL, { form: "mega", enemy: true });
    const foe = game.scene.getEnemyParty()[0];
    expect(foe.species.speciesId).toBe(SpeciesId.CRYOGONAL);
    expect(foe.species.forms[foe.formIndex].formKey).toBe("mega");
  });
});
