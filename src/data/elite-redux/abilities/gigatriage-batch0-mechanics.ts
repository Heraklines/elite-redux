/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  AbAttr,
  type AbAttrBaseParams,
  ArenaTrapAbAttr,
  ChangeMovePriorityAbAttr,
  PostFaintAbAttr,
  type PostFaintAbAttrParams,
  PostSummonAbAttr,
} from "#abilities/ab-attrs";
import type { AbBuilder } from "#abilities/ability";
import {
  ER_BOMBARDIER_ABILITY_ID,
  ER_ENCHANTRESS_ABILITY_ID,
  ER_ENSNARE_ABILITY_ID,
  ER_JINX_ABILITY_ID,
  ER_REIMBURST_ABILITY_ID,
  ER_SHARP_SHOOTER_ABILITY_ID,
  ER_UNIMPLEMENTED_STUB_ABILITY_IDS,
} from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { ChanceStatusOnAttackAbAttr } from "#data/elite-redux/archetypes/chance-status-on-hit";
import { scriptedPokemonMove } from "#data/elite-redux/archetypes/scripted-move-util";
import { TypeConversionAbAttr, TypeConversionPowerBoostAbAttr } from "#data/elite-redux/archetypes/type-conversion";
import { BattlerTagType } from "#enums/battler-tag-type";
import { HitResult } from "#enums/hit-result";
import { MoveCategory } from "#enums/move-category";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { StatusEffect } from "#enums/status-effect";
import type { Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import type { DamageResult } from "#types/damage-result";

/** Power of the Hyper Beam Reimburst releases. */
export const REIMBURST_POWER = 100;

/**
 * Reimburst: when a direct attack from a foe knocks the holder out, a {@linkcode REIMBURST_POWER} power Hyper Beam
 * hits that attacker. A fainted holder cannot run a MovePhase, so the damage is computed and applied directly
 * (same approach as the post-faint detonation archetype). It never misses and has no recharge.
 */
export class ReimburstAbAttr extends PostFaintAbAttr {
  constructor() {
    super(true);
  }

  override canApply({ pokemon, attacker, move, directKo }: PostFaintAbAttrParams): boolean {
    return (
      !!directKo
      && !!move
      && move.category !== MoveCategory.STATUS
      && !!attacker
      && attacker !== pokemon
      && !attacker.isFainted()
      && !attacker.getAllies().includes(pokemon)
    );
  }

  override apply({ pokemon, attacker, simulated }: PostFaintAbAttrParams): void {
    if (simulated || !attacker) {
      return;
    }
    const hyperBeam: Move = scriptedPokemonMove(MoveId.HYPER_BEAM, REIMBURST_POWER, {
      alwaysHit: true,
      noRecharge: true,
    }).getMove();
    const calc = attacker.getAttackDamage({ source: pokemon, move: hyperBeam, isCritical: false, simulated: false });
    if (calc.cancelled || calc.result === HitResult.NO_EFFECT || calc.damage <= 0) {
      return;
    }
    attacker.damageAndUpdate(calc.damage, { result: calc.result as DamageResult, source: pokemon });
  }
}

/**
 * Jinx: on entry, the foe with the lowest current HP (ties: field order) that can take the curse gets the Ghost-type
 * Curse tag (1/4 max HP each turn). The holder pays nothing.
 */
export class JinxAbAttr extends PostSummonAbAttr {
  constructor() {
    super(true);
  }

  private pickTarget(pokemon: Pokemon): Pokemon | undefined {
    return pokemon
      .getOpponents(true)
      .filter(o => !o.isFainted() && o.canAddTag(BattlerTagType.CURSED))
      .sort((a, b) => a.hp - b.hp)[0];
  }

  override canApply({ pokemon }: AbAttrBaseParams): boolean {
    return this.pickTarget(pokemon) !== undefined;
  }

  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (!simulated) {
      this.pickTarget(pokemon)?.addTag(BattlerTagType.CURSED, 0, MoveId.CURSE, pokemon.id);
    }
  }
}

/** Marker read by name in Pokemon.isTrapped: an Ensnare holder cannot switch or flee while a foe is on the field. */
export class EnsnareSelfTrapAbAttr extends AbAttr {
  constructor() {
    super(false);
  }
}

/** Wires the Gigatriage batch 0 abilities that have a clear, testable effect. */
export function wireGigatriageBatch0Ability(builder: AbBuilder, id: number): void {
  if (ER_UNIMPLEMENTED_STUB_ABILITY_IDS.includes(id)) {
    builder.unimplemented();
    return;
  }
  switch (id) {
    case ER_JINX_ABILITY_ID:
      builder.attr(JinxAbAttr);
      break;
    case ER_ENSNARE_ABILITY_ID:
      // Arena Trap on foes with no extra condition (Ghost and Run Away stay exempt); the holder half is the marker.
      builder.attr(ArenaTrapAbAttr, () => true);
      builder.attr(EnsnareSelfTrapAbAttr);
      break;
    case ER_ENCHANTRESS_ABILITY_ID:
      // Liquid Voice with Fairy.
      builder.attr(TypeConversionAbAttr, {
        source: { kind: "flag", flag: MoveFlags.SOUND_BASED, requireType: PokemonType.NORMAL },
        newType: PokemonType.FAIRY,
      });
      builder.attr(TypeConversionPowerBoostAbAttr, {
        source: { kind: "flag", flag: MoveFlags.SOUND_BASED },
        multiplier: 1.2,
      });
      break;
    case ER_REIMBURST_ABILITY_ID:
      builder.attr(ReimburstAbAttr);
      builder.bypassFaint();
      break;
    case ER_BOMBARDIER_ABILITY_ID:
      builder.attr(ChanceStatusOnAttackAbAttr, {
        chance: 50,
        effects: [StatusEffect.BURN],
        contactRequired: false,
        filter: { flag: MoveFlags.PULSE_MOVE },
      });
      break;
    case ER_SHARP_SHOOTER_ABILITY_ID:
      builder.attr(
        ChangeMovePriorityAbAttr,
        (user: Pokemon, move: Move) => user.isFullHp() && move.hasFlag(MoveFlags.PULSE_MOVE),
        1,
      );
      break;
  }
}
