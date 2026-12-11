/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { AbAttr, ReceivedMoveDamageMultiplierAbAttr } from "#abilities/ab-attrs";
import type { AbBuilder } from "#abilities/ability";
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

/**
 * Olive Oil: a field effect that lasts while a holder is on the field. Fire moves that hit the holder's side (the
 * holder and its ally) resist 2x whatever the defender's types, and Fire moves that hit the other side are 2x super
 * effective. This is a marker: Pokemon.getAttackTypeEffectiveness finds it by name and sets the Fire effectiveness
 * itself, so the "super effective" text, Occa-style berries and the AI all see the same value as the damage.
 */
export class OliveOilAbAttr extends AbAttr {
  constructor() {
    super(false);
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
