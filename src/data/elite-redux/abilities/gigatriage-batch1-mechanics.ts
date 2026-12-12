/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { AbAttr, IgnoreGenderInfatuationAbAttr } from "#abilities/ab-attrs";
import type { AbBuilder } from "#abilities/ability";
import {
  ER_AC_DC_ABILITY_ID,
  ER_ASTRAL_PLANE_ABILITY_ID,
  ER_FLICKER_ABILITY_ID,
  ER_ROCK_ON_ABILITY_ID,
  ER_SNUGGLE_FOREVER_ABILITY_ID,
  ER_SWAMPBORN_ABILITY_ID,
  ER_TURRET_ABILITY_ID,
} from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import {
  ChanceBattlerTagOnAttackAbAttr,
  ChanceBattlerTagOnHitAbAttr,
} from "#data/elite-redux/archetypes/chance-status-on-hit";
import { FlagDamageBoostAbAttr } from "#data/elite-redux/archetypes/flag-damage-boost";
import { OffensiveTypeChartOverrideAbAttr } from "#data/elite-redux/archetypes/offensive-type-chart-override";
import { PostFaintSpreadDetonateAbAttr } from "#data/elite-redux/archetypes/post-faint-spread-detonate";
import { TypeConversionAbAttr, TypeConversionPowerBoostAbAttr } from "#data/elite-redux/archetypes/type-conversion";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveFlags } from "#enums/move-flags";
import { PokemonType } from "#enums/pokemon-type";

/**
 * Marker read by name (userHasSwampborn / userActsInRain in move.ts, the rain block in Pokemon.getAttackDamage): the
 * holder's own moves act as if it were raining, while the real weather is left alone.
 */
export class SwampbornAbAttr extends AbAttr {
  constructor() {
    super(false);
  }
}

const FEAR_OR_LOVE = [BattlerTagType.ER_FEAR, BattlerTagType.INFATUATED];

/** Wires the Gigatriage batch 1 abilities that have a clear, testable effect (stubs are handled by batch 0's wiring). */
export function wireGigatriageBatch1Ability(builder: AbBuilder, id: number): void {
  switch (id) {
    case ER_SWAMPBORN_ABILITY_ID:
      // Swift Swim comes from the composite.
      builder.attr(SwampbornAbAttr);
      break;
    case ER_TURRET_ABILITY_ID:
      // Suction Cups comes from the composite; the Bulletproof move list gets 1.3x.
      builder.attr(FlagDamageBoostAbAttr, { flag: MoveFlags.BALLBOMB_MOVE, multiplier: 1.3 });
      break;
    case ER_SNUGGLE_FOREVER_ABILITY_ID:
      // Yuki Onna's two-way 30% contact proc, picking Fear or Infatuation each time.
      builder.attr(ChanceBattlerTagOnHitAbAttr, { chance: 30, tags: FEAR_OR_LOVE, contactRequired: true });
      builder.attr(ChanceBattlerTagOnAttackAbAttr, { chance: 30, tags: FEAR_OR_LOVE, contactRequired: true });
      builder.attr(IgnoreGenderInfatuationAbAttr);
      break;
    case ER_ROCK_ON_ABILITY_ID:
      // Same any-KO detonation as Victory Bomb, with the type changed to Rock.
      builder.attr(PostFaintSpreadDetonateAbAttr, { power: 100, flinch: false, type: PokemonType.ROCK });
      builder.bypassFaint();
      break;
    case ER_AC_DC_ABILITY_ID:
      // Snow Song with Electric instead of Ice.
      builder.attr(TypeConversionAbAttr, {
        source: { kind: "flag", flag: MoveFlags.SOUND_BASED, requireType: PokemonType.NORMAL },
        newType: PokemonType.ELECTRIC,
      });
      builder.attr(TypeConversionPowerBoostAbAttr, {
        source: { kind: "flag", flag: MoveFlags.SOUND_BASED },
        multiplier: 1.2,
      });
      break;
    case ER_ASTRAL_PLANE_ABILITY_ID:
      builder.attr(OffensiveTypeChartOverrideAbAttr, {
        rules: [{ attackType: PokemonType.GHOST, defenderType: PokemonType.NORMAL, newMultiplier: 2 }],
      });
      break;
    case ER_FLICKER_ABILITY_ID:
      // Molten Down (Fire vs Rock) plus the posted "Deceiver" half (Dark vs Fairy).
      builder.attr(OffensiveTypeChartOverrideAbAttr, {
        rules: [
          { attackType: PokemonType.FIRE, defenderType: PokemonType.ROCK, newMultiplier: 2 },
          { attackType: PokemonType.DARK, defenderType: PokemonType.FAIRY, newMultiplier: 2 },
        ],
      });
      break;
  }
}
