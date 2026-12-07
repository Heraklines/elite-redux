// =============================================================================
// ER Fusion Builder: the Splicer Machine (spec docs/plans/er-fusion-builder.md section 4).
// Laboratory / Factory / Power Plant, wave 40+, once per run. Pay money for one 15-point
// Splicer Machine reward; a player who cannot afford it can ask for a free Scrap Splicer.
// The normal reward screen, openFusionMenu and the builder do the rest.
// =============================================================================

import { CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { modifierTypes } from "#data/data-lists";
import { MysteryEncounterOptionMode } from "#enums/mystery-encounter-option-mode";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { leaveEncounterWithoutBattle, setEncounterRewards, updatePlayerMoney } from "#mystery-encounters/encounter-phase-utils";
import type { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterBuilder } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterOptionBuilder } from "#mystery-encounters/mystery-encounter-option";
import { EncounterSceneRequirement, MoneyRequirement } from "#mystery-encounters/mystery-encounter-requirements";

const namespace = "mysteryEncounters/splicerMachine";

/** Q-tune: wave-income multiplier for the machine. About 3x a DNA Splicer's shop price (a DNA Splicer is an ULTRA-priced item, about 3 wave units). */
export const SPLICER_MACHINE_PRICE_MULTIPLIER = 10;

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
    return !new MoneyRequirement(0, SPLICER_MACHINE_PRICE_MULTIPLIER).meetsRequirement();
  }
  override getDialogueToken(): [string, string] {
    return ["money", String(globalScene.getWaveMoneyAmount(SPLICER_MACHINE_PRICE_MULTIPLIER))];
  }
}

export const SplicerMachineEncounter: MysteryEncounter = MysteryEncounterBuilder.withEncounterType(
  MysteryEncounterType.ER_SPLICER_MACHINE,
)
  .withEncounterTier(MysteryEncounterTier.ULTRA) // Q6: ULTRA start; tune with a seeded odds test
  .withSceneWaveRangeRequirement(40, CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES[1])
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
      .withSceneMoneyRequirement(0, SPLICER_MACHINE_PRICE_MULTIPLIER)
      .withDialogue({
        buttonLabel: `${namespace}:option.1.label`,
        buttonTooltip: `${namespace}:option.1.tooltip`,
        disabledButtonTooltip: `${namespace}:option.1.disabledTooltip`,
        selected: [{ text: `${namespace}:option.1.selected` }],
      })
      .withPreOptionPhase(async (): Promise<boolean> => {
        const encounter = globalScene.currentBattle.mysteryEncounter!;
        updatePlayerMoney(-(encounter.options[0].requirements[0] as MoneyRequirement).requiredMoney, true, false);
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
