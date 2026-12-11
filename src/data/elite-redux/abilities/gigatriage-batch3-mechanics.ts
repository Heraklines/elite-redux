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

/** Power multiplier Olive Oil gives Fire moves hitting the holder's side (and the inverse for the other side). */
export const OLIVE_OIL_RESIST_MULTIPLIER = 0.5;
export const OLIVE_OIL_WEAK_MULTIPLIER = 2;

/**
 * Olive Oil: a field effect that lasts while a holder is on the field. Fire moves that hit the holder's side
 * (the holder and its ally, whatever their types) deal half, and Fire moves that hit the other side deal double.
 * It rides the Dark Aura / Fairy Aura power hook, which Move.calculateBattlePower runs for every field Pokemon's
 * aura attrs; this subclass ignores the aura's own fields and reads the holders itself, so two holders count once.
 * A side with a holder always wins over the other (a holder on both sides leaves both sides at half).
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
    power.value *= holderSides.includes(target.isPlayer()) ? OLIVE_OIL_RESIST_MULTIPLIER : OLIVE_OIL_WEAK_MULTIPLIER;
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
        power: 40,
        filter: { contactRequired: true },
      });
      break;
  }
}
