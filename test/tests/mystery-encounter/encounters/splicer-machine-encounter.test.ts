import type { BattleScene } from "#app/battle-scene";
import { modifierTypes } from "#data/data-lists";
import { BiomeId } from "#enums/biome-id";
import { MysteryEncounterOptionMode } from "#enums/mystery-encounter-option-mode";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { SpeciesId } from "#enums/species-id";
import * as EncounterPhaseUtils from "#mystery-encounters/encounter-phase-utils";
import type { MoneyRequirement } from "#mystery-encounters/mystery-encounter-requirements";
import { SeenEncounterData } from "#mystery-encounters/mystery-encounter-save-data";
import * as MysteryEncounters from "#mystery-encounters/mystery-encounters";
import { SplicerMachineEncounter, splicerMachinePrice, SPLICER_MACHINE_SPAWN_PERCENT } from "#mystery-encounters/splicer-machine-encounter";
import { erBiomeShopResolveTier, erBiomeTierPrice } from "#data/elite-redux/er-biome-economy";
import { FUSION_BUDGETS } from "#data/elite-redux/fusion-builder";
import { resetErRunPacing, setErRunPacing } from "#data/elite-redux/er-run-pacing";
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
    game.override.mysteryEncounterChance(100).startingWave(105).startingBiome(BiomeId.LABORATORY).disableTrainerWaves();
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
    expect(SPLICER_MACHINE_SPAWN_PERCENT).toBe(5);
    expect(SplicerMachineEncounter.options.length).toBe(3);
    expect(SplicerMachineEncounter.options[0].optionMode).toBe(MysteryEncounterOptionMode.DISABLED_OR_DEFAULT);
  });

  it("spawns at wave 105 with 2+ unfused mons", async () => {
    await game.runToMysteryEncounter(TYPE, defaultParty);
    expect(scene.currentBattle.mysteryEncounter?.encounterType).toBe(TYPE);
  });

  it("wave gate: progression wave 100 (normal pacing: run wave 100, Sprint: run wave 50)", async () => {
    await game.runToMysteryEncounter(TYPE, defaultParty);
    const at = (wave: number) => {
      scene.currentBattle.waveIndex = wave;
      return SplicerMachineEncounter.meetsRequirements();
    };
    expect([at(99), at(100), at(101)]).toEqual([false, true, true]);
    setErRunPacing("sprint");
    try {
      expect([at(49), at(50)]).toEqual([false, true]);
    } finally {
      resetErRunPacing();
    }
  });

  it("price is 4x the DNA Splicer's biome-shop price", async () => {
    await game.runToMysteryEncounter(TYPE, defaultParty);
    const dna = modifierTypes.DNA_SPLICERS().withIdFromFunc(modifierTypes.DNA_SPLICERS);
    const tier = erBiomeShopResolveTier("DNA_SPLICERS", dna.getOrInferTier(), "HELD");
    expect(splicerMachinePrice()).toBe(4 * erBiomeTierPrice(tier, BiomeId.LABORATORY, "HELD"));
    expect(splicerMachinePrice()).toBeGreaterThan(0);
  });

  it("option tooltips get their builder sizes from FUSION_BUDGETS", async () => {
    await game.runToMysteryEncounter(TYPE, defaultParty);
    const tokens = scene.currentBattle.mysteryEncounter!.dialogueTokens;
    expect(tokens.option1Budget).toBe(String(FUSION_BUDGETS.machine));
    expect(tokens.option2Budget).toBe(String(FUSION_BUDGETS.scrap));
  });

  it("does not spawn with fewer than 2 unfused mons", async () => {
    await game.runToMysteryEncounter(undefined, [SpeciesId.LAPRAS]);
    expect(scene.currentBattle?.mysteryEncounter?.encounterType).not.toBe(TYPE);
  });

  it("takes about 5% of the biome's event rolls, never once it has been seen", async () => {
    await game.runToMysteryEncounter(undefined, defaultParty); // no forced type: the real picker runs
    vi.spyOn(MysteryEncounters, "mysteryEncountersByBiome", "get").mockReturnValue(
      new Map<BiomeId, MysteryEncounterType[]>([
        [BiomeId.LABORATORY, [TYPE, MysteryEncounterType.ER_EXPERIMENT]],
      ]),
    );
    const roll = (n: number) =>
      Array.from({ length: n }, () => scene.getMysteryEncounter().encounterType).filter(t => t === TYPE).length;
    const hits = roll(600);
    expect(hits).toBeGreaterThan(12);
    expect(hits).toBeLessThan(55);
    scene.mysteryEncounterSaveData.encounteredEvents.push(new SeenEncounterData(TYPE, MysteryEncounterTier.ULTRA, 105));
    expect(roll(300)).toBe(0);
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
