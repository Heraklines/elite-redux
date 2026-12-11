/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  AbAttr,
  type AbAttrBaseParams,
  AllyStatMultiplierAbAttr,
  type AllyStatMultiplierAbAttrParams,
  IgnoreGenderInfatuationAbAttr,
  MoveAbilityBypassAbAttr,
  PostAttackAbAttr,
  PostBattleAbAttr,
  type PostBattleAbAttrParams,
  PostDefendAbAttr,
  PostSummonAbAttr,
  PostTurnAbAttr,
  SpreadTargetByFlagAbAttr,
  StatMultiplierAbAttr,
  VariableMovePowerAbAttr,
} from "#abilities/ab-attrs";
import type { AbBuilder } from "#abilities/ability";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import {
  ER_ARTIFICER_ABILITY_ID,
  ER_CARPENTER_ABILITY_ID,
  ER_CUTENESS_AGGRESSION_ABILITY_ID,
  ER_DECEPTIVELY_CUTE_ABILITY_ID,
  ER_HORNSWOGGLE_ABILITY_ID,
  ER_NIMBLE_NYMPH_ABILITY_ID,
  ER_PINSTRESS_ABILITY_ID,
  ER_PROVOKE_ABILITY_ID,
  ER_SHOCK_AND_AWW_ABILITY_ID,
  ER_SHOCK_AND_GNAW_ABILITY_ID,
  ER_SPIN_SMASH_ABILITY_ID,
  ER_TINKERER_ABILITY_ID,
} from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import {
  ChanceBattlerTagOnAttackAbAttr,
  ChanceStatusOnAttackAbAttr,
} from "#data/elite-redux/archetypes/chance-status-on-hit";
import { CounterAttackOnHitAbAttr } from "#data/elite-redux/archetypes/counter-attack-on-hit";
import { HpThresholdBattleInitRevertAbAttr } from "#data/elite-redux/archetypes/hp-threshold-form-change";
import { PostAttackSetHazardByMoveTypeAbAttr } from "#data/elite-redux/archetypes/post-attack-set-field-by-type";
import { scriptedPokemonMove } from "#data/elite-redux/archetypes/scripted-move-util";
import { TypeDamageBoostAbAttr } from "#data/elite-redux/archetypes/type-damage-boost";
import { getMoveTargets } from "#data/moves/move-utils";
import { SpeciesFormChangeManualTrigger } from "#data/pokemon-forms/form-change-triggers";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { HitResult } from "#enums/hit-result";
import { MoveCategory } from "#enums/move-category";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { MoveTarget } from "#enums/move-target";
import { MoveUseMode } from "#enums/move-use-mode";
import { PokemonType } from "#enums/pokemon-type";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import type { Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import type { PostMoveInteractionAbAttrParams, PreAttackModifyPowerAbAttrParams } from "#types/ability-types";
import { toCamelCase } from "#utils/strings";
import i18next from "i18next";

/** Tinkerer's Defense multiplier, for the holder and for Steel-type allies. */
export const TINKERER_DEF_MULTIPLIER = 1.2;

/** Tinkerer, ally half: the holder's Steel-type ally gets the Defense boost (the holder gets its own from a plain stat attr). */
export class TinkererAllyDefAbAttr extends AllyStatMultiplierAbAttr {
  constructor() {
    super(Stat.DEF, TINKERER_DEF_MULTIPLIER, false);
  }

  override canApply(params: AllyStatMultiplierAbAttrParams): boolean {
    return super.canApply(params) && params.target.isOfType(PokemonType.STEEL);
  }
}

/** Total damage a Pinstress move deals across all its targets (1.2x, split evenly over the foes it hits). */
export const PINSTRESS_TOTAL_MULTIPLIER = 1.2;

/**
 * Pinstress: single-target damaging moves deal 1.2x. In doubles they hit every adjacent foe and the total stays 1.2x, so
 * each target takes 1.2 / n (n foes). The spread promotion lives in `userGrantsSpreadTargeting` (move-utils.ts, found by
 * this class name); Pokemon.getBaseDamage already applies a flat 0.75x to any move with more than one target, so the
 * per-target power divides that out.
 */
export class PinstressPowerAbAttr extends VariableMovePowerAbAttr {
  override canApply({ move }: PreAttackModifyPowerAbAttrParams): boolean {
    return (
      move.category !== MoveCategory.STATUS
      && (move.moveTarget === MoveTarget.NEAR_OTHER
        || move.moveTarget === MoveTarget.OTHER
        || move.moveTarget === MoveTarget.NEAR_ENEMY)
    );
  }

  override apply({ pokemon, move, power }: PreAttackModifyPowerAbAttrParams): void {
    // Multi-hit moves never spread, so they only get the plain 1.2x.
    const { targets, multiple } = getMoveTargets(pokemon, move.id);
    const n = multiple ? Math.max(1, targets.length) : 1;
    power.value *= PINSTRESS_TOTAL_MULTIPLIER / n / (n > 1 ? 0.75 : 1);
  }
}

/** Carpenter: after a landed damaging hit with a move that has `flag`, a Spikes-style hazard goes on the foe's side. */
export class PostAttackSetHazardByFlagAbAttr extends PostAttackSetHazardByMoveTypeAbAttr {
  private readonly flag: MoveFlags;

  constructor(flag: MoveFlags, tagType: ArenaTagType) {
    super(100, PokemonType.UNKNOWN, tagType);
    this.flag = flag;
  }

  /** The last move use that already set a layer, per holder (keyed by wave, turn and move). */
  private readonly lastLayer = new WeakMap<Pokemon, string>();

  private static useKey(move: Move): string {
    return `${globalScene.currentBattle?.waveIndex}:${globalScene.currentBattle?.turn}:${move.id}`;
  }

  // One layer per move use: a spread or multi-hit use fires this once per target and strike.
  override gate(params: PostMoveInteractionAbAttrParams): boolean {
    const { move, pokemon } = params;
    return (
      move.category !== MoveCategory.STATUS
      && move.hasFlag(this.flag)
      && this.lastLayer.get(pokemon) !== PostAttackSetHazardByFlagAbAttr.useKey(move)
    );
  }

  override apply(params: PostMoveInteractionAbAttrParams): void {
    if (!params.simulated) {
      this.lastLayer.set(params.pokemon, PostAttackSetHazardByFlagAbAttr.useKey(params.move));
    }
    super.apply(params);
  }
}

/**
 * Nimble Nymph marker: a queued move of `type` makes the holder count as `speedMultiplier` times its Speed for turn
 * order only (read by name in utils/speed-order.ts).
 */
export class MoveTypeSpeedBoostAbAttr extends AbAttr {
  public readonly type: PokemonType;
  public readonly speedMultiplier: number;

  constructor(type: PokemonType, speedMultiplier: number) {
    super(false);
    this.type = type;
    this.speedMultiplier = speedMultiplier;
  }
}

/**
 * Hornswoggle: after a landed damaging hit (the last strike of a multi-hit move), the holder's type becomes the type of
 * the move it used. Like Protean, but after the hit, so the triggering move gets no STAB from it.
 */
export class HornswoggleAbAttr extends PostAttackAbAttr {
  private moveType: PokemonType = PokemonType.UNKNOWN;

  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    const { pokemon, move, hitResult } = params;
    if (
      !super.canApply(params)
      || hitResult >= HitResult.NO_EFFECT
      || pokemon.isFainted()
      || pokemon.isTerastallized
      || move.id === MoveId.STRUGGLE
      || move.hasAttr("CallMoveAttr")
      || move.hasAttr("NaturePowerAttr")
      || move.hasAttr("TypelessAttr")
      || pokemon.turnData.hitsLeft > 1
    ) {
      return false;
    }
    const moveType = pokemon.getMoveType(move);
    if (pokemon.getTypes().every(t => t === moveType)) {
      return false;
    }
    this.moveType = moveType;
    return true;
  }

  override apply({ pokemon, move, simulated }: PostMoveInteractionAbAttrParams): void {
    if (simulated) {
      return;
    }
    this.moveType = pokemon.getMoveType(move);
    pokemon.summonData.types = [this.moveType];
    pokemon.updateInfo();
  }

  override getTriggerMessage({ pokemon }: PostMoveInteractionAbAttrParams, _abilityName: string): string {
    return i18next.t("abilityTriggers:pokemonTypeChange", {
      pokemonNameWithAffix: getPokemonNameWithAffix(pokemon),
      moveType: i18next.t(`pokemonInfo:type.${toCamelCase(PokemonType[this.moveType])}`),
    });
  }
}

