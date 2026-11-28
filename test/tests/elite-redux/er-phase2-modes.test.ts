import { describe, expect, it, beforeEach } from "vitest";
import { AbilityId } from "#enums/ability-id";
import { GameModes } from "#enums/game-modes";
import { MoveFlags } from "#enums/move-flags";
import { PokemonType } from "#enums/pokemon-type";
import {
  DEFAULT_FUN_MODE_CONFIG,
  applyFunTierShift,
  getFunAbilityAvalancheCount,
  getFunTierShiftBonus,
  resetFunModeConfig,
  setFunModeConfig,
} from "#data/elite-redux/er-fun-mode";
import { isErSprintRun, resetErRunPacing, supportsErSprintPacing } from "#data/elite-redux/er-run-pacing";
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

  it("Tier Shift boosts low-BST stats without boosting 550+ BST Pokémon", () => {
    expect(getFunTierShiftBonus(350)).toBe(20);
    expect(getFunTierShiftBonus(440)).toBe(15);
    expect(getFunTierShiftBonus(500)).toBe(10);
    expect(getFunTierShiftBonus(540)).toBe(5);
    expect(getFunTierShiftBonus(600)).toBe(0);
    expect(applyFunTierShift([50, 50, 50, 50, 50, 50])).toEqual([70, 70, 70, 70, 70, 70]);
    expect(applyFunTierShift([100, 100, 100, 100, 100, 100])).toEqual([100, 100, 100, 100, 100, 100]);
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
});
