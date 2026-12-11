/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  FieldMoveTypePowerBoostAbAttr,
  type PreAttackModifyPowerAbAttrParams,
  ReceivedMoveDamageMultiplierAbAttr,
} from "#abilities/ab-attrs";
import type { AbBuilder } from "#abilities/ability";
import { globalScene } from "#app/global-scene";
import {
  ER_MONOTONY_ABILITY_ID,
  ER_OLIVE_OIL_ABILITY_ID,
  ER_RESEED_ABILITY_ID,
  ER_SILK_BURST_ABILITY_ID,
  ER_SILK_SHELL_ABILITY_ID,
} from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { CounterAttackOnHitAbAttr } from "#data/elite-redux/archetypes/counter-attack-on-hit";
import { LifestealOnHitAbAttr } from "#data/elite-redux/archetypes/lifesteal";
import { PostSummonScriptedMoveAbAttr } from "#data/elite-redux/archetypes/post-summon-scripted-move";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";

/** Fire effectiveness Olive Oil sets on the holder's side and on the other side (whatever the defender's types). */
export const OLIVE_OIL_RESIST_EFFECTIVENESS = 0.5;
export const OLIVE_OIL_WEAK_EFFECTIVENESS = 2;

/**
 * Olive Oil: a field effect that lasts while a holder is on the field. Fire moves that hit the holder's side
 * (the holder and its ally) resist 2x whatever the defender's types, and Fire moves that hit the other side are 2x
 * super effective. The engine has no per-field type-chart hook, so this rides the Dark Aura / Fairy Aura power hook
 * (Move.calculateBattlePower runs it for every field Pokemon's aura attrs) and scales the power by
 * desired / current effectiveness, which makes the final damage factor exactly 0.5 or 2. The aura's own fields are
 * ignored and the holders are read here, so two holders count once. A side with a holder always wins over the other.
 */
export class OliveOilAbAttr extends FieldMoveTypePowerBoostAbAttr {
  constructor() {
    super(PokemonType.FIRE, 1);
  }

  override apply({ pokemon: source, opponent: target, move, power }: PreAttackModifyPowerAbAttrParams): void {
    if (source.getMoveType(move) !== PokemonType.FIRE || !target) {
      return;
    }
    const holderSides = globalScene
      .getField(true)
      .filter(p => p.getAllActiveAbilityAttrs().some(attr => attr instanceof OliveOilAbAttr))
      .map(p => p.isPlayer());
    if (holderSides.length === 0) {
      return;
    }
    const current = target.getAttackTypeEffectiveness(PokemonType.FIRE, { source, move });
    if (current === 0) {
      return;
    }
    const desired = holderSides.includes(target.isPlayer())
      ? OLIVE_OIL_RESIST_EFFECTIVENESS
      : OLIVE_OIL_WEAK_EFFECTIVENESS;
    power.value *= desired / current;
  }
}

/** Wires the Gigatriage batch 3 abilities that have a clear, testable effect (stubs are handled by batch 0's wiring). */
export function wireGigatriageBatch3Ability(builder: AbBuilder, id: number): void {
  switch (id) {
    case ER_SILK_SHELL_ABILITY_ID:
      // Shell Armor (crit immunity) comes from the composite; this is the 20% damage cut.
      builder.attr(ReceivedMoveDamageMultiplierAbAttr, () => true, 0.8);
      break;
    case ER_SILK_BURST_ABILITY_ID:
      builder.attr(PostSummonScriptedMoveAbAttr, { moveId: MoveId.STRING_SHOT, allOpponents: true });
      break;
    case ER_OLIVE_OIL_ABILITY_ID:
      builder.attr(OliveOilAbAttr);
      break;
    case ER_MONOTONY_ABILITY_ID:
      builder.attr(LifestealOnHitAbAttr, { healFraction: 0.25, filter: { type: PokemonType.NORMAL } });
      break;
    case ER_RESEED_ABILITY_ID:
      // Seed Sower comes from the composite.
      builder.attr(CounterAttackOnHitAbAttr, {
        moveId: MoveId.GIGA_DRAIN,
        power: 30,
        filter: { contactRequired: true },
      });
      break;
  }
}