/** Shock and Aww: the infatuation proc also flinches the target (when it really landed). */
export class InfatuateAndFlinchAbAttr extends ChanceBattlerTagOnAttackAbAttr {
  override apply(params: PostMoveInteractionAbAttrParams): void {
    super.apply(params);
    const { pokemon, opponent, move, simulated } = params;
    if (!simulated && opponent.getTag(BattlerTagType.INFATUATED)) {
      opponent.addTag(BattlerTagType.FLINCHED, 0, move.id, pokemon.id);
    }
  }
}

/**
 * Shock and Gnaw: the paralysis proc also flinches the target. The status itself is applied through a queued phase, so
 * the flinch rides on `canApply` (which already checked that the target can be paralyzed, so an Electric target is
 * neither paralyzed nor flinched).
 */
export class ParalyzeAndFlinchAbAttr extends ChanceStatusOnAttackAbAttr {
  override apply(params: PostMoveInteractionAbAttrParams): void {
    super.apply(params);
    const { pokemon, opponent, move, simulated } = params;
    if (!simulated) {
      opponent.addTag(BattlerTagType.FLINCHED, 0, move.id, pokemon.id);
    }
  }
}

const PLAYFUL_TO_RUMBLING_CALM_TURNS = 2;
export const RUMBLING_FORM_KEY = "rumbling";

