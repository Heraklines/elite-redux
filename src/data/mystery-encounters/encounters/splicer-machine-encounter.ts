// =============================================================================
// ER Fusion Builder: the Splicer Machine.
// Laboratory / Factory / Power Plant, progression wave 100+ (run wave 50 in Sprint), once per run, a flat ~5% of those
// biomes' event rolls (see getMysteryEncounter in battle-scene). Pay money for one 12-point
// Splicer Machine reward; a player who cannot afford it can ask for a free Scrap Splicer.
// The normal reward screen, openFusionMenu and the builder do the rest.
// =============================================================================

import { CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { modifierTypes } from "#data/data-lists";
import { erBiomeShopResolveTier, erBiomeTierPrice } from "#data/elite-redux/er-biome-economy";
import { getErProgressionWave } from "#data/elite-redux/er-run-pacing";
import { FUSION_BUDGETS } from "#data/elite-redux/fusion-builder";
import { MysteryEncounterOptionMode } from "#enums/mystery-encounter-option-mode";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import {
  leaveEncounterWithoutBattle,
  setEncounterRewards,
  updatePlayerMoney,
} from "#mystery-encounters/encounter-phase-utils";
import type { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterBuilder } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterOptionBuilder } from "#mystery-encounters/mystery-encounter-option";
import { EncounterSceneRequirement, MoneyRequirement } from "#mystery-encounters/mystery-encounter-requirements";

const namespace = "mysteryEncounters/splicerMachine";

/** Share of Laboratory / Factory / Power Plant event rolls that become the Splicer Machine. */
export const SPLICER_MACHINE_SPAWN_PERCENT = 5;
/** Earliest progression wave (run wave 50 in Sprint, 100 in normal pacing). */
export const SPLICER_MACHINE_MIN_PROGRESSION_WAVE = 100;
/** The machine costs this many times the DNA Splicer's shop price. */
export const SPLICER_MACHINE_PRICE_FACTOR = 4;

/** 4x what the biome market would charge for a DNA Splicer right now (follows the DNA Splicer's tier). */
export function splicerMachinePrice(): number {
  const dna = modifierTypes.DNA_SPLICERS().withIdFromFunc(modifierTypes.DNA_SPLICERS);
  const tier = erBiomeShopResolveTier("DNA_SPLICERS", dna.getOrInferTier(), "HELD");
  return SPLICER_MACHINE_PRICE_FACTOR * erBiomeTierPrice(tier, globalScene.arena.biomeId, "HELD");
}

/** Pay the machine price; the amount is recomputed on every check so wave and biome changes are followed. */
class MachineMoneyRequirement extends MoneyRequirement {
  constructor() {
    super(0);
  }
  override meetsRequirement(): boolean {
    this.requiredMoney = splicerMachinePrice();
    return globalScene.money >= this.requiredMoney;
  }
  override getDialogueToken(): [string, string] {
    return ["money", String(splicerMachinePrice())];
  }
}

/** Always met; only carries the builder size into the option tooltip as `{{optionNBudget}}`. */
class BudgetToken extends EncounterSceneRequirement {
  private readonly budget: number;
  constructor(budget: number) {
    super();
    this.budget = budget;
  }
  override meetsRequirement(): boolean {
    return true;
  }
  override getDialogueToken(): [string, string] {
    return ["budget", String(this.budget)];
  }
}

/** Progression wave 100+ (Sprint doubles the wave count, so run wave 50). */
class MachineWaveRequirement extends EncounterSceneRequirement {
  override meetsRequirement(): boolean {
    return getErProgressionWave(globalScene.currentBattle.waveIndex) >= SPLICER_MACHINE_MIN_PROGRESSION_WAVE;
  }
  override getDialogueToken(): [string, string] {
    return ["wave", String(globalScene.currentBattle.waveIndex)];
  }
}

