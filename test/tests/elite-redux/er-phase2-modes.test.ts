import { describe, expect, it, beforeEach } from "vitest";
import { AbilityId } from "#enums/ability-id";
import { FormChangeItem } from "#enums/form-change-item";
import { GameModes } from "#enums/game-modes";
import { MoveFlags } from "#enums/move-flags";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import {
  COLORFUL_MONS_MAX_TYPES,
  COLORFUL_MONS_PLATES,
  DEFAULT_FUN_MODE_CONFIG,
  applyFunTierShift,
  getColorfulMonsFloorPlate,
  getColorfulPlateType,
  getFunAbilityAvalancheCount,
  getFunTierShiftBonus,
  getFunUltraLuckBonusPerPokemon,
  isColorfulMonsUncapped,
  resetFunModeConfig,
  setFunModeConfig,
  shouldGrantFunCaptureProgress,
} from "#data/elite-redux/er-fun-mode";
import {
  isErSprintRun,
  resetErRunPacing,
  setErRunPacing,
  supportsErSprintPacing,
} from "#data/elite-redux/er-run-pacing";
import {
  drawMagicCardChoices,
  getMagicCardLevel,
  getMagicRunIncomingDamageMultiplier,
  getMagicRunMoneyMultiplier,
  getMagicRunOutgoingDamageMultiplier,
  isMagicRunDraftWave,
  pickMagicCard,
  resetMagicRunState,
} from "#data/elite-redux/er-magic-run";
import { evaluateFusionBudget } from "#data/elite-redux/er-fusion-budget";
import { getSharpenedNoisePowerMultiplier } from "#data/elite-redux/abilities/er-phase2-abilities";

