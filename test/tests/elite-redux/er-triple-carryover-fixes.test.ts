/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Triple-battle carry-over bugs:
//  - the 3rd player mon's name vanished from messages (", used Growl!");
//  - a triple's lead stayed off-centre in the next single battle;
//  - Honey Gather from the bench (pays out, just with no banner).

import { SINGLE_FORMAT } from "#data/battle-format";
import { modifierTypes } from "#data/data-lists";
import { getErUltimateCapsuleChoices, getProdigalPreEvoAbilities } from "#data/elite-redux/er-phase2-consumables";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { Button } from "#enums/buttons";
import { FieldPosition } from "#enums/field-position";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { ErUltimateAbilityCapsulePhase } from "#phases/er-ultimate-ability-capsule-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Triple battle carry-over fixes", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .startingWave(2)
      .battleType(BattleType.WILD)
      .disableTrainerWaves()
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps the slot-3 Pokemon's name in battle messages", async () => {
    game.override.battleStyle("triple");
    await game.classicMode.startBattle(SpeciesId.CHIKORITA, SpeciesId.MAREEP, SpeciesId.SPEAROW);
    const name = game.scene.getPlayerField()[2].getNameToRender();
    const handler = game.scene.ui.getMessageHandler();
    const wrap = vi.spyOn(handler.message, "runWordWrap");

    // UI.showText is mocked in tests, so drive the message handler's own copy of the masking.
    handler.showText(
      `${name} used
Growl!`,
      0,
    );

    const firstWord = String(wrap.mock.calls[0]?.[0]);
    expect(firstWord).toBe(name);
  }, 120000);

  it("re-centres a triple's lead when the next battle is a single", async () => {
    game.override.battleStyle("triple");
    await game.classicMode.startBattle(SpeciesId.BAYLEEF, SpeciesId.MAREEP, SpeciesId.SPEAROW);
    const lead = game.scene.getPlayerField()[0];
    expect(lead.fieldPosition).toBe(FieldPosition.LEFT);
    const [tripleLeftX] = lead.getFieldPositionOffset();
    const xInTriple = lead.x;

    game.scene.currentBattle.setFormat(SINGLE_FORMAT);
    await lead.setFieldPosition(FieldPosition.CENTER);

    // Back to the centre: undo the whole triple LEFT offset, not just the single/double one.
    expect(lead.x).toBeCloseTo(xInTriple - tripleLeftX);
  }, 120000);

  it("a never-placed Pokemon gets the triple centre lift and loses it in a single", async () => {
    game.override.battleStyle("triple");
    await game.classicMode.startBattle(SpeciesId.BAYLEEF, SpeciesId.MAREEP, SpeciesId.SPEAROW, SpeciesId.SNORLAX);
    const fresh = game.scene.getPlayerParty()[3];
    const startY = fresh.y;

    await fresh.setFieldPosition(FieldPosition.CENTER);
    expect(fresh.y).toBeCloseTo(startY - 8); // player triple CENTER sits 8 px higher

    game.scene.currentBattle.setFormat(SINGLE_FORMAT);
    await fresh.setFieldPosition(FieldPosition.CENTER);
    expect(fresh.y).toBeCloseTo(startY);
  }, 120000);

  it("Honey Gather pays out from the bench after a win", async () => {
    game.override.battleStyle("single").moveset([MoveId.TACKLE]).enemyLevel(1).startingLevel(100);
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.COMBEE);
    const bench = game.scene.getPlayerParty()[1];
    expect(bench.isOnField()).toBe(false);
    bench.customPokemonData.ability = AbilityId.HONEY_GATHER;
    const moneyCalls = vi.spyOn(game.scene, "getWaveMoneyAmount");

    game.move.select(MoveId.TACKLE);
    await game.phaseInterceptor.to("BattleEndPhase");

    // Honey Gather pays 20% of the wave's money.
    expect(moneyCalls.mock.calls.some(([fraction]) => fraction === 0.2)).toBe(true);
  }, 120000);

  it("Ultimate Ability Capsule picker applies the ability the player picks", async () => {
    game.override.battleStyle("single");
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const mon = game.scene.getPlayerParty()[0];
    const choices = getErUltimateCapsuleChoices(mon);

    new ErUltimateAbilityCapsulePhase(0).start();
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.ER_BARGAIN));
    await new Promise(resolve => setTimeout(resolve, 700)); // the picker ignores input for its first 600 ms
    const picker = game.scene.ui.getHandler();
    picker.processInput(Button.ACTION); // slot list first: replace the primary ability
    await new Promise(resolve => setTimeout(resolve, 700)); // the redrawn list re-arms the same guard
    picker.processInput(Button.DOWN); // second option
    picker.processInput(Button.ACTION);

    await vi.waitFor(() => expect(mon.customPokemonData.ability).toBe(choices[1]));
    expect(mon.customPokemonData.erUltimateCapsuleUsed).toBe(true);
  }, 120000);
  // Tester report: the Prodigal capsule replaced the main ability instead of gifting one.
  it("Prodigal Ability Capsule adds the picked earlier-form ability and keeps the main ability", async () => {
    game.override.battleStyle("single");
    await game.classicMode.startBattle(SpeciesId.RAICHU);
    const mon = game.scene.getPlayerParty()[0];
    const mainBefore = mon.getAbility().id;
    const passivesBefore = mon.getPassiveAbilities().map(a => a?.id);
    const choices = getProdigalPreEvoAbilities(mon);
    expect(choices.length).toBeGreaterThan(1);
    expect(
      choices.some(id => id === mainBefore || passivesBefore.includes(id)),
      "offers only new abilities",
    ).toBe(false);

    // Using the capsule queues the picker; until it is answered a second capsule has no effect.
    const unshift = vi.spyOn(game.scene.phaseManager, "unshiftNew").mockImplementation(() => {});
    expect(modifierTypes.ER_PRODIGAL_ABILITY_CAPSULE().newModifier(mon)!.apply(mon)).toBe(true);
    expect(unshift).toHaveBeenCalledWith("ErUltimateAbilityCapsulePhase", 0, "prodigal");
    expect(getProdigalPreEvoAbilities(mon), "second capsule while the pick is open").toEqual([]);
    unshift.mockRestore();

    new ErUltimateAbilityCapsulePhase(0, "prodigal").start();
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.ER_BARGAIN));
    await new Promise(resolve => setTimeout(resolve, 700)); // the picker ignores input for its first 600 ms
    const picker = game.scene.ui.getHandler();
    picker.processInput(Button.DOWN);
    picker.processInput(Button.ACTION);

    await vi.waitFor(() => expect(mon.customPokemonData.erProdigalAbility).toBe(choices[1]));
    expect(mon.getAbility().id, "main ability untouched").toBe(mainBefore);
    const passives = mon.getPassiveAbilities();
    const slot = passives.findIndex(a => a?.id === choices[1]);
    expect(slot, "gift sits past the three innates").toBeGreaterThanOrEqual(3);
    expect(mon.canApplyAbility(true, slot), "gift is live").toBe(true);
    expect(getProdigalPreEvoAbilities(mon)).not.toContain(choices[1]);
  }, 120000);
});