/** At least 2 unfused party mons (the same check as the Splicer pool weight). */
class UnfusedPairRequirement extends EncounterSceneRequirement {
  override meetsRequirement(): boolean {
    return globalScene.getPlayerParty().filter(p => !p.fusionSpecies).length > 1;
  }
  override getDialogueToken(): [string, string] {
    return ["unfusedPair", "2"];
  }
}

/** Met only while the machine is NOT affordable: gates the free "Ask for a part" option. */
class CannotAffordMachineRequirement extends EncounterSceneRequirement {
  override meetsRequirement(): boolean {
    return !new MachineMoneyRequirement().meetsRequirement();
  }
  override getDialogueToken(): [string, string] {
    return ["money", String(splicerMachinePrice())];
  }
}

export const SplicerMachineEncounter: MysteryEncounter = MysteryEncounterBuilder.withEncounterType(
  MysteryEncounterType.ER_SPLICER_MACHINE,
)
  .withEncounterTier(MysteryEncounterTier.ULTRA) // label only: the 5% roll bypasses the tier weights
  .withSceneWaveRangeRequirement(...CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES)
  .withSceneRequirement(new MachineWaveRequirement())
  .withSceneRequirement(new UnfusedPairRequirement())
  .withMaxAllowedEncounters(1)
  .withIntroSpriteConfigs([
    { spriteKey: "dark_deal_scientist", fileRoot: "mystery-encounters", hasShadow: true, x: -20 },
    { spriteKey: "teleporting_hijinks_teleporter", fileRoot: "mystery-encounters", hasShadow: true, x: 30 },
  ])
  .withIntroDialogue([{ text: `${namespace}:intro` }])
  .setLocalizationKey(`${namespace}`)
  .withTitle(`${namespace}:title`)
  .withDescription(`${namespace}:description`)
  .withQuery(`${namespace}:query`)
  .withOption(
    MysteryEncounterOptionBuilder.newOptionWithMode(MysteryEncounterOptionMode.DISABLED_OR_DEFAULT)
      .withSceneRequirement(new MachineMoneyRequirement())
      .withSceneRequirement(new BudgetToken(FUSION_BUDGETS.machine))
      .withDialogue({
        buttonLabel: `${namespace}:option.1.label`,
        buttonTooltip: `${namespace}:option.1.tooltip`,
        disabledButtonTooltip: `${namespace}:option.1.disabledTooltip`,
        selected: [{ text: `${namespace}:option.1.selected` }],
      })
      .withPreOptionPhase(async (): Promise<boolean> => {
        updatePlayerMoney(-splicerMachinePrice(), true, false);
        return true;
      })
      .withOptionPhase(async () => {
        setEncounterRewards({ guaranteedModifierTypeFuncs: [modifierTypes.SPLICER_MACHINE], fillRemaining: false });
        leaveEncounterWithoutBattle();
      })
      .build(),
  )
  .withOption(
    MysteryEncounterOptionBuilder.newOptionWithMode(MysteryEncounterOptionMode.DISABLED_OR_DEFAULT)
      .withSceneRequirement(new CannotAffordMachineRequirement())
      .withSceneRequirement(new BudgetToken(FUSION_BUDGETS.scrap))
      .withDialogue({
        buttonLabel: `${namespace}:option.2.label`,
        buttonTooltip: `${namespace}:option.2.tooltip`,
        disabledButtonTooltip: `${namespace}:option.2.disabledTooltip`,
        selected: [{ text: `${namespace}:option.2.selected` }],
      })
      .withOptionPhase(async () => {
        setEncounterRewards({ guaranteedModifierTypeFuncs: [modifierTypes.SCRAP_SPLICERS], fillRemaining: false });
        leaveEncounterWithoutBattle();
      })
      .build(),
  )
  .withSimpleOption(
    {
      buttonLabel: `${namespace}:option.3.label`,
      buttonTooltip: `${namespace}:option.3.tooltip`,
      selected: [{ text: `${namespace}:option.3.selected` }],
    },
    async () => {
      leaveEncounterWithoutBattle(true);
      return true;
    },
  )
  .build();