describe("Phase 2 modes & mechanics", () => {
  beforeEach(() => {
    resetFunModeConfig();
    resetErRunPacing();
    resetMagicRunState();
  });

  it("enables Sprint pacing inside Fun Mode when sprintMode is toggled on", () => {
    expect(supportsErSprintPacing(GameModes.FUN)).toBe(true);
    setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, sprintMode: true });
    expect(isErSprintRun()).toBe(true);
    setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, sprintMode: false });
    expect(isErSprintRun()).toBe(false);
  });

  it("scales Ability Avalanche to wave 30 (+1 every 10 waves) in Sprint Mode", () => {
    expect(getFunAbilityAvalancheCount(59, false)).toBe(0);
    expect(getFunAbilityAvalancheCount(60, false)).toBe(1);
    expect(getFunAbilityAvalancheCount(80, false)).toBe(2);
    expect(getFunAbilityAvalancheCount(29, true)).toBe(0);
    expect(getFunAbilityAvalancheCount(30, true)).toBe(1);
    expect(getFunAbilityAvalancheCount(40, true)).toBe(2);
  });

  it("Tier Shift boosts stats by PRR usage tier (OU/UU/RU/PU/NU) and preserves Shedinja 1 HP", () => {
    expect(getFunTierShiftBonus(0)).toBe(0); // OU
    expect(getFunTierShiftBonus(1)).toBe(15); // UU
    expect(getFunTierShiftBonus(2)).toBe(20); // RU
    expect(getFunTierShiftBonus(3)).toBe(25); // PU
    expect(getFunTierShiftBonus(4)).toBe(30); // NU
    expect(applyFunTierShift([50, 50, 50, 50, 50, 50], 4)).toEqual([80, 80, 80, 80, 80, 80]);
    expect(applyFunTierShift([1, 90, 45, 30, 30, 40], 3)).toEqual([1, 115, 70, 55, 55, 65]);
    expect(applyFunTierShift([100, 100, 100, 100, 100, 100], 0)).toEqual([100, 100, 100, 100, 100, 100]);
  });

  it("Ultra Luck scales +1 per mon every 10 waves after 60 (and every 5 waves after 30 in Sprint)", () => {
    expect(getFunUltraLuckBonusPerPokemon(60, false)).toBe(0);
    expect(getFunUltraLuckBonusPerPokemon(70, false)).toBe(1);
    expect(getFunUltraLuckBonusPerPokemon(100, false)).toBe(4);
    expect(getFunUltraLuckBonusPerPokemon(30, true)).toBe(0);
    expect(getFunUltraLuckBonusPerPokemon(35, true)).toBe(1);
    expect(getFunUltraLuckBonusPerPokemon(50, true)).toBe(4);
  });

  it("Magic Run drafts 3 cards every 5 waves and fuses duplicate picks stronger", () => {
    expect(isMagicRunDraftWave(4)).toBe(false);
    expect(isMagicRunDraftWave(5)).toBe(true);
    expect(isMagicRunDraftWave(10)).toBe(true);

    const choices = drawMagicCardChoices(5, 42);
    expect(choices).toHaveLength(3);
    expect(new Set(choices.map(c => c.id)).size).toBe(3);

    const first = pickMagicCard("glass_cannon");
    expect(first).toEqual({ level: 1, fused: false });
    const fused = pickMagicCard("glass_cannon");
    expect(fused).toEqual({ level: 2, fused: true });
    expect(getMagicCardLevel("glass_cannon")).toBe(2);
    expect(getMagicRunOutgoingDamageMultiplier()).toBeCloseTo(1.3);
    expect(getMagicRunIncomingDamageMultiplier()).toBeCloseTo(1.16);

    pickMagicCard("golden_greed");
    expect(getMagicRunMoneyMultiplier()).toBeCloseTo(1.3);
  });

  it("Fusion points-budget solver allows keeping best innates within budget and flags overspend", () => {
    const head = {
      speciesName: "Machop",
      types: [PokemonType.FIGHTING, PokemonType.DRAGON] as const,
      activeAbility: AbilityId.GUTS,
      innates: [AbilityId.NO_GUARD, AbilityId.IRON_FIST, AbilityId.STEADFAST] as const,
      baseStats: [70, 80, 50, 35, 35, 35] as const,
    };
    const body = {
      speciesName: "Scyther",
      types: [PokemonType.BUG, PokemonType.FLYING] as const,
      activeAbility: AbilityId.TECHNICIAN,
      innates: [AbilityId.SHARPNESS, AbilityId.SWARM, AbilityId.NONE] as const,
      baseStats: [70, 110, 80, 55, 80, 105] as const,
    };

    const validResult = evaluateFusionBudget(head, body, {
      activeAbility: AbilityId.TECHNICIAN,
      innates: [AbilityId.NO_GUARD, AbilityId.SHARPNESS, AbilityId.IRON_FIST],
      type1: PokemonType.FIGHTING,
      type2: PokemonType.BUG,
      statBias: 0,
    });
    expect(validResult.valid).toBe(true);
    expect(validResult.pointsSpent).toBe(95);
    expect(validResult.pointsRemaining).toBe(5);
    expect(validResult.resultingStats).toEqual([70, 95, 65, 45, 58, 70]);

    const overBudget = evaluateFusionBudget(head, body, {
      activeAbility: AbilityId.TECHNICIAN,
      innates: [AbilityId.NO_GUARD, AbilityId.SHARPNESS, AbilityId.IRON_FIST],
      type1: PokemonType.FIGHTING,
      type2: PokemonType.BUG,
      statBias: 1,
    });
    expect(overBudget.valid).toBe(false);
    expect(overBudget.pointsRemaining).toBe(-5);
  });

  it("Sharpened Noise boosts both Sound and Slicing moves by 1.2x", () => {
    const soundMove = { hasFlag: (f: MoveFlags) => f === MoveFlags.SOUND_BASED };
    const slicingMove = { hasFlag: (f: MoveFlags) => f === MoveFlags.SLICING_MOVE };
    const tackle = { hasFlag: () => false };
    expect(getSharpenedNoisePowerMultiplier(soundMove)).toBeCloseTo(1.2);
    expect(getSharpenedNoisePowerMultiplier(slicingMove)).toBeCloseTo(1.2);
    expect(getSharpenedNoisePowerMultiplier(tackle)).toBe(1);
  });

  it("All in 1 disables capture ability unlocks while active", () => {
    expect(shouldGrantFunCaptureProgress(false)).toBe(true);
    setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, allInOne: true });
    expect(shouldGrantFunCaptureProgress(false)).toBe(false);
    expect(shouldGrantFunCaptureProgress(true)).toBe(false);
  });

  it("Colorful Mons exposes all 17 Plates, caps at 6 types except Primal Regigigas, and rolls per 10-floor block", () => {
    expect(COLORFUL_MONS_PLATES).toHaveLength(17);
    expect(COLORFUL_MONS_MAX_TYPES).toBe(6);
    expect(getColorfulPlateType(FormChangeItem.SPLASH_PLATE)).toBe(PokemonType.WATER);
    expect(getColorfulPlateType(FormChangeItem.FLAME_PLATE)).toBe(PokemonType.FIRE);
    expect(isColorfulMonsUncapped(SpeciesId.REGIGIGAS, "primal")).toBe(true);
    expect(isColorfulMonsUncapped(SpeciesId.REGIGIGAS, "")).toBe(false);
    expect(isColorfulMonsUncapped(SpeciesId.GRENINJA, "ash")).toBe(false);

    expect(getColorfulMonsFloorPlate(1, "seed-a")).toBeNull();
    setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, colorfulMons: true });
    const w1 = getColorfulMonsFloorPlate(1, "seed-a");
    const w10 = getColorfulMonsFloorPlate(10, "seed-a");
    const w11 = getColorfulMonsFloorPlate(11, "seed-a");
    expect(w1).not.toBeNull();
    expect(w1).toEqual(w10);
    expect(w11).not.toBeNull();

    // Sprint: blocks are 5 floors, so floors 1 and 5 share a Plate and floor 6 starts a new block.
    setErRunPacing("sprint");
    try {
      expect(getColorfulMonsFloorPlate(5, "seed-a")).toEqual(getColorfulMonsFloorPlate(1, "seed-a"));
      const blocks = new Set([1, 6, 11, 16, 21, 26].map(w => getColorfulMonsFloorPlate(w, "seed-a")?.type));
      expect(blocks.size).toBeGreaterThan(1);
    } finally {
      setErRunPacing("normal");
    }
  });
});
