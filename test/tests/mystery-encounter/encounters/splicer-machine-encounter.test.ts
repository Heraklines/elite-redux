import type { BattleScene } from "#app/battle-scene";
import { modifierTypes } from "#data/data-lists";
import { BiomeId } from "#enums/biome-id";
import { MysteryEncounterOptionMode } from "#enums/mystery-encounter-option-mode";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { SpeciesId } from "#enums/species-id";
import * as EncounterPhaseUtils from "#mystery-encounters/encounter-phase-utils";
import type { MoneyRequirement } from "#mystery-encounters/mystery-encounter-requirements";
import * as MysteryEncounters from "#mystery-encounters/mystery-encounters";
import { SplicerMachineEncounter } from "#mystery-encounters/splicer-machine-encounter";
import { GameManager } from "#test/framework/game-manager";
import { runMysteryEncounterToEnd } from "#test/utils/encounter-test-utils";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const defaultParty = [SpeciesId.LAPRAS, SpeciesId.GENGAR, SpeciesId.ABRA];
const TYPE = MysteryEncounterType.ER_SPLICER_MACHINE;

describe("Splicer Machine - Mystery Encounter", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let scene: BattleScene;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    scene = game.scene;
    game.override.mysteryEncounterChance(100).startingWave(45).startingBiome(BiomeId.LABORATORY).disableTrainerWaves();
    vi.spyOn(MysteryEncounters, "mysteryEncountersByBiome", "get").mockReturnValue(
      new Map<BiomeId, MysteryEncounterType[]>([[BiomeId.LABORATORY, [TYPE]]]),
    );
  });

  it("is in Laboratory, Factory and Power Plant, ULTRA tier, once per run", () => {
    vi.restoreAllMocks();
    for (const biome of [BiomeId.LABORATORY, BiomeId.FACTORY, BiomeId.POWER_PLANT]) {
      expect(MysteryEncounters.mysteryEncountersByBiome.get(biome)).toContain(TYPE);
    }
    expect(SplicerMachineEncounter.encounterTier).toBe(MysteryEncounterTier.ULTRA);
    expect(SplicerMachineEncounter.maxAllowedEncounters).toBe(1);
    expect(SplicerMachineEncounter.options.length).toBe(3);
    expect(SplicerMachineEncounter.options[0].optionMode).toBe(MysteryEncounterOptionMode.DISABLED_OR_DEFAULT);
  });

  it("spawns at wave 45 with 2+ unfused mons", async () => {
    await game.runToMysteryEncounter(TYPE, defaultParty);
    expect(scene.currentBattle.mysteryEncounter?.encounterType).toBe(TYPE);
  });

  it("does not spawn before wave 40", async () => {
    game.override.startingWave(39);
    await game.runToMysteryEncounter();
    expect(scene.currentBattle?.mysteryEncounter?.encounterType).not.toBe(TYPE);
  });

  it("does not spawn with fewer than 2 unfused mons", async () => {
    await game.runToMysteryEncounter(undefined, [SpeciesId.LAPRAS]);
    expect(scene.currentBattle?.mysteryEncounter?.encounterType).not.toBe(TYPE);
  });

  it("Use the machine: charges money and rewards one Splicer Machine", async () => {
    scene.money = 1_000_000;
    const rewards = vi.spyOn(EncounterPhaseUtils, "setEncounterRewards");
    const updateMoney = vi.spyOn(EncounterPhaseUtils, "updatePlayerMoney");
    await game.runToMysteryEncounter(TYPE, defaultParty);
    const price = (scene.currentBattle.mysteryEncounter?.options[0].requirements[0] as MoneyRequirement).requiredMoney;
    await runMysteryEncounterToEnd(game, 1);
    expect(updateMoney).toHaveBeenCalledWith(-price, true, false);
    expect(scene.money).toBe(1_000_000 - price);
    const call = rewards.mock.calls.at(-1)![0]!;
    expect(call.guaranteedModifierTypeFuncs).toHaveLength(1);
    expect(call.guaranteedModifierTypeFuncs![0]).toBe(modifierTypes.SPLICER_MACHINE);
  });

  it("Ask for a part: only when the machine is unaffordable, free, gives a Scrap Splicer", async () => {
    scene.money = 0;
    const rewards = vi.spyOn(EncounterPhaseUtils, "setEncounterRewards");
    await game.runToMysteryEncounter(TYPE, defaultParty);
    const opt2 = scene.currentBattle.mysteryEncounter!.options[1];
    expect(opt2.meetsRequirements()).toBe(true);
    await runMysteryEncounterToEnd(game, 2);
    expect(scene.money).toBe(0);
    expect(rewards.mock.calls.at(-1)![0]!.guaranteedModifierTypeFuncs![0]).toBe(modifierTypes.SCRAP_SPLICERS);
  });

  it("Ask for a part is off while the machine is affordable", async () => {
    scene.money = 1_000_000;
    await game.runToMysteryEncounter(TYPE, defaultParty);
    expect(scene.currentBattle.mysteryEncounter!.options[1].meetsRequirements()).toBe(false);
  });

  it("Leave: spends nothing and gives nothing", async () => {
    scene.money = 1_000_000;
    const rewards = vi.spyOn(EncounterPhaseUtils, "setEncounterRewards");
    await game.runToMysteryEncounter(TYPE, defaultParty);
    await runMysteryEncounterToEnd(game, 3);
    expect(scene.money).toBe(1_000_000);
    expect(rewards).not.toHaveBeenCalled();
  });
});
