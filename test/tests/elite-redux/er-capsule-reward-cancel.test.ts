import type { BattleScene } from "#app/battle-scene";
import { modifierTypes } from "#data/data-lists";
import { getErUltimateCapsuleChoices } from "#data/elite-redux/er-phase2-consumables";
import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { SelectModifierPhase } from "#phases/select-modifier-phase";
import { GameManager } from "#test/framework/game-manager";
import { ModifierSelectUiHandler } from "#ui/modifier-select-ui-handler";
import { PartyUiHandler } from "#ui/party-ui-handler";
import { getModifierType } from "#utils/modifier-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Player report: Cancel / B on the Ultimate or Prodigal Ability Capsule list re-opened the list forever,
// because the capsule was already used up when the list opened. The reward screen now opens the list first.
describe("Ability Capsule picked on the reward screen", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let scene: BattleScene;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    scene = game.scene;
    game.override.moveset(MoveId.SPLASH).startingLevel(100).enemySpecies(SpeciesId.MAGIKARP).battleStyle("single");
  });

  /** Press a key on the open list, past its 600 ms guard against carried-over button mashing. */
  function pressOnList(button: Button): void {
    const list = scene.ui.getHandler() as unknown as { openedAt: number; processInput(b: Button): boolean };
    list.openedAt = -1e9;
    list.processInput(button);
  }

  /** Open a reward screen offering only the Ultimate Ability Capsule, take it, and give it to the lead. */
  async function giveCapsuleToLead(): Promise<ModifierSelectUiHandler> {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    scene.phaseManager.unshiftPhase(
      new SelectModifierPhase(0, undefined, {
        guaranteedModifierTypeFuncs: [modifierTypes.ER_ULTIMATE_ABILITY_CAPSULE],
        fillRemaining: false,
      }),
    );
    game.move.select(MoveId.SPLASH);
    await game.phaseInterceptor.to("SelectModifierPhase");
    const shop = scene.ui.handlers.find(h => h instanceof ModifierSelectUiHandler) as ModifierSelectUiHandler;
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.MODIFIER_SELECT));
    await vi.waitFor(() => expect(shop.getCoopMirrorCursorState()).not.toBeNull(), { timeout: 5_000 });
    shop.setRowCursor(1);
    shop.setCursor(0);
    expect(shop.processInput(Button.ACTION)).toBe(true);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    const party = scene.ui.getHandler() as PartyUiHandler;
    expect(party).toBeInstanceOf(PartyUiHandler);
    party.processInput(Button.ACTION); // the lead: opens its options
    party.processInput(Button.ACTION); // "Apply"
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.ER_BARGAIN));
    return shop;
  }

  it("Cancel on the first list returns to the rewards with the capsule unused and still on offer", async () => {
    const shop = await giveCapsuleToLead();
    const mon = scene.getPlayerParty()[0];
    const abilityBefore = mon.getAbility().id;
    const unshift = vi.spyOn(scene.phaseManager, "unshiftNew");

    pressOnList(Button.CANCEL);

    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.MODIFIER_SELECT));
    expect(mon.customPokemonData.erUltimateCapsuleUsed).toBe(false);
    expect(mon.getAbility().id).toBe(abilityBefore);
    expect(unshift).not.toHaveBeenCalledWith("ErUltimateAbilityCapsulePhase", expect.anything());
    expect(shop.options.map(o => o.modifierTypeOption.type.id)).toContain("ER_ULTIMATE_ABILITY_CAPSULE");
  });

  it("picking a slot and an ability uses the capsule right away", async () => {
    await giveCapsuleToLead();
    const mon = scene.getPlayerParty()[0];
    const chosen = getErUltimateCapsuleChoices(mon)[0];

    pressOnList(Button.ACTION); // slot list: the primary ability
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.ER_BARGAIN));
    pressOnList(Button.ACTION); // ability list: the first choice

    await vi.waitFor(() => expect(mon.getAbility().id).toBe(chosen));
    expect(mon.customPokemonData.erUltimateCapsuleUsed).toBe(true);
    expect(mon.customPokemonData.erUltimateCapsuleSlot).toBe(0);
  });

  // No shop sells the capsules today; this guards the paid path in case one ever does.
  it("a paid capsule takes the money and leaves the shop drawn and usable", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    scene.phaseManager.unshiftPhase(
      new SelectModifierPhase(0, undefined, {
        guaranteedModifierTypeFuncs: [modifierTypes.POTION],
        fillRemaining: false,
      }),
    );
    game.move.select(MoveId.SPLASH);
    await game.phaseInterceptor.to("SelectModifierPhase");
    const shop = scene.ui.handlers.find(h => h instanceof ModifierSelectUiHandler) as ModifierSelectUiHandler;
    await vi.waitFor(() => expect(shop.getCoopMirrorCursorState()).not.toBeNull(), { timeout: 5_000 });
    const phase = scene.phaseManager.getCurrentPhase() as unknown as {
      applyChosenModifier(type: unknown, cost: number, cb: () => boolean, key: string): boolean;
    };
    scene.money = 10_000;
    phase.applyChosenModifier(getModifierType(modifierTypes.ER_ULTIMATE_ABILITY_CAPSULE), 100, () => false, "shop:2:0");
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    const party = scene.ui.getHandler() as PartyUiHandler;
    party.processInput(Button.ACTION);
    party.processInput(Button.ACTION);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.ER_BARGAIN));
    pressOnList(Button.ACTION);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.ER_BARGAIN));
    pressOnList(Button.ACTION);

    await vi.waitFor(() => expect(scene.getPlayerParty()[0].customPokemonData.erUltimateCapsuleUsed).toBe(true));
    expect(scene.money).toBe(9_900);
    await vi.waitFor(() => {
      expect(scene.ui.getMode()).toBe(UiMode.MODIFIER_SELECT);
      expect(shop.active).toBe(true);
      expect(shop.options.length).toBeGreaterThan(0);
    });
  });
});
