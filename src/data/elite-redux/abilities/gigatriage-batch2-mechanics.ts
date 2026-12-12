/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  AbAttr,
  ConditionalUserFieldProtectStatAbAttr,
  IgnoreGenderInfatuationAbAttr,
  PostWeatherLapseHealAbAttr,
  type PreDefendModifyDamageAbAttrParams,
} from "#abilities/ab-attrs";
import type { AbBuilder } from "#abilities/ability";
import {
  ER_AIM_ASSIST_ABILITY_ID,
  ER_AIR_POLLUTANT_ABILITY_ID,
  ER_BOILING_POINT_ABILITY_ID,
  ER_BONECHILL_ABILITY_ID,
  ER_CARRY_THE_TORCH_ABILITY_ID,
  ER_DETACH_ABILITY_ID,
  ER_FALSE_CUTENESS_ABILITY_ID,
  ER_FORBIDDEN_ARTS_ABILITY_ID,
  ER_GOOD_AS_DOUGH_ABILITY_ID,
  ER_PHOTOSYNTHESIS_INNATE_ABILITY_ID,
  ER_PYROCUMULUS_ABILITY_ID,
  ER_TREPANNING_ABILITY_ID,
} from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { ReimburstAbAttr } from "#data/elite-redux/abilities/gigatriage-batch0-mechanics";
import { ChanceBattlerTagOnAttackAbAttr } from "#data/elite-redux/archetypes/chance-status-on-hit";
import { HitMultiplierAbAttr, HitMultiplierPowerAbAttr } from "#data/elite-redux/archetypes/hit-multiplier";
import { NullifyFirstNHitsAbAttr } from "#data/elite-redux/archetypes/nullify-first-n-hits";
import { OffensiveTypeChartOverrideAbAttr } from "#data/elite-redux/archetypes/offensive-type-chart-override";
import { TypeConversionAbAttr, TypeConversionPowerBoostAbAttr } from "#data/elite-redux/archetypes/type-conversion";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveFlags } from "#enums/move-flags";
import { PokemonType } from "#enums/pokemon-type";
import { WeatherType } from "#enums/weather-type";

/**
 * Marker read (by class name) in MoveEffectPhase.onFaintTarget: when the target faints, the leftover strikes of a
 * multi-strike move go to the other foe. Free Aim's up-front retargeting (MovePhase) is deliberately not part of it.
 */
export class AimAssistAbAttr extends AbAttr {}

/**
 * False Cuteness: the first damaging hit in each battle does nothing (the Gallantry negate) and the attacker falls in
 * love with the holder. The infatuation ignores gender through {@linkcode IgnoreGenderInfatuationAbAttr} on the ability.
 */
export class FalseCutenessAbAttr extends NullifyFirstNHitsAbAttr {
  constructor() {
    super(1);
  }

  override apply(params: PreDefendModifyDamageAbAttrParams): void {
    super.apply(params);
    const attacker = params.opponent;
    if (!params.simulated && attacker.canAddTag(BattlerTagType.INFATUATED)) {
      attacker.addTag(BattlerTagType.INFATUATED, 0, undefined, params.pokemon.id);
    }
  }
}

/** Wires the Gigatriage batch 2 abilities that have a clear, testable effect (stubs are handled by batch 0's wiring). */
export function wireGigatriageBatch2Ability(builder: AbBuilder, id: number): void {
  switch (id) {
    case ER_PHOTOSYNTHESIS_INNATE_ABILITY_ID:
      // Dry Skin's rain heal (1/8) in sun.
      builder.attr(PostWeatherLapseHealAbAttr, 2, WeatherType.SUNNY, WeatherType.HARSH_SUN);
      break;
    case ER_FALSE_CUTENESS_ABILITY_ID:
      builder.attr(FalseCutenessAbAttr);
      builder.attr(IgnoreGenderInfatuationAbAttr);
      break;
    case ER_DETACH_ABILITY_ID:
      // Aim-Assist's strike spreading on every damaging move: three strikes at 45% each.
      builder.attr(HitMultiplierAbAttr, { extraStrikes: 2 });
      builder.attr(HitMultiplierPowerAbAttr, { multiplier: 0.45 });
      builder.attr(AimAssistAbAttr);
      break;
    case ER_BOILING_POINT_ABILITY_ID:
      builder.attr(OffensiveTypeChartOverrideAbAttr, {
        rules: [{ attackType: PokemonType.FIRE, defenderType: PokemonType.WATER, newMultiplier: 2 }],
      });
      break;
    case ER_AIR_POLLUTANT_ABILITY_ID:
      builder.attr(OffensiveTypeChartOverrideAbAttr, {
        rules: [{ attackType: PokemonType.POISON, defenderType: PokemonType.FLYING, newMultiplier: 2 }],
      });
      break;
    case ER_PYROCUMULUS_ABILITY_ID:
      builder.attr(OffensiveTypeChartOverrideAbAttr, {
        rules: [{ attackType: PokemonType.FLYING, defenderType: PokemonType.ROCK, newMultiplier: 2 }],
      });
      break;
    case ER_FORBIDDEN_ARTS_ABILITY_ID:
      builder.attr(TypeConversionAbAttr, {
        source: { kind: "type", type: PokemonType.FIGHTING },
        newType: PokemonType.DARK,
      });
      builder.attr(TypeConversionPowerBoostAbAttr, {
        source: { kind: "type", type: PokemonType.FIGHTING },
        multiplier: 1.2,
      });
      break;
    case ER_TREPANNING_ABILITY_ID:
      builder.attr(HitMultiplierAbAttr, { filter: { flag: MoveFlags.DRILL_BASED }, extraStrikes: 2 });
      builder.attr(HitMultiplierPowerAbAttr, { filter: { flag: MoveFlags.DRILL_BASED }, multiplier: 0.5 });
      break;
    case ER_GOOD_AS_DOUGH_ABILITY_ID:
      // Flower Veil's field-wide stat-drop guard with no type condition: covers the holder and its allies.
      builder.attr(ConditionalUserFieldProtectStatAbAttr, () => true);
      break;
    case ER_AIM_ASSIST_ABILITY_ID:
      // Dual Wield comes from the composite; the marker sends leftover strikes to the other foe.
      builder.attr(AimAssistAbAttr);
      break;
    case ER_CARRY_THE_TORCH_ABILITY_ID:
      // Immolate comes from the composite; the faint blast is Reimburst's.
      builder.attr(ReimburstAbAttr);
      builder.bypassFaint();
      break;
    case ER_BONECHILL_ABILITY_ID:
      // Sniper comes from the composite; same shape as Fourth Degree with Frostbite.
      builder.attr(ChanceBattlerTagOnAttackAbAttr, {
        chance: 100,
        tags: [BattlerTagType.ER_FROSTBITE],
        contactRequired: false,
        critRequired: true,
      });
      break;
  }
}