/** Per-entry state of Deceptively Cute: a damaging hit taken this turn, and consecutive turn-ends spent unhit. */
const hitThisTurn = new WeakSet<Pokemon>();
const calmTurns = new WeakMap<Pokemon, number>();

function isRumbling(pokemon: Pokemon): boolean {
  return pokemon.species.forms[pokemon.formIndex]?.formKey === RUMBLING_FORM_KEY;
}

/** Deceptively Cute: a damaging hit taken while Playful is remembered until the end of the turn. */
export class DeceptivelyCuteHitAbAttr extends PostDefendAbAttr {
  override canApply({ pokemon, move, damage }: PostMoveInteractionAbAttrParams): boolean {
    return !pokemon.isFainted() && !isRumbling(pokemon) && move.category !== MoveCategory.STATUS && damage > 0;
  }

  override apply({ pokemon, simulated }: PostMoveInteractionAbAttrParams): void {
    if (!simulated) {
      hitThisTurn.add(pokemon);
      calmTurns.set(pokemon, 0);
    }
  }
}

/** Deceptively Cute: at turn end Playful becomes Rumbling after a hit this turn, or after two unhit turn-ends. */
export class DeceptivelyCuteTurnEndAbAttr extends PostTurnAbAttr {
  constructor() {
    super(false);
  }

  override canApply({ pokemon }: AbAttrBaseParams): boolean {
    return !pokemon.isFainted() && !isRumbling(pokemon);
  }

  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (simulated) {
      return;
    }
    let change = hitThisTurn.delete(pokemon);
    if (!change) {
      const calm = (calmTurns.get(pokemon) ?? 0) + 1;
      calmTurns.set(pokemon, calm);
      change = calm >= PLAYFUL_TO_RUMBLING_CALM_TURNS;
    }
    if (change) {
      calmTurns.set(pokemon, 0);
      globalScene.triggerPokemonFormChange(pokemon, SpeciesFormChangeManualTrigger);
    }
  }
}

/** Deceptively Cute: every entry starts with a clean slate. */
export class DeceptivelyCuteSummonAbAttr extends PostSummonAbAttr {
  constructor() {
    super(false);
  }

  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (!simulated) {
      hitThisTurn.delete(pokemon);
      calmTurns.set(pokemon, 0);
    }
  }
}

/**
 * Rumbling lasts for the rest of the fight only: when the battle ends the holder goes back to Playful. (The battle-init
 * revert alone misses ordinary wave-to-wave fights, where that hook does not run.)
 */
export class DeceptivelyCuteBattleEndRevertAbAttr extends PostBattleAbAttr {
  constructor() {
    super(false);
  }

  override canApply({ pokemon }: PostBattleAbAttrParams): boolean {
    return isRumbling(pokemon);
  }

  override apply({ pokemon, simulated }: PostBattleAbAttrParams): void {
    if (!simulated) {
      globalScene.triggerPokemonFormChange(pokemon, SpeciesFormChangeManualTrigger);
    }
  }
}

/** Entries that already used Provoke (keyed on the summon data, so a new entry gets a fresh use). */
const provokeUsed = new WeakSet<object>();

