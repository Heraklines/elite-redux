import { modifierTypes } from "#data/data-lists";
import {
  buildFormChangePickerOptions,
  ErMegaStoneChunkModifier,
  ErPrimalOrbModifier,
  findMegaFormChange,
  findMegaFormChanges,
  findPrimalFormChange,
  findPrimalFormChanges,
  openFormChangePicker,
} from "#data/elite-redux/er-phase2-consumables";
import { pokemonFormChanges } from "#data/pokemon-forms";
import { MoveId } from "#enums/move-id";
import { SpeciesFormKey } from "#enums/species-form-key";
import { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { UiMode } from "#enums/ui-mode";
import { ModifierType } from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("ER - Phase 2 Consumables (Mega Stone Chunk Form Picker & Primal Orb)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
    });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.battleStyle("single").enemyMoveset(MoveId.CELEBRATE);
  });

  it("ships ONE Mega Stone Chunk item (no separate ER_MEGA_STONE_CHUNK_Y)", () => {
    expect(Object.hasOwn(modifierTypes, "ER_MEGA_STONE_CHUNK")).toBe(true);
    expect(Object.hasOwn(modifierTypes, "ER_MEGA_STONE_CHUNK_Y")).toBe(false);
  });

  it("Mega Stone Chunk picker lets Charizard pick Mega X and rejects an already-Mega Charizard", async () => {
    await game.classicMode.startBattle(SpeciesId.CHARIZARD);
    const charizard = game.field.getPlayerPokemon();
    expect(charizard.getFormKey()).toBe("");

    const candidates = findMegaFormChanges(charizard);
    expect(candidates.map(c => c.formKey)).toEqual(expect.arrayContaining([SpeciesFormKey.MEGA_X, SpeciesFormKey.MEGA_Y]));

    const setModeSpy = vi.spyOn(game.scene.ui, "setModeWithoutClear").mockImplementation(() => Promise.resolve());
    let chosenKey: string | null = null;
    openFormChangePicker(
      charizard,
      candidates,
      fc => {
        chosenKey = fc.formKey;
        const chunk = new ErMegaStoneChunkModifier({} as ModifierType, charizard.id, fc.formKey);
        expect(chunk.apply(charizard)).toBe(true);
      },
      () => {},
    );

    expect(setModeSpy).toHaveBeenCalledWith(UiMode.OPTION_SELECT, expect.any(Object), null, true);
    const options = buildFormChangePickerOptions(charizard, candidates, fc => {
      chosenKey = fc.formKey;
      const chunk = new ErMegaStoneChunkModifier({} as ModifierType, charizard.id, fc.formKey);
      expect(chunk.apply(charizard)).toBe(true);
    }, () => {});
    const megaXOption = options.find(o => o.semanticId === SpeciesFormKey.MEGA_X);
    expect(megaXOption?.label).toContain("Charizard");
    expect(megaXOption?.label).toContain("X");
    megaXOption!.handler();
    expect(chosenKey).toBe(SpeciesFormKey.MEGA_X);

    game.move.use(MoveId.CELEBRATE);
    await game.phaseInterceptor.to("FormChangePhase");
    expect(charizard.getFormKey()).toBe(SpeciesFormKey.MEGA_X);

    // Once already Mega, no candidates remain and apply() returns false without consuming.
    expect(findMegaFormChanges(charizard)).toEqual([]);
    expect(findMegaFormChange(charizard)).toBeNull();
    const chunk = new ErMegaStoneChunkModifier({} as ModifierType, charizard.id);
    expect(chunk.apply(charizard)).toBe(false);
  });

  it("Mega Stone Chunk picker lets Charizard pick Mega Y", async () => {
    await game.classicMode.startBattle(SpeciesId.CHARIZARD);
    const charizard = game.field.getPlayerPokemon();
    const candidates = findMegaFormChanges(charizard);

    const options = buildFormChangePickerOptions(
      charizard,
      candidates,
      fc => {
        const chunk = new ErMegaStoneChunkModifier({} as ModifierType, charizard.id, fc.formKey);
        expect(chunk.apply(charizard)).toBe(true);
      },
      () => {},
    );
    const megaYOption = options.find(o => o.semanticId === SpeciesFormKey.MEGA_Y);
    expect(megaYOption?.label).toContain("Charizard");
    expect(megaYOption?.label).toContain("Y");
    megaYOption!.handler();

    game.move.use(MoveId.CELEBRATE);
    await game.phaseInterceptor.to("FormChangePhase");
    expect(charizard.getFormKey()).toBe(SpeciesFormKey.MEGA_Y);
  });

  it("Cancel option in Mega Stone Chunk picker keeps the item and leaves the Pokemon unchanged", async () => {
    await game.classicMode.startBattle(SpeciesId.CHARIZARD);
    const charizard = game.field.getPlayerPokemon();
    const candidates = findMegaFormChanges(charizard);

    const onSelect = vi.fn();
    const onCancel = vi.fn();
    const options = buildFormChangePickerOptions(charizard, candidates, onSelect, onCancel);
    const cancelOption = options.find(o => o.semanticId === "cancel");
    expect(cancelOption).toBeDefined();

    cancelOption!.handler();
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onSelect).not.toHaveBeenCalled();
    expect(charizard.getFormKey()).toBe("");
  });

  it("refuses a mon already in a Mega or Primal form, even when an in-Mega stance change exists (Aegislash Redux)", () => {
    // In-Mega/Primal transitions in live ER data, e.g. Aegislash Redux `mega` -> `mega-blade` (stance change).
    const inMega = Object.entries(pokemonFormChanges).flatMap(([id, changes]) =>
      changes
        .filter(fc => /^(mega|primal)/.test(fc.preFormKey) && /^(mega|primal)/.test(fc.formKey))
        .map(fc => ({ speciesId: Number(id), preFormKey: fc.preFormKey })),
    );
    expect(inMega.length, "ER data should contain an in-Mega stance change").toBeGreaterThan(0);
    for (const { speciesId, preFormKey } of inMega) {
      const mon = { species: { speciesId }, getFormKey: () => preFormKey } as unknown as PlayerPokemon;
      expect(findMegaFormChanges(mon), `species ${speciesId} in form ${preFormKey}`).toEqual([]);
      expect(findPrimalFormChanges(mon), `species ${speciesId} in form ${preFormKey}`).toEqual([]);
    }
  });

  it("lists all Mega options for a species with 3+ valid Mega forms (including ER-only mega-* keys)", async () => {
    // Find a species in live ER data with 3+ distinct mega-* form changes from base form "".
    const multiSpeciesEntry = Object.entries(pokemonFormChanges).find(([, changes]) => {
      const keys = new Set(changes.filter(fc => fc.preFormKey === "" && fc.formKey.startsWith("mega")).map(fc => fc.formKey));
      return keys.size >= 3;
    });
    expect(multiSpeciesEntry, "ER data should contain at least one species with 3+ Mega forms").toBeDefined();
    const speciesId = Number(multiSpeciesEntry![0]) as SpeciesId;

    await game.classicMode.startBattle(speciesId);
    const mon = game.field.getPlayerPokemon();
    const candidates = findMegaFormChanges(mon);
    expect(candidates.length).toBeGreaterThanOrEqual(3);

    const options = buildFormChangePickerOptions(mon, candidates, () => {}, () => {});
    // One option per Mega form + trailing Cancel.
    expect(options).toHaveLength(candidates.length + 1);
    expect(options[options.length - 1].semanticId).toBe("cancel");
    for (const fc of candidates) {
      expect(options.some(o => o.semanticId === fc.formKey && o.label.length > 0)).toBe(true);
    }
  });

  it("Primal Orb transforms Kyogre into Primal Kyogre and rejects an already-Primal Kyogre", async () => {
    await game.classicMode.startBattle(SpeciesId.KYOGRE);
    const kyogre = game.field.getPlayerPokemon();
    expect(kyogre.getFormKey()).toBe("");

    const orb = new ErPrimalOrbModifier({} as ModifierType, kyogre.id);
    expect(orb.apply(kyogre)).toBe(true);

    game.move.use(MoveId.CELEBRATE);
    await game.phaseInterceptor.to("FormChangePhase");

    expect(kyogre.getFormKey()).toBe(SpeciesFormKey.PRIMAL);
    expect(findPrimalFormChange(kyogre)).toBeNull();
    expect(orb.apply(kyogre)).toBe(false);
  });
});
