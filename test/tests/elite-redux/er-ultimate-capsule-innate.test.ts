/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Ultimate Ability Capsule: the player picks which slot to replace (primary ability or an innate),
// then the ability. Still one capsule per mon.

import {
  applyErUltimateAbility,
  getErUltimateCapsuleChoices,
  getErUltimateCapsuleSlots,
} from "#data/elite-redux/er-phase2-consumables";
import { defaultFusionBuild, type FusionRef } from "#data/elite-redux/fusion-builder";
import { Button } from "#enums/buttons";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { ErUltimateAbilityCapsulePhase } from "#phases/er-ultimate-ability-capsule-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type PickerConfig = { options: { label: string }[]; onPick: (i: number) => void; onCancel: () => void };

describe("Ultimate Ability Capsule: primary or innate", () => {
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

  it("replacing an innate changes only that innate, unlocks it for the run, and uses the capsule", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const mon = game.scene.getPlayerParty()[0];
    const primary = mon.getAbility().id;
    const innate = mon.getAbilitySlots().find(s => s.slot === 2);
    expect(innate, "Snorlax has a second innate").toBeDefined();
    const chosen = getErUltimateCapsuleChoices(mon)[0];

    applyErUltimateAbility(mon, chosen, 2);

    expect(mon.getAbilitySlots().find(s => s.slot === 2)?.ability.id).toBe(chosen);
    expect(mon.getAbility().id).toBe(primary);
    expect(mon.customPokemonData.erRunUnlockedAbilitySlots).toContain(2);
    expect(mon.customPokemonData.erUltimateCapsuleUsed).toBe(true);
    expect(mon.customPokemonData.erUltimateCapsuleSlot).toBe(2);
  });

  it("the list never offers an ability the mon already has in any slot", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const mon = game.scene.getPlayerParty()[0];
    const owned = mon.getAbilitySlots().map(s => s.ability.id);
    for (const id of getErUltimateCapsuleChoices(mon)) {
      expect(owned).not.toContain(id);
    }
  });

  it("the phase asks for the slot first, then the ability, and backing out returns to the slot list", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const mon = game.scene.getPlayerParty()[0];
    const pickers: PickerConfig[] = [];
    vi.spyOn(game.scene.ui, "setMode").mockImplementation(((mode: UiMode, config?: PickerConfig) => {
      if (mode === UiMode.ER_BARGAIN && config) {
        pickers.push(config);
      }
      return Promise.resolve();
    }) as never);
    const phase = new ErUltimateAbilityCapsulePhase(0);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();

    const slotList = pickers.at(-1)!;
    expect(slotList.options.map(o => o.label.split(":")[0])).toEqual(
      mon.getAbilitySlots().map(s => (s.slot === 0 ? "Ability" : `Innate ${s.slot}`)),
    );
    slotList.onPick(1); // Innate 1
    const abilityList = pickers.at(-1)!;
    expect(abilityList).not.toBe(slotList);
    abilityList.onCancel();
    expect(pickers.at(-1)!.options).toEqual(slotList.options);

    pickers.at(-1)!.onPick(1);
    const chosen = getErUltimateCapsuleChoices(mon)[0];
    pickers.at(-1)!.onPick(0);
    await vi.waitFor(() => expect(mon.getAbilitySlots().find(s => s.slot === 1)?.ability.id).toBe(chosen));
    expect(mon.customPokemonData.erUltimateCapsuleSlot).toBe(1);
  });

  it("fusing with a paid ability frees the capsule only when it was on the primary ability", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.GASTLY, SpeciesId.MACHOP, SpeciesId.ABRA);
    const [onInnate, partnerA, onPrimary, partnerB] = game.scene.getPlayerParty();
    const fuseWithAbility = (mon: typeof onInnate, partner: typeof onInnate) => {
      mon.fusionSpecies = partner.species;
      mon.fusionFormIndex = partner.formIndex;
      const build = {
        ...defaultFusionBuild(mon.getFusionPair()!, { item: "dna", grades: [3, 5, 5, 5, 5] }),
        ability: [1, 0] as FusionRef,
      };
      mon.clearFusionSpecies();
      mon.fuse(partner, build);
    };
    applyErUltimateAbility(onInnate, getErUltimateCapsuleChoices(onInnate)[0], 2);
    fuseWithAbility(onInnate, partnerA);
    expect(onInnate.customPokemonData.erUltimateCapsuleUsed).toBe(true);

    applyErUltimateAbility(onPrimary, getErUltimateCapsuleChoices(onPrimary)[0], 0);
    fuseWithAbility(onPrimary, partnerB);
    expect(onPrimary.customPokemonData.erUltimateCapsuleUsed).toBe(false);
  });

  it("never offers a slot a Bargain sin locked", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const mon = game.scene.getPlayerParty()[0];
    mon.customPokemonData.erLockedAbilitySlots = [0, 2];
    expect(getErUltimateCapsuleSlots(mon).map(s => s.slot)).toEqual(
      mon
        .getAbilitySlots()
        .map(s => s.slot)
        .filter(n => n !== 0 && n !== 2),
    );
  });

  it("on a fused mon only the primary ability and Innate 2 are offered, and Innate 2 survives an unsplice", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.GASTLY);
    const [mon, partner] = game.scene.getPlayerParty();
    mon.fusionSpecies = partner.species;
    mon.fusionFormIndex = partner.formIndex;
    expect(getErUltimateCapsuleSlots(mon).map(s => s.slot)).toEqual([0, 2]);
    const chosen = getErUltimateCapsuleChoices(mon)[0];
    applyErUltimateAbility(mon, chosen, 2);
    mon.clearFusionSpecies();
    expect(mon.getAbilitySlots().find(s => s.slot === 2)?.ability.id).toBe(chosen);
  });
});

describe("Ultimate Ability Capsule: real picker input", () => {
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

  // Player report: on the slot list, up/down moved but A and B did nothing.
  it("A on the slot list opens the ability list, B goes back, A twice replaces the ability", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const mon = game.scene.getPlayerParty()[0];
    const ui = game.scene.ui;
    const picker = () => (ui.handlers[UiMode.ER_BARGAIN] as unknown as { picker: { greeting: string } | null }).picker;
    // The picker swallows presses for 600 ms after it opens (carried-over mashing).
    const press = async (button: Button) => {
      await new Promise(r => setTimeout(r, 650));
      ui.processInput(button);
    };
    const phase = new ErUltimateAbilityCapsulePhase(0);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.ER_BARGAIN));
    await vi.waitFor(() => expect(picker()?.greeting).toContain("should be replaced"));

    await press(Button.ACTION); // slot 0: the primary ability
    await vi.waitFor(() => expect(picker()?.greeting).toContain("new ability"));
    await press(Button.CANCEL);
    await vi.waitFor(() => expect(picker()?.greeting).toContain("should be replaced"));

    const chosen = getErUltimateCapsuleChoices(mon)[0];
    await press(Button.ACTION);
    await vi.waitFor(() => expect(picker()?.greeting).toContain("new ability"));
    await press(Button.ACTION);
    await vi.waitFor(() => expect(mon.getAbility().id).toBe(chosen));
  });
});