/**
 * Provoke: once per entry with a partner on the field (doubles or triples), at turn end every ally of the holder uses
 * Work Up for free (no action lost, no PP). It is a turn-end trigger because Rumbling is reached mid-battle and a form
 * change does not rerun PostSummon.
 */
export class ProvokeAbAttr extends PostTurnAbAttr {
  override canApply({ pokemon }: AbAttrBaseParams): boolean {
    return (
      !pokemon.isFainted()
      && globalScene.currentBattle.getBattlerCount() > 1
      && pokemon.getAllies().some(ally => !ally.isFainted())
      && !provokeUsed.has(pokemon.summonData)
    );
  }

  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (simulated) {
      return;
    }
    provokeUsed.add(pokemon.summonData);
    for (const ally of pokemon.getAllies().filter(a => !a.isFainted())) {
      globalScene.phaseManager.unshiftNew(
        "MovePhase",
        ally,
        [ally.getBattlerIndex()],
        scriptedPokemonMove(MoveId.WORK_UP),
        MoveUseMode.INDIRECT,
      );
    }
  }
}

/** Wires the Gigatriage batch 4 abilities (abilities B). */
export function wireGigatriageBatch4Ability(builder: AbBuilder, id: number): void {
  switch (id) {
    case ER_TINKERER_ABILITY_ID:
      builder.attr(StatMultiplierAbAttr, Stat.DEF, TINKERER_DEF_MULTIPLIER);
      builder.attr(TinkererAllyDefAbAttr);
      break;
    case ER_PINSTRESS_ABILITY_ID:
      builder.attr(PinstressPowerAbAttr);
      break;
    case ER_CARPENTER_ABILITY_ID:
      // Denting Blows (the Defense drop) comes from the composite.
      builder.attr(PostAttackSetHazardByFlagAbAttr, MoveFlags.HAMMER_BASED, ArenaTagType.SPIKES);
      break;
    case ER_SPIN_SMASH_ABILITY_ID:
      // Super Slammer comes from the composite.
      builder.attr(SpreadTargetByFlagAbAttr, MoveFlags.HAMMER_BASED);
      break;
    case ER_NIMBLE_NYMPH_ABILITY_ID:
      // Pixilate comes from the composite.
      builder.attr(MoveTypeSpeedBoostAbAttr, PokemonType.FAIRY, 1.5);
      break;
    case ER_ARTIFICER_ABILITY_ID:
      builder.attr(TypeDamageBoostAbAttr, { type: PokemonType.STEEL, multiplier: 1.2 });
      builder.attr(
        MoveAbilityBypassAbAttr,
        (pokemon: Pokemon, move: Move) => pokemon.getMoveType(move) === PokemonType.STEEL,
      );
      break;
    case ER_HORNSWOGGLE_ABILITY_ID:
      builder.attr(HornswoggleAbAttr);
      break;
    case ER_SHOCK_AND_AWW_ABILITY_ID:
      // Strong Jaw comes from the composite. Infatuation ignores gender.
      builder.attr(InfatuateAndFlinchAbAttr, {
        chance: 50,
        tags: [BattlerTagType.INFATUATED],
        filter: { flag: MoveFlags.BITING_MOVE },
      });
      builder.attr(IgnoreGenderInfatuationAbAttr);
      break;
    case ER_SHOCK_AND_GNAW_ABILITY_ID:
      builder.attr(ParalyzeAndFlinchAbAttr, {
        chance: 50,
        effects: [StatusEffect.PARALYSIS],
        contactRequired: false,
        filter: { flag: MoveFlags.BITING_MOVE },
      });
      break;
    case ER_CUTENESS_AGGRESSION_ABILITY_ID:
      // Multiscale comes from the composite.
      builder.attr(CounterAttackOnHitAbAttr, { moveId: MoveId.THUNDEROUS_KICK, power: 20 });
      break;
    case ER_PROVOKE_ABILITY_ID:
      builder.attr(ProvokeAbAttr);
      break;
    case ER_DECEPTIVELY_CUTE_ABILITY_ID:
      builder.attr(DeceptivelyCuteHitAbAttr);
      builder.attr(DeceptivelyCuteTurnEndAbAttr);
      builder.attr(DeceptivelyCuteSummonAbAttr);
      builder.attr(HpThresholdBattleInitRevertAbAttr, RUMBLING_FORM_KEY);
      builder.attr(DeceptivelyCuteBattleEndRevertAbAttr);
      break;
  }
}
