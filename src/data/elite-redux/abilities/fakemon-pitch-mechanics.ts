/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  AbAttr,
  type AbAttrBaseParams,
  BadDreamsImmunityAbAttr,
  BattlerTagImmunityAbAttr,
  BlockStatusDamageAbAttr,
  ChangeMovePriorityAbAttr,
  ExecutedMoveAbAttr,
  type ModifyMoveEffectChanceAbAttrParams,
  MoveEffectChanceMultiplierAbAttr,
  MovePowerBoostAbAttr,
  MoveTypeChangeAbAttr,
  PostAttackAbAttr,
  PostBiomeChangeTerrainChangeAbAttr,
  PostDefendAbAttr,
  PostFaintAbAttr,
  type PostFaintAbAttrParams,
  PostItemLostAbAttr,
  type PostItemLostAbAttrParams,
  type PostMoveInteractionAbAttrParams,
  PostSummonAbAttr,
  PostSummonTerrainChangeAbAttr,
  PostTurnAbAttr,
  PostTurnRestoreBerryAbAttr,
  type PreAttackModifyPowerAbAttrParams,
  PreDefendFullHpEndureAbAttr,
  type PreDefendModifyDamageAbAttrParams,
  ReceivedMoveDamageMultiplierAbAttr,
  RedirectTypeMoveAbAttr,
  SetMoveAccuracyAbAttr,
  type SetMoveAccuracyAbAttrParams,
  StatusEffectImmunityAbAttr,
  TypeImmunityAbAttr,
  VariableMovePowerAbAttr,
} from "#abilities/ab-attrs";
import type { AbBuilder } from "#abilities/ability";
import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import { StatDebuffOnFlagAttackAbAttr } from "#data/elite-redux/abilities/stat-debuff-on-flag-attack";
import { gatedCanApply } from "#data/elite-redux/ability-studio/gate-residual";
import { ABILITY_STUDIO_RUNTIME_CAPABILITIES } from "#data/elite-redux/ability-studio/runtime-capabilities";
import { AbilityStudioRuntimeCapabilityAbAttr } from "#data/elite-redux/ability-studio/runtime-components";
import {
  claimSummonAbilityProvenance,
  hasSummonAbilityProvenance,
} from "#data/elite-redux/ability-upgrades/attrs/innate-slot-suppression";
// biome-ignore lint/suspicious/noImportCycles: universal battle hooks require these shared ability archetypes.
import { CounterAttackOnHitAbAttr } from "#data/elite-redux/archetypes/counter-attack-on-hit";
import { CritDamageMultiplierAbAttr, CritStageBonusAbAttr } from "#data/elite-redux/archetypes/crit-mod";
import {
  ConsumeFirstFlaggedMovePriorityAbAttr,
  FirstFlaggedMovePriorityAbAttr,
} from "#data/elite-redux/archetypes/first-move-priority";
import { HitMultiplierAbAttr, HitMultiplierPowerAbAttr } from "#data/elite-redux/archetypes/hit-multiplier";
import { PassiveRecoveryAbAttr } from "#data/elite-redux/archetypes/passive-recovery";
// biome-ignore lint/suspicious/noImportCycles: scripted move attrs are registered from this central ability module.
import { PostSummonScriptedMoveAbAttr } from "#data/elite-redux/archetypes/post-summon-scripted-move";
// biome-ignore lint/suspicious/noImportCycles: scripted move helpers are registered from this central ability module.
import { ScriptedMoveMarkerAttr, scriptedPokemonMove } from "#data/elite-redux/archetypes/scripted-move-util";
import { StabAddAbAttr } from "#data/elite-redux/archetypes/stab-add";
// biome-ignore lint/suspicious/noImportCycles: co-op ownership is required by the shared switch resolver.
import { coopOwnerOfPlayerFieldSlot } from "#data/elite-redux/coop/coop-runtime";
import { coopSwitchBlocksMonForOwner } from "#data/elite-redux/coop/coop-session";
import { SpeciesFormChangeManualTrigger } from "#data/pokemon-forms/form-change-triggers";
import { getNonVolatileStatusEffects } from "#data/status-effect";
import { TerrainType } from "#data/terrain";
import { getTypeDamageMultiplier } from "#data/type";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattleType } from "#enums/battle-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { Command } from "#enums/command";
import { ErMoveId } from "#enums/er-move-id";
import { HitResult } from "#enums/hit-result";
import { MoveCategory } from "#enums/move-category";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { MoveResult } from "#enums/move-result";
import { MoveTarget } from "#enums/move-target";
import { MoveUseMode } from "#enums/move-use-mode";
import { PokemonType } from "#enums/pokemon-type";
import { PositionalTagType } from "#enums/positional-tag-type";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { SwitchType } from "#enums/switch-type";
import { WeatherType } from "#enums/weather-type";
import type { EnemyPokemon, Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import { getMoveTargets } from "#moves/move-utils";
import type { PokemonAttackCondition } from "#types/ability-types";
import type { Exact } from "#types/type-helpers";
import type { NumberHolder } from "#utils/common";
import {
  ER_ASTRAL_PROJECT_ABILITY_ID,
  ER_AUGUR_ABILITY_ID,
  ER_BALLASTER_ABILITY_ID,
  ER_BITTER_DRILL_ABILITY_ID,
  ER_BLIND_JUSTICE_ABILITY_ID,
  ER_BOOBY_TRAP_ABILITY_ID,
  ER_BRIBERY_ABILITY_ID,
  ER_BURN_FATIGUE_ABILITY_ID,
  ER_CELESTIAL_JELLY_ABILITY_ID,
  ER_CONFECTIOUS_ABILITY_ID,
  ER_CONTAMINATED_ABILITY_ID,
  ER_CYBERKINETIC_ABILITY_ID,
  ER_DEADLY_SENTENCING_ABILITY_ID,
  ER_DECAY_ABILITY_ID,
  ER_DOGGED_JAW_ABILITY_ID,
  ER_ELECTRIFIED_ABILITY_ID,
  ER_ELECTROMANCY_ABILITY_ID,
  ER_EULOGY_ABILITY_ID,
  ER_FALSE_EQUIVALENCE_ABILITY_ID,
  ER_HEAD_FIRST_ABILITY_ID,
  ER_HIJACK_ABILITY_ID,
  ER_HONK_SHOO_ABILITY_ID,
  ER_HYDROMANCY_ABILITY_ID,
  ER_IRRADIATED_FIST_ABILITY_ID,
  ER_LOW_TIDE_ABILITY_ID,
  ER_MANIFEST_ABILITY_ID,
  ER_METALLOSIS_ABILITY_ID,
  ER_MIRACLE_BLADE_ABILITY_ID,
  ER_MOONARCH_ABILITY_ID,
  ER_MOXIBUSTION_ABILITY_ID,
  ER_OFUDA_ABILITY_ID,
  ER_ORACLE_ABILITY_ID,
  ER_PENTA_PUNCH_ABILITY_ID,
  ER_PERPETUAL_MOTION_ABILITY_ID,
  ER_PHOENIX_FOLIAGE_ABILITY_ID,
  ER_PHOTOVOLTAIC_ABILITY_ID,
  ER_POWER_GRINDER_ABILITY_ID,
  ER_PROPHETIC_ABILITY_ID,
  ER_REAP_AND_SOW_ABILITY_ID,
  ER_SEA_SPECTER_ABILITY_ID,
  ER_SERFDOM_ABILITY_ID,
  ER_SLABS_CURSE_ABILITY_ID,
  ER_SLEEPING_IN_ABILITY_ID,
  ER_SNOWBALL_FIGHT_ABILITY_ID,
  ER_SOMNILOQUY_ABILITY_ID,
  ER_SOUTHERN_CROSS_PUNCH_ABILITY_ID,
  ER_SPATIAL_MAGIC_ABILITY_ID,
  ER_SPIRITUAL_SABER_ABILITY_ID,
  ER_SPLASH_DAMAGE_ABILITY_ID,
  ER_SPLIT_MIND_ABILITY_ID,
  ER_STARCROSSED_ABILITY_ID,
  ER_STELLARIZE_ABILITY_ID,
  ER_THIRD_EYE_ABILITY_ID,
} from "./fakemon-pitch-abilities";

/** Marker scanned by Starcrossed: every move used by this holder is Star-based. */
export class AstralProjectStarMarkerAbAttr extends PostSummonAbAttr {
  override apply(_params: AbAttrBaseParams): void {}
}

function isStarMove(user: Pokemon, move: Move): boolean {
  return (
    move.hasFlag(MoveFlags.LUNAR_MOVE)
    || user.getAllActiveAbilityAttrs().some(attr => attr instanceof AstralProjectStarMarkerAbAttr)
  );
}

export class StarHitMultiplierAbAttr extends HitMultiplierAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: Parameters<HitMultiplierAbAttr["canApply"]>[0]) => boolean) | undefined;

  /** The number of extra strikes used to be the literal 1 in the `super` call; it is now a constructor argument with that default. */
  constructor(extraStrikes = 1) {
    super({ extraStrikes });
  }

  /** Tier B split (ability studio spec 3.1): `canApply = gate`. No guards, no residual, every clause is a pure read, no random draw. */
  override canApply(params: Parameters<HitMultiplierAbAttr["canApply"]>[0]): boolean {
    return gatedCanApply<Parameters<HitMultiplierAbAttr["canApply"]>[0]>(this, params);
  }

  /**
   * The replaceable condition, in the old order: the inherited multi-strike test of the base class, then the move is Star-based.
   * The base class is itself split now (guards = the multi-strike test, run first by `gatedCanApply`; gate = its filter), so this
   * calls the base class's gate and not its `canApply`, which would call this gate again (merge captain, B09 x B17).
   */
  public gate(params: Parameters<HitMultiplierAbAttr["canApply"]>[0]): boolean {
    return super.gate(params) && isStarMove(params.pokemon, params.move);
  }
}

export class StarHitPowerAbAttr extends HitMultiplierPowerAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: Parameters<HitMultiplierPowerAbAttr["canApply"]>[0]) => boolean) | undefined;

  /** The damage multiplier used to be the literal 0.7 in the `super` call; it is now a constructor argument with that default. */
  constructor(multiplier = 0.7) {
    super({ multiplier });
  }

  /** Tier B split (ability studio spec 3.1): `canApply = gate`. No guards, no residual, every clause is a pure read, no random draw. */
  override canApply(params: Parameters<HitMultiplierPowerAbAttr["canApply"]>[0]): boolean {
    return gatedCanApply<Parameters<HitMultiplierPowerAbAttr["canApply"]>[0]>(this, params);
  }

  /**
   * The replaceable condition, in the old order: the inherited condition of the base class (its filter; always true here), then the
   * move is Star-based. The base class is itself split now (gate = its filter, residual = its strike rule), so this calls the base
   * class's gate and not its `canApply`, which would call this gate again (merge captain, B09 x B17).
   */
  public gate(params: Parameters<HitMultiplierPowerAbAttr["canApply"]>[0]): boolean {
    return super.gate(params) && isStarMove(params.pokemon, params.move);
  }
}

export class HydromancyEffectChanceAbAttr extends MoveEffectChanceMultiplierAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: ModifyMoveEffectChanceAbAttrParams) => boolean) | undefined;

  /** Ability studio (Tier B): the former literal `5` is now a constructor argument whose default equals the old value. */
  constructor(chanceMultiplier = 5) {
    super(chanceMultiplier);
  }

  /** Tier B split (ability studio spec 3.1), original clause order: `guards`, then `gate`. */
  override canApply(params: ModifyMoveEffectChanceAbAttrParams): boolean {
    return gatedCanApply<ModifyMoveEffectChanceAbAttrParams>(this, params);
  }

  /** Clause 1: the parent's rule (a real chance above 0, and not Order Up or Electro Shot). */
  public guards(params: ModifyMoveEffectChanceAbAttrParams): boolean {
    return super.canApply(params);
  }

  /** Clause 2, the replaceable condition: the move can drench the target (it carries the Drench part). */
  public gate(params: ModifyMoveEffectChanceAbAttrParams): boolean {
    return params.move.attrs.some(attr => attr.constructor.name === "ErDrenchAttr");
  }
}

export class ElectromancyEffectChanceAbAttr extends MoveEffectChanceMultiplierAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: ModifyMoveEffectChanceAbAttrParams) => boolean) | undefined;

  /** The status whose moves get the boosted chance (the former literal PARALYSIS). */
  private readonly boostedStatus: StatusEffect;

  /** Ability studio (Tier B): the former literals `5` and PARALYSIS are constructor arguments whose defaults equal the old values. */
  constructor(chanceMultiplier = 5, boostedStatus: StatusEffect = StatusEffect.PARALYSIS) {
    super(chanceMultiplier);
    this.boostedStatus = boostedStatus;
  }

  /** Tier B split (ability studio spec 3.1), original clause order: `guards`, then `gate`. */
  override canApply(params: ModifyMoveEffectChanceAbAttrParams): boolean {
    return gatedCanApply<ModifyMoveEffectChanceAbAttrParams>(this, params);
  }

  /** Clause 1: the parent's rule (a real chance above 0, and not Order Up or Electro Shot). */
  public guards(params: ModifyMoveEffectChanceAbAttrParams): boolean {
    return super.canApply(params);
  }

  /** Clause 2, the replaceable condition: the move has a part that can inflict the boosted status. */
  public gate(params: ModifyMoveEffectChanceAbAttrParams): boolean {
    return params.move
      .getAttrs<"StatusEffectAttr">("StatusEffectAttr")
      .some(attr => attr.effect === this.boostedStatus);
  }
}

export class BallasterResetAbAttr extends PostSummonAbAttr {
  override apply({ pokemon }: AbAttrBaseParams): void {
    pokemon.summonData.erAbilityProvenance = pokemon.summonData.erAbilityProvenance.filter(
      entry => entry !== "ballaster:1",
    );
  }
}

export class BallasterAbAttr extends PostDefendAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** The move used in return (ability studio param; the default is the original Steam Eruption). */
  public readonly retaliationMove: MoveId;
  /** The power of that move (ability studio param; the default is the original 80). */
  public readonly retaliationPower: number;
  /** Hit types that set the retaliation off at once, without a stored charge (default: Fire and Water). */
  public readonly immediateTypes: readonly PokemonType[];

  constructor(
    retaliationMove: MoveId = MoveId.STEAM_ERUPTION,
    retaliationPower = 80,
    immediateTypes: readonly PokemonType[] = [PokemonType.FIRE, PokemonType.WATER],
  ) {
    super();
    this.retaliationMove = retaliationMove;
    this.retaliationPower = retaliationPower;
    this.immediateTypes = immediateTypes;
  }

  /**
   * Tier B split (ability studio spec 3.1), original clause order: `guards` (clauses 1 to 3: the hit dealt damage and
   * neither side has fainted), then `gate` (clause 4: the move is not a status move, the replaceable condition).
   * All clauses are pure; there is no residual and no random draw.
   */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  public guards({ pokemon, opponent, damage }: PostMoveInteractionAbAttrParams): boolean {
    return damage > 0 && !pokemon.isFainted() && !opponent.isFainted();
  }

  public gate({ move }: PostMoveInteractionAbAttrParams): boolean {
    return move.category !== MoveCategory.STATUS;
  }

  override apply({ pokemon, opponent, move, simulated }: PostMoveInteractionAbAttrParams): void {
    if (simulated) {
      return;
    }
    const provenance = pokemon.summonData.erAbilityProvenance;
    const hasCharge = provenance.includes("ballaster:1");
    const moveType = opponent.getMoveType(move);
    const immediate = this.immediateTypes.includes(moveType);
    pokemon.summonData.erAbilityProvenance = provenance.filter(entry => entry !== "ballaster:1");
    if (!immediate && !hasCharge) {
      pokemon.summonData.erAbilityProvenance.push("ballaster:1");
      return;
    }
    globalScene.phaseManager.unshiftNew(
      "MovePhase",
      pokemon,
      [opponent.getBattlerIndex()],
      scriptedPokemonMove(this.retaliationMove, this.retaliationPower),
      MoveUseMode.INDIRECT,
    );
  }
}

export class PhotovoltaicTypeAbAttr extends PostSummonAbAttr {
  /** The type gained on entry (Electric for the shipped ability). */
  public readonly type: PokemonType;

  constructor(type: PokemonType = PokemonType.ELECTRIC) {
    super();
    this.type = type;
  }

  override apply({ pokemon }: AbAttrBaseParams): void {
    const current = pokemon.summonData.types.length > 0 ? pokemon.summonData.types : [...pokemon.getTypes()];
    pokemon.summonData.types = current.includes(this.type) ? current : [...current, this.type];
  }
}

const LIVE_CURRENT_FORM_KEY = "live-current";

function isLiveCurrent(pokemon: Pokemon): boolean {
  return pokemon.species.forms[pokemon.formIndex]?.formKey === LIVE_CURRENT_FORM_KEY;
}

function isPhoenixFoliageType(type: PokemonType): boolean {
  return type === PokemonType.FIRE || type === PokemonType.ELECTRIC;
}

function triggerLiveCurrent(pokemon: Pokemon): void {
  if (!isLiveCurrent(pokemon)) {
    globalScene.triggerPokemonFormChange(pokemon, SpeciesFormChangeManualTrigger);
  }
}

export class PhoenixFoliageUseFormChangeAbAttr extends PostAttackAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  constructor() {
    super((_user, _target, _move) => true, true);
  }

  /** Tier B split (ability studio spec 3.1): `canApply = guards && gate`. Every clause is a pure read, no random draw. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /** Safety rules, in the old order: I have not fainted, and this is the final hit of the move (no hits left after it). */
  public guards(params: PostMoveInteractionAbAttrParams): boolean {
    return !params.pokemon.isFainted() && params.pokemon.turnData.hitsLeft <= 1;
  }

  /** The replaceable condition: I am not in the Live Current form yet, and my move counts as Fire or Electric. */
  public gate(params: PostMoveInteractionAbAttrParams): boolean {
    return !isLiveCurrent(params.pokemon) && isPhoenixFoliageType(params.pokemon.getMoveType(params.move));
  }

  override apply(params: PostMoveInteractionAbAttrParams): void {
    if (!params.simulated) {
      triggerLiveCurrent(params.pokemon);
    }
  }
}

export class PhoenixFoliageHitFormChangeAbAttr extends PostDefendAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1): `canApply = guards && gate`. Every clause is a pure read, no random draw. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /** Safety rule: I have not fainted. */
  public guards(params: PostMoveInteractionAbAttrParams): boolean {
    return !params.pokemon.isFainted();
  }

  /** The replaceable condition: I am not in the Live Current form yet, and the move that hit me counts as Fire or Electric. */
  public gate(params: PostMoveInteractionAbAttrParams): boolean {
    return !isLiveCurrent(params.pokemon) && isPhoenixFoliageType(params.opponent.getMoveType(params.move));
  }

  override apply(params: PostMoveInteractionAbAttrParams): void {
    if (!params.simulated) {
      triggerLiveCurrent(params.pokemon);
    }
  }
}

export class MoxibustionAbAttr extends PostAttackAbAttr {
  /** Share of the damage dealt that is healed (0.75 = three quarters). */
  public readonly healShare: number;

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  constructor(healShare = 0.75) {
    super();
    this.healShare = healShare;
  }

  /** Tier B split (ability studio spec 3.1): `canApply = guards && gate`. Every clause is free of side effects and random draws. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /** The hit really dealt damage (clause 2 of the old canApply; it only reads the frame, so it can run first). */
  public guards({ damage }: PostMoveInteractionAbAttrParams): boolean {
    return damage > 0;
  }

  /** The replaceable condition: the inherited attack condition (the move deals damage) and the target is burned. */
  public gate(params: PostMoveInteractionAbAttrParams): boolean {
    return super.canApply(params) && params.opponent.status?.effect === StatusEffect.BURN;
  }

  override apply({ pokemon, damage, simulated }: PostMoveInteractionAbAttrParams): void {
    if (simulated) {
      return;
    }
    const amount = Math.max(1, Math.floor(damage * this.healShare));
    globalScene.phaseManager.unshiftNew("PokemonHealPhase", pokemon.getBattlerIndex(), amount, null, true, false);
  }
}

export class HijackAbAttr extends PostAttackAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1), original clause order: `guards`, then `gate`, then `residual`. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /**
   * Clause 1: the inherited attack condition (constructor argument 0, a replaceable library condition; default: a damaging
   * move) sits here only to keep the order. Clause 2: the hit really dealt damage.
   */
  public guards(params: PostMoveInteractionAbAttrParams): boolean {
    return super.canApply(params) && params.damage > 0;
  }

  /** Clauses 3 and 4, the replaceable conditions: my move is Electric type (after abilities) and the foe is paralyzed. */
  public gate(params: PostMoveInteractionAbAttrParams): boolean {
    const { pokemon, opponent, move } = params;
    return pokemon.getMoveType(move) === PokemonType.ELECTRIC && opponent.status?.effect === StatusEffect.PARALYSIS;
  }

  /** Clauses 5 and 6, feasibility: the foe has not been commanded since it came in, and is not commanded right now. */
  public residual(params: PostMoveInteractionAbAttrParams): boolean {
    const { opponent } = params;
    return !opponent.summonData.erCommandedUsedThisSwitchIn && !opponent.getTag(BattlerTagType.ER_COMMANDED);
  }

  override apply({ pokemon, opponent, simulated }: PostMoveInteractionAbAttrParams): void {
    if (!simulated) {
      opponent.addTag(BattlerTagType.ER_COMMANDED, 0, MoveId.NONE, pokemon.id);
    }
  }
}

export class ThirdEyeAbAttr extends PostSummonAbAttr {
  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (simulated) {
      return;
    }
    for (const opponent of pokemon.getOpponents()) {
      if (opponent.isOfType(PokemonType.DARK)) {
        opponent.addTag(BattlerTagType.IGNORE_DARK, 0, MoveId.MIRACLE_EYE, pokemon.id);
      }
    }
  }
}

export class MetallosisPoisonAbAttr extends PostAttackAbAttr {
  /** The status given to the target (Poison for the shipped ability). */
  public readonly status: StatusEffect;

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  constructor(status: StatusEffect = StatusEffect.POISON) {
    super();
    this.status = status;
  }

  /** Tier B split (ability studio spec 3.1): `canApply = guards && gate && residual`. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /** The hit really dealt damage (clause 2 of the old canApply; it only reads the frame, so it can run first). */
  public guards({ damage }: PostMoveInteractionAbAttrParams): boolean {
    return damage > 0;
  }

  /** The replaceable condition: the inherited attack condition (the move deals damage) and the target took a critical hit. */
  public gate(params: PostMoveInteractionAbAttrParams): boolean {
    return super.canApply(params) && !!params.opponent.turnData.attacksReceived[0]?.critical;
  }

  /** Feasibility that stays in the class: the target must be able to receive the status. */
  public residual(params: PostMoveInteractionAbAttrParams): boolean {
    return params.opponent.canSetStatus(this.status, true, false, params.pokemon);
  }

  override apply({ pokemon, opponent, simulated }: PostMoveInteractionAbAttrParams): void {
    if (!simulated) {
      opponent.trySetStatus(this.status, pokemon);
    }
  }
}

/** Marker used by the fifth-slot and Five-Star Fury engine integrations. */
export class PentaPunchMarkerAbAttr extends PostSummonAbAttr {
  override apply(_params: AbAttrBaseParams): void {}
}

export class PentaPunchFuryPowerAbAttr extends VariableMovePowerAbAttr {
  /** The power Five-Star Fury is set to (80 for the shipped ability). */
  public readonly power: number;

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PreAttackModifyPowerAbAttrParams) => boolean) | undefined;

  constructor(power = 80) {
    super();
    this.power = power;
  }

  /** Tier B split (ability studio spec 3.1): `canApply = gate`, no guards, no residual, no random draw. Does not call super (the original never did). */
  override canApply(params: PreAttackModifyPowerAbAttrParams): boolean {
    return gatedCanApply<PreAttackModifyPowerAbAttrParams>(this, params);
  }

  /** The replaceable condition: the move is Five-Star Fury. */
  public gate({ move }: PreAttackModifyPowerAbAttrParams): boolean {
    return move.id === (ErMoveId.FIVE_STAR_FURY as unknown as MoveId);
  }

  override apply({ power }: PreAttackModifyPowerAbAttrParams): void {
    power.value = this.power;
  }
}

export class BlindJusticeAbAttr extends PostTurnAbAttr {
  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (simulated) {
      return;
    }
    const candidates = globalScene
      .getField(true)
      .filter(target => target !== pokemon && !target.isFainted() && !target.getTag(BattlerTagType.ER_BLIND_JUSTICE))
      .map(target => ({
        target,
        moves: target.getMoveset().filter(move => move.moveId !== MoveId.NONE && move.isUsable(target, false, true)[0]),
      }))
      .filter(entry => entry.moves.length > 0);
    if (candidates.length === 0) {
      return;
    }
    const picked = candidates[pokemon.randBattleSeedInt(candidates.length)];
    const move = picked.moves[pokemon.randBattleSeedInt(picked.moves.length)];
    picked.target.addTag(BattlerTagType.ER_BLIND_JUSTICE, 1, move.moveId, pokemon.id);
  }
}

function appliesContact(user: Pokemon, target: Pokemon, move: Move): boolean {
  return move.doesFlagEffectApply({ flag: MoveFlags.MAKES_CONTACT, user, target });
}

export class ConfectiousEntryAbAttr extends PostSummonAbAttr {
  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (!simulated) {
      pokemon.addTag(BattlerTagType.ER_CONFECTED, 0, MoveId.NONE, pokemon.id);
    }
  }
}

export class ConfectiousAttackAbAttr extends PostAttackAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /**
   * Tier B split (ability studio spec 3.1), original clause order: `guards`, then `gate`. The inherited attack condition
   * (constructor argument 0, a replaceable library condition) is clause 1 and sits in `guards` only to keep the order.
   */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /** Clause 1: the inherited attack condition (default: a damaging move). Clause 2: the hit dealt damage. */
  public guards(params: PostMoveInteractionAbAttrParams): boolean {
    return super.canApply(params) && params.damage > 0;
  }

  /** Clause 3, the replaceable condition: my move makes contact with the foe. */
  public gate(params: PostMoveInteractionAbAttrParams): boolean {
    return appliesContact(params.pokemon, params.opponent, params.move);
  }

  override apply({ pokemon, opponent, simulated }: PostMoveInteractionAbAttrParams): void {
    if (!simulated) {
      opponent.addTag(BattlerTagType.ER_CONFECTED, 0, MoveId.NONE, pokemon.id);
    }
  }
}

export class ConfectiousDefendAbAttr extends PostDefendAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1), original clause order: `guards`, then `gate`. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /** Clause 1: the hit really dealt damage. */
  public guards(params: PostMoveInteractionAbAttrParams): boolean {
    return params.damage > 0;
  }

  /** Clause 2, the replaceable condition: the attacker's move makes contact with me. */
  public gate(params: PostMoveInteractionAbAttrParams): boolean {
    return appliesContact(params.opponent, params.pokemon, params.move);
  }

  override apply({ pokemon, opponent, simulated }: PostMoveInteractionAbAttrParams): void {
    if (!simulated) {
      opponent.addTag(BattlerTagType.ER_CONFECTED, 0, MoveId.NONE, pokemon.id);
    }
  }
}

export class IrradiatedFistAbAttr extends PostAttackAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** The chance (percent) that a punch badly poisons the foe (the former literal 50). */
  private readonly chance: number;

  /**
   * Ability studio (Tier B): argument 0 is the parent's attack condition (default: a damaging move), argument 1 the former
   * literal `50`, whose default equals the old value.
   */
  constructor(attackCondition?: PokemonAttackCondition, chance = 50) {
    super(attackCondition);
    this.chance = chance;
  }

  /** Tier B split (ability studio spec 3.1), original clause order: `guards`, then `gate`, then `residual`. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /**
   * Clause 1: the inherited attack condition (constructor argument 0, a replaceable library condition; default: a damaging
   * move) sits here only to keep the order. Clause 2: the hit really dealt damage.
   */
  public guards(params: PostMoveInteractionAbAttrParams): boolean {
    return super.canApply(params) && params.damage > 0;
  }

  /** Clauses 3 and 4, the replaceable conditions: the move is a punching move, then the chance roll (one draw, only for punches). */
  public gate(params: PostMoveInteractionAbAttrParams): boolean {
    return params.move.hasFlag(MoveFlags.PUNCHING_MOVE) && params.pokemon.randBattleSeedInt(100) < this.chance;
  }

  /** Clause 5, feasibility: the foe can be badly poisoned (asked AFTER the roll, so the draw also happens for a foe that cannot be poisoned). */
  public residual(params: PostMoveInteractionAbAttrParams): boolean {
    return params.opponent.canSetStatus(StatusEffect.TOXIC, true, false, params.pokemon);
  }

  override apply({ pokemon, opponent, simulated }: PostMoveInteractionAbAttrParams): void {
    if (simulated) {
      return;
    }
    if (opponent.trySetStatus(StatusEffect.TOXIC, pokemon)) {
      opponent.addTag(BattlerTagType.ER_IRRADIATED_TOXIC, 0, MoveId.NONE, pokemon.id);
    }
  }
}

export class CyberkineticAbAttr extends PostAttackAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1), original clause order: `guards`, then `gate`. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /**
   * Clause 1: the inherited attack condition (constructor argument 0, a replaceable library condition; default: a damaging
   * move) sits here only to keep the order. Clause 2: the hit really dealt damage.
   */
  public guards(params: PostMoveInteractionAbAttrParams): boolean {
    return super.canApply(params) && params.damage > 0;
  }

  /** Clause 3, the replaceable condition: my move makes contact with the foe. */
  public gate(params: PostMoveInteractionAbAttrParams): boolean {
    return appliesContact(params.pokemon, params.opponent, params.move);
  }

  override apply({ pokemon, opponent, simulated }: PostMoveInteractionAbAttrParams): void {
    if (!simulated) {
      opponent.addTag(BattlerTagType.ER_BREACHED, 0, MoveId.NONE, pokemon.id);
    }
  }
}

/** True when a Pokemon is poisoned or badly poisoned. */
function isPoisonedOrToxic(target: Pokemon): boolean {
  return target.status?.effect === StatusEffect.POISON || target.status?.effect === StatusEffect.TOXIC;
}

/** The original "is anybody poisoned" test of Contaminated: any active Pokemon on the field, either side, holder included. */
function anyPoisonedOnField(_holder: Pokemon): boolean {
  return globalScene.getField(true).some(isPoisonedOrToxic);
}

export class ContaminatedHitMultiplierAbAttr extends HitMultiplierAbAttr {
  /**
   * Ability studio (Tier A): the former literal `1` (one extra hit for every poisoned Pokemon) and the former inline
   * "somebody on the field is poisoned" test are now constructor arguments whose defaults equal the old behaviour.
   * The parent keeps its own `extraStrikes: 1`, which this class never reads (its `apply` is its own).
   */
  private readonly extraHitsPerPoisoned: number;
  private readonly poisonedFieldCondition: (holder: Pokemon) => boolean;

  constructor(extraHitsPerPoisoned = 1, poisonedFieldCondition: (holder: Pokemon) => boolean = anyPoisonedOnField) {
    super({ extraStrikes: 1 });
    this.extraHitsPerPoisoned = extraHitsPerPoisoned;
    this.poisonedFieldCondition = poisonedFieldCondition;
  }

  override canApply(params: Parameters<HitMultiplierAbAttr["canApply"]>[0]): boolean {
    return super.canApply(params) && this.poisonedFieldCondition(params.pokemon);
  }

  override apply(params: Parameters<HitMultiplierAbAttr["apply"]>[0]): void {
    const poisoned = globalScene.getField(true).filter(isPoisonedOrToxic).length;
    params.hitCount.value += Math.min(globalScene.getField(true).length, poisoned) * this.extraHitsPerPoisoned;
  }
}

export class DecayEntryAbAttr extends PostSummonAbAttr {
  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (simulated) {
      return;
    }
    pokemon.addTag(BattlerTagType.ER_DECAY_POISON, 0, MoveId.NONE, pokemon.id);
    if (pokemon.status?.effect !== StatusEffect.POISON) {
      pokemon.trySetStatus(StatusEffect.POISON, pokemon);
    }
  }
}

export class DecayRestoreAbAttr extends PostTurnAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: AbAttrBaseParams) => boolean) | undefined;

  /**
   * The conditions of this class live in `apply`, not in `canApply` (which is always true, so the ability pop-up shows every
   * turn). Moving them into `canApply` would change when the pop-up shows, so the studio split stays inside `apply`:
   * `!simulated`, then {@linkcode gate} (replaceable), in the original clause order.
   */
  public gate(params: AbAttrBaseParams): boolean {
    return (
      !!params.pokemon.getTag(BattlerTagType.ER_DECAY_POISON) && params.pokemon.status?.effect !== StatusEffect.POISON
    );
  }

  override apply(params: AbAttrBaseParams): void {
    const gate = this.gateOverride ?? this.gate.bind(this);
    if (!params.simulated && gate(params)) {
      params.pokemon.trySetStatus(StatusEffect.POISON, params.pokemon);
    }
  }
}

export class EulogyAbAttr extends PostFaintAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostFaintAbAttrParams) => boolean) | undefined;

  /** How much of its max HP the brought-back party member gets, in percent (the former literal 0.5). */
  private readonly revivePercent: number;

  /** Ability studio (Tier B): the former literal `0.5` is now a whole percent whose default equals the old value. */
  constructor(revivePercent = 50) {
    super();
    this.revivePercent = revivePercent;
  }

  /** Tier B split (ability studio spec 3.1), original clause order: `gate`, then `residual`. */
  override canApply(params: PostFaintAbAttrParams): boolean {
    return gatedCanApply<PostFaintAbAttrParams>(this, params);
  }

  /** Clause 1, the replaceable condition: I have not used my one revival this battle yet (no "spent" marker in my battle memory). */
  public gate({ pokemon }: PostFaintAbAttrParams): boolean {
    return !pokemon.battleData.erAbilityProvenance.includes("eulogy:spent");
  }

  /** Clause 2, feasibility: a fainted party member that is not a boss exists to be brought back (not me). */
  public residual({ pokemon }: PostFaintAbAttrParams): boolean {
    const party = pokemon.isPlayer() ? globalScene.getPlayerParty() : globalScene.getEnemyParty();
    return party.some(ally => ally !== pokemon && ally.isFainted() && !ally.isBoss());
  }

  override apply({ pokemon, simulated }: PostFaintAbAttrParams): void {
    if (simulated) {
      return;
    }
    const party = pokemon.isPlayer() ? globalScene.getPlayerParty() : globalScene.getEnemyParty();
    const ally = party.find(candidate => candidate !== pokemon && candidate.isFainted() && !candidate.isBoss());
    if (!ally) {
      return;
    }
    pokemon.battleData.erAbilityProvenance.push("eulogy:spent");
    ally.resetStatus(true, false, false, false);
    ally.hp = Math.max(1, Math.floor((ally.getMaxHp() * this.revivePercent) / 100));
    ally.updateInfo();
  }
}

export class OracleEntryAbAttr extends PostSummonAbAttr {
  /** How many turns the damage-halving guard lasts (3 for the shipped ability). */
  public readonly guardTurns: number;

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: AbAttrBaseParams) => boolean) | undefined;

  constructor(guardTurns = 3) {
    super();
    this.guardTurns = guardTurns;
  }

  /**
   * The replaceable condition: this is the first time I enter this battle. It stays in `apply` (through the shared
   * `gatedCanApply`) and not in `canApply`, because the inherited canApply is always true and the ability flyout is
   * queued on every entry (apply-ab-attrs.ts), also on a re-entry that does nothing.
   */
  public gate({ pokemon }: AbAttrBaseParams): boolean {
    return !pokemon.battleData.erAbilityProvenance.includes("oracle:first-entry");
  }

  override apply(params: AbAttrBaseParams): void {
    const { pokemon, simulated } = params;
    if (simulated || !gatedCanApply<AbAttrBaseParams>(this, params)) {
      return;
    }
    pokemon.battleData.erAbilityProvenance.push("oracle:first-entry");
    pokemon.summonData.erAbilityProvenance = pokemon.summonData.erAbilityProvenance.filter(
      entry => !entry.startsWith("oracle:guard:"),
    );
    pokemon.summonData.erAbilityProvenance.push(`oracle:guard:${this.guardTurns}`);
  }
}

export class OracleGuardTickAbAttr extends PostTurnAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: AbAttrBaseParams) => boolean) | undefined;

  /**
   * The replaceable condition: a guard is running (a marker of the oracle guard is on me). It stays in `apply`, through
   * the shared `gatedCanApply`, for the same reason as the entry half: the flyout is queued at every end of turn.
   */
  public gate({ pokemon }: AbAttrBaseParams): boolean {
    return pokemon.summonData.erAbilityProvenance.some(value => value.startsWith("oracle:guard:"));
  }

  override apply(params: AbAttrBaseParams): void {
    const { pokemon, simulated } = params;
    if (simulated || !gatedCanApply<AbAttrBaseParams>(this, params)) {
      return;
    }
    const entry = pokemon.summonData.erAbilityProvenance.find(value => value.startsWith("oracle:guard:"));
    if (!entry) {
      return;
    }
    const turns = Number(entry.slice("oracle:guard:".length));
    pokemon.summonData.erAbilityProvenance = pokemon.summonData.erAbilityProvenance.filter(value => value !== entry);
    if (turns > 1) {
      pokemon.summonData.erAbilityProvenance.push(`oracle:guard:${turns - 1}`);
    }
  }
}

function oracleGuardActive(pokemon: Pokemon): boolean {
  return pokemon.summonData.erAbilityProvenance.some(entry => entry.startsWith("oracle:guard:"));
}

export class SplashDamageAbAttr extends PostAttackAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** The share of the move's power that the splash hit uses; it used to be the literal 0.5 in `apply`, now a constructor argument with that default. */
  private readonly powerShare: number;

  constructor(powerShare = 0.5) {
    super();
    this.powerShare = powerShare;
  }

  /** Tier B split (ability studio spec 3.1): `canApply = guards && gate`. Every clause is a pure read, no random draw. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /** The hit really dealt damage (clause 2 of the old canApply; it only reads the frame, so it can run first). */
  public guards({ damage }: PostMoveInteractionAbAttrParams): boolean {
    return damage > 0;
  }

  /**
   * The replaceable condition, in the old order: the inherited attack condition (the move deals damage), the move is not a
   * status move (the same test again), the move targets one other Pokemon (Near enemy, Other or Near other), the splash
   * marker is not already set for this turn, and the foe I hit has a standing neighbour.
   */
  public gate(params: PostMoveInteractionAbAttrParams): boolean {
    return (
      super.canApply(params)
      && params.move.category !== MoveCategory.STATUS
      && [MoveTarget.NEAR_ENEMY, MoveTarget.OTHER, MoveTarget.NEAR_OTHER].includes(params.move.moveTarget)
      && !params.pokemon.turnData.erAbilityProvenance.includes("splash-damage:guard")
      && params.opponent.getAdjacentAllies().some(ally => !ally.isFainted())
    );
  }

  override apply({ pokemon, opponent, move, simulated }: PostMoveInteractionAbAttrParams): void {
    if (simulated) {
      return;
    }
    const ally = opponent.getAdjacentAllies().find(candidate => !candidate.isFainted());
    if (!ally) {
      return;
    }
    pokemon.turnData.erAbilityProvenance.push("splash-damage:guard");
    globalScene.phaseManager.unshiftNew(
      "MovePhase",
      pokemon,
      [ally.getBattlerIndex()],
      scriptedPokemonMove(move.id, Math.max(1, Math.floor(move.power * this.powerShare))),
      MoveUseMode.INDIRECT,
    );
  }
}

const PERPETUAL_MOTION_MARKER = "perpetual-motion";
const PERPETUAL_MOTION_TRIGGER = "perpetual-motion:trigger";
const PERPETUAL_MOTION_SUCCESSFUL_HITS = new Set<HitResult>([
  HitResult.EFFECTIVE,
  HitResult.SUPER_EFFECTIVE,
  HitResult.NOT_VERY_EFFECTIVE,
  HitResult.ONE_HIT_KO,
]);

export class PerpetualMotionTriggerAbAttr extends PostAttackAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1): `canApply = gate`. No guards, no residual, every clause is a pure read, no random draw. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /**
   * The replaceable condition, all three clauses in the old order: (1) the inherited attack condition (by default the move
   * deals damage), (2) my hit really landed (Effective, Super effective, Not very effective or One-hit KO), (3) the move is
   * not itself the Rollout this ability queued. Clause 1 used to sit in a `guards` method; it is a rule staff may change
   * (nothing breaks without it), so it moved here, in front of the other two exactly as before.
   */
  public gate(params: PostMoveInteractionAbAttrParams): boolean {
    return (
      super.canApply(params)
      && PERPETUAL_MOTION_SUCCESSFUL_HITS.has(params.hitResult)
      && !params.move.attrs.some(attr => attr instanceof ScriptedMoveMarkerAttr && attr.key === PERPETUAL_MOTION_MARKER)
    );
  }

  override apply({ pokemon, simulated }: PostMoveInteractionAbAttrParams): void {
    if (!simulated && !pokemon.turnData.erAbilityProvenance.includes(PERPETUAL_MOTION_TRIGGER)) {
      pokemon.turnData.erAbilityProvenance.push(PERPETUAL_MOTION_TRIGGER);
    }
  }
}

export class PerpetualMotionPostTurnAbAttr extends PostTurnAbAttr {
  /** The power of the Rollout this ability queues (20 for the shipped ability). */
  public readonly power: number;

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: AbAttrBaseParams) => boolean) | undefined;

  constructor(power = 20) {
    super();
    this.power = power;
  }

  /** Tier B split (ability studio spec 3.1): `canApply = guards && gate && residual`. Every clause is a pure read, no random draw. */
  override canApply(params: AbAttrBaseParams): boolean {
    return gatedCanApply<AbAttrBaseParams>(this, params);
  }

  /** Safety rule (clause 1): I have not fainted. */
  public guards({ pokemon }: AbAttrBaseParams): boolean {
    return !pokemon.isFainted();
  }

  /** The replaceable condition (clause 2): I have been out for at least one turn. */
  public gate({ pokemon }: AbAttrBaseParams): boolean {
    const turn = pokemon.tempSummonData?.turnCount ?? 0;
    return turn > 0;
  }

  /** Stays in the class (clause 3): a successful hit of mine earlier this turn left the marker the Trigger half stores. */
  public residual({ pokemon }: AbAttrBaseParams): boolean {
    return pokemon.turnData.erAbilityProvenance.includes(PERPETUAL_MOTION_TRIGGER);
  }

  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (simulated) {
      return;
    }
    const triggerIndex = pokemon.turnData.erAbilityProvenance.indexOf(PERPETUAL_MOTION_TRIGGER);
    if (triggerIndex === -1) {
      return;
    }
    pokemon.turnData.erAbilityProvenance.splice(triggerIndex, 1);
    const target = pokemon.getOpponents().find(opponent => !opponent.isFainted());
    if (!target) {
      return;
    }

    const state = pokemon.summonData;
    if (state.erPerpetualMotionPending) {
      state.erPerpetualMotionStreak = 0;
    }
    state.erPerpetualMotionPending = true;
    globalScene.phaseManager.unshiftNew(
      "MovePhase",
      pokemon,
      [target.getBattlerIndex()],
      scriptedPokemonMove(MoveId.ROLLOUT, this.power, {
        marker: PERPETUAL_MOTION_MARKER,
        stripConsecutiveUsePower: true,
      }),
      MoveUseMode.INDIRECT,
    );
  }
}

export class PerpetualMotionResolutionAbAttr extends ExecutedMoveAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: AbAttrBaseParams) => boolean) | undefined;

  /**
   * The replaceable condition: the move I just started was a Rollout. The whole rule lives in `apply` (through the shared
   * `gatedCanApply`) and not in `canApply`, because the inherited canApply is always true and the ability flyout is queued at
   * every move of mine (apply-ab-attrs.ts), also when nothing happens.
   */
  public gate({ pokemon }: AbAttrBaseParams): boolean {
    return pokemon.getLastXMoves(1)[0]?.move === MoveId.ROLLOUT;
  }

  /**
   * Stays in the class: the chain is still pending, that Rollout was the indirect one this ability queued, and it did not succeed.
   * All pure reads, so asking them after the gate instead of before it changes nothing.
   */
  public residual({ pokemon }: AbAttrBaseParams): boolean {
    const move = pokemon.getLastXMoves(1)[0];
    return (
      !!pokemon.summonData.erPerpetualMotionPending
      && move?.useMode === MoveUseMode.INDIRECT
      && move.result !== MoveResult.SUCCESS
    );
  }

  override apply(params: AbAttrBaseParams): void {
    const { pokemon, simulated } = params;
    if (simulated || !gatedCanApply<AbAttrBaseParams>(this, params)) {
      return;
    }
    const state = pokemon.summonData;
    state.erPerpetualMotionPending = false;
    state.erPerpetualMotionStreak = 0;
  }
}

export class PerpetualMotionProgressAbAttr extends PostAttackAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1): the whole rule is the replaceable {@linkcode gate}; no guards, no residual. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /** The replaceable condition, in the original order: the move deals damage, and it is the own follow-up move. */
  public gate(params: PostMoveInteractionAbAttrParams): boolean {
    return (
      super.canApply(params)
      && params.move.attrs.some(attr => attr instanceof ScriptedMoveMarkerAttr && attr.key === PERPETUAL_MOTION_MARKER)
    );
  }

  override apply({ pokemon, simulated, hitResult }: PostMoveInteractionAbAttrParams): void {
    if (simulated) {
      return;
    }
    const state = pokemon.summonData;
    if (!PERPETUAL_MOTION_SUCCESSFUL_HITS.has(hitResult)) {
      state.erPerpetualMotionPending = false;
      state.erPerpetualMotionStreak = 0;
      return;
    }
    if (!state.erPerpetualMotionPending) {
      return;
    }
    state.erPerpetualMotionPending = false;
    state.erPerpetualMotionStreak += 1;
  }
}

export class PerpetualMotionPowerAbAttr extends VariableMovePowerAbAttr {
  /** Power bonus per hit in a row (0.1 = +10% each). */
  public readonly step: number;

  constructor(step = 0.1) {
    super();
    this.step = step;
  }

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PreAttackModifyPowerAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1), in the ORIGINAL clause order: `guards`, then `gate`. */
  override canApply(params: PreAttackModifyPowerAbAttrParams): boolean {
    return gatedCanApply<PreAttackModifyPowerAbAttrParams>(this, params);
  }

  /** Clause 1: the free follow-up is currently armed (state of the ability's own state machine, not editable). */
  public guards({ pokemon }: PreAttackModifyPowerAbAttrParams): boolean {
    return !!pokemon.summonData.erPerpetualMotionPending;
  }

  /** Clause 2, the replaceable condition: the move is the own scripted follow-up move. */
  public gate({ move }: PreAttackModifyPowerAbAttrParams): boolean {
    return move.attrs.some(attr => attr instanceof ScriptedMoveMarkerAttr && attr.key === PERPETUAL_MOTION_MARKER);
  }

  override apply({ pokemon, power }: PreAttackModifyPowerAbAttrParams): void {
    power.value *= 1 + pokemon.summonData.erPerpetualMotionStreak * this.step;
  }
}

function isReapAndSowSunActive(pokemon: Pokemon): boolean {
  return (
    globalScene.arena.terrain?.terrainType === TerrainType.GRASSY
    && globalScene
      .getField(true)
      .some(fieldPokemon =>
        fieldPokemon.hasAbilityStudioCapability(ABILITY_STUDIO_RUNTIME_CAPABILITIES.REAP_AND_SOW_SUN),
      )
    && !pokemon.isFainted()
  );
}

function isSleepInducingMove(move: Move): boolean {
  return move.attrs.some(attr => {
    if (typeof attr !== "object" || attr === null) {
      return false;
    }
    if ("effect" in attr && attr.effect === StatusEffect.SLEEP) {
      return true;
    }
    return "tagType" in attr && attr.tagType === BattlerTagType.DROWSY;
  });
}

export function sleepingInBlocksMove(user: Pokemon, move: Move): boolean {
  if (
    !user.hasAbilityStudioCapability(ABILITY_STUDIO_RUNTIME_CAPABILITIES.SLEEPING_IN_REPEAT_BLOCK)
    || !isSleepInducingMove(move)
  ) {
    return false;
  }
  const previous = user.getLastNonVirtualMove();
  return previous !== undefined && previous.move !== MoveId.NONE && previous.move === move.id;
}

export function sleepingInMove(move: Move): boolean {
  return isSleepInducingMove(move);
}

export function spatialMagicWouldSwitch(holder: Pokemon, attacker: Pokemon, move: Move): boolean {
  if (
    !holder.hasAbilityStudioCapability(ABILITY_STUDIO_RUNTIME_CAPABILITIES.SPATIAL_MAGIC_SWITCH)
    || holder.isFainted()
    || attacker.isFainted()
    || (move.category !== MoveCategory.PHYSICAL && move.category !== MoveCategory.SPECIAL)
  ) {
    return false;
  }
  const { damage } = holder.getAttackDamage({ source: attacker, move, simulated: true });
  return damage >= holder.hp;
}

type SpatialSwitchPlan =
  | { readonly player: true; readonly fieldIndex: number }
  | { readonly player: false; readonly fieldIndex: number; readonly summonIndex: number };

function spatialMagicSwitchPlan(pokemon: Pokemon): SpatialSwitchPlan | undefined {
  if (pokemon.isPlayer()) {
    const owner = globalScene.gameMode.isCoop ? coopOwnerOfPlayerFieldSlot(pokemon.getFieldIndex()) : undefined;
    const reserve = globalScene
      .getPlayerParty()
      .some(
        member =>
          member !== pokemon
          && member.isAllowedInBattle()
          && !member.isOnField()
          && (!globalScene.gameMode.isCoop
            || (owner !== undefined && !coopSwitchBlocksMonForOwner(owner, member.coopOwner))),
      );
    return reserve ? { player: true, fieldIndex: pokemon.getFieldIndex() } : undefined;
  }

  if (globalScene.currentBattle.battleType === BattleType.WILD || !globalScene.currentBattle.trainer) {
    return;
  }
  const enemy = pokemon as EnemyPokemon;
  const summonIndex = globalScene.currentBattle.trainer.getNextSummonIndex(enemy.trainerSlot);
  return summonIndex >= 0 ? { player: false, fieldIndex: pokemon.getFieldIndex(), summonIndex } : undefined;
}

function spatialMagicQueuePair(holder: Pokemon, attacker: Pokemon): boolean {
  const holderPlan = spatialMagicSwitchPlan(holder);
  const attackerPlan = spatialMagicSwitchPlan(attacker);
  if (!holderPlan || !attackerPlan) {
    return false;
  }

  if (holderPlan.player) {
    globalScene.phaseManager.queueDeferred("SwitchPhase", SwitchType.SWITCH, holderPlan.fieldIndex, true, true);
  } else {
    globalScene.phaseManager.queueDeferred(
      "SwitchSummonPhase",
      SwitchType.SWITCH,
      holderPlan.fieldIndex,
      holderPlan.summonIndex,
      false,
      false,
    );
  }

  if (attackerPlan.player) {
    globalScene.phaseManager.queueDeferred("SwitchPhase", SwitchType.SWITCH, attackerPlan.fieldIndex, true, true);
  } else {
    globalScene.phaseManager.queueDeferred(
      "SwitchSummonPhase",
      SwitchType.SWITCH,
      attackerPlan.fieldIndex,
      attackerPlan.summonIndex,
      false,
      false,
    );
  }
  return true;
}

/**
 * Resolve Spatial Magic from both selected commands before any MovePhase starts.
 * Both replacements are validated before either switch is queued.
 */
export function spatialMagicResolveTurnCommands(): void {
  const commands = globalScene.currentBattle.turnCommands;
  const processed = new Set<number>();
  for (const holder of globalScene.getField(true)) {
    if (processed.has(holder.getBattlerIndex())) {
      continue;
    }
    const holderCommand = commands[holder.getBattlerIndex()];
    if (holderCommand?.skip || holderCommand?.command === Command.POKEMON) {
      continue;
    }
    for (const attacker of holder.getOpponents(true)) {
      const attackerCommand = commands[attacker.getBattlerIndex()];
      const moveId = attackerCommand?.move?.move;
      const targets = attackerCommand?.targets ?? attackerCommand?.move?.targets;
      const move = moveId === undefined ? undefined : allMoves[moveId];
      if (
        !attackerCommand
        || attackerCommand.skip
        || attackerCommand.command !== Command.FIGHT
        || !targets?.includes(holder.getBattlerIndex())
        || !move
        || !spatialMagicWouldSwitch(holder, attacker, move)
        || !spatialMagicQueuePair(holder, attacker)
      ) {
        continue;
      }
      if (holderCommand) {
        holderCommand.skip = true;
      }
      attackerCommand.skip = true;
      processed.add(holder.getBattlerIndex());
      processed.add(attacker.getBattlerIndex());
      break;
    }
  }
}

export function spatialMagicSwitchIfLethal(holder: Pokemon, attacker: Pokemon, move: Move): boolean {
  return spatialMagicWouldSwitch(holder, attacker, move) && spatialMagicQueuePair(holder, attacker);
}

export class StellarizePowerAbAttr extends MovePowerBoostAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: Parameters<MovePowerBoostAbAttr["canApply"]>[0]) => boolean) | undefined;

  /** Both arguments default to the original values: the Normal-move-against-special-form condition and x1.5. */
  constructor(
    condition: PokemonAttackCondition = (_user: Pokemon, target: Pokemon | null, move: Move) =>
      !!target
      && move.type === PokemonType.NORMAL
      && (target.isTerastallized || target.isMega() || /gmax|gigantamax/i.test(target.getFormKey())),
    powerMultiplier = 1.5,
  ) {
    super(condition, powerMultiplier);
  }

  /**
   * Tier B split (ability studio spec 3.1), original clause order: `guards` (clause 1, the constructor condition, a
   * replaceable library condition that sits here only to keep the order), then `gate` (clause 2: I am Stellar type).
   */
  override canApply(params: Parameters<MovePowerBoostAbAttr["canApply"]>[0]): boolean {
    return gatedCanApply<Parameters<MovePowerBoostAbAttr["canApply"]>[0]>(this, params);
  }

  public guards(params: Parameters<MovePowerBoostAbAttr["canApply"]>[0]): boolean {
    return super.canApply(params);
  }

  public gate(params: Parameters<MovePowerBoostAbAttr["canApply"]>[0]): boolean {
    return params.pokemon.getTypes(true, false).includes(PokemonType.STELLAR);
  }
}
export class StellarizeTypeAbAttr extends MoveTypeChangeAbAttr {
  /** Both arguments default to the original values: the Stellar type and the "Normal moves only" condition. */
  constructor(
    newType: PokemonType = PokemonType.STELLAR,
    condition: PokemonAttackCondition = (_user, _target, move) => move.type === PokemonType.NORMAL,
  ) {
    super(newType, condition);
  }
}
export class SleepingInAccuracyAbAttr extends SetMoveAccuracyAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: SetMoveAccuracyAbAttrParams) => boolean) | undefined;

  /** The accuracy used to be the literal 100 in the `super` call; it is now a constructor argument with that default. */
  constructor(accuracy = 100) {
    super([], accuracy);
  }

  /** Tier B split (ability studio spec 3.1): `canApply = guards && gate`. Both clauses are pure reads, no random draw. */
  override canApply(params: SetMoveAccuracyAbAttrParams): boolean {
    return gatedCanApply<SetMoveAccuracyAbAttrParams>(this, params);
  }

  /** The move does not already never miss (accuracy -1); this rule used to be the first clause of canApply and keeps its place. */
  public guards({ accuracy }: SetMoveAccuracyAbAttrParams): boolean {
    return accuracy.value !== -1;
  }

  /** The replaceable condition: the move can put its target to sleep (a sleep effect or the drowsy effect). */
  public gate({ move }: SetMoveAccuracyAbAttrParams): boolean {
    return isSleepInducingMove(move);
  }

  /** The parent's residual (accuracy below the set value) is not a rule of this class: it has none (merge captain, B05 x B17). */
  public override residual(): boolean {
    return true;
  }
}

export class SomniloquyPostTurnAbAttr extends PostTurnAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: AbAttrBaseParams) => boolean) | undefined;

  /** Every how many turns it acts (used to be the literal 2 in canApply) and the move it uses (used to be the literal Sleep Talk in apply); constructor arguments with those defaults. */
  private readonly everyTurns: number;
  private readonly moveId: MoveId;

  constructor(everyTurns = 2, moveId: MoveId = MoveId.SLEEP_TALK) {
    super();
    this.everyTurns = everyTurns;
    this.moveId = moveId;
  }

  /** Tier B split (ability studio spec 3.1): `canApply = guards && gate`. Every clause is a pure read, no random draw. */
  override canApply(params: AbAttrBaseParams): boolean {
    return gatedCanApply<AbAttrBaseParams>(this, params);
  }

  /** I am still standing (clause 1 of the old canApply). */
  public guards({ pokemon }: AbAttrBaseParams): boolean {
    return !pokemon.isFainted();
  }

  /** The replaceable condition, in the old order: I have been out for a turn or more, it is every Nth turn, and I have not already acted on this turn number. */
  public gate({ pokemon }: AbAttrBaseParams): boolean {
    const turn = pokemon.tempSummonData?.turnCount ?? 0;
    return (
      turn > 0 && turn % this.everyTurns === 0 && !pokemon.summonData.erAbilityProvenance.includes(`somniloquy:${turn}`)
    );
  }

  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (simulated) {
      return;
    }
    const turn = pokemon.tempSummonData?.turnCount ?? 0;
    pokemon.summonData.erAbilityProvenance.push(`somniloquy:${turn}`);
    const target = pokemon.getOpponents().find(opponent => !opponent.isFainted());
    if (!target) {
      return;
    }
    globalScene.phaseManager.unshiftNew(
      "MovePhase",
      pokemon,
      [target.getBattlerIndex()],
      scriptedPokemonMove(this.moveId),
      MoveUseMode.INDIRECT,
    );
  }
}

export function wireFakemonPitchAbility(builder: AbBuilder, id: number): void {
  switch (id) {
    case ER_DEADLY_SENTENCING_ABILITY_ID:
      builder.attr(
        AbilityStudioRuntimeCapabilityAbAttr,
        ABILITY_STUDIO_RUNTIME_CAPABILITIES.DEADLY_SENTENCING_SUPPRESSION,
        "Suppress other Pokemon that know a Dark-type move",
        "active-field-ability-suppression",
        "While active on the field",
      );
      break;
    case ER_BURN_FATIGUE_ABILITY_ID:
      builder.attr(
        AbilityStudioRuntimeCapabilityAbAttr,
        ABILITY_STUDIO_RUNTIME_CAPABILITIES.BURN_FATIGUE_ACTION_FAILURE,
        "Give burned Pokemon a one-in-three chance to fail their action",
        "before-burned-pokemon-acts",
        "Before a burned Pokemon acts",
      );
      builder.attr(
        AbilityStudioRuntimeCapabilityAbAttr,
        ABILITY_STUDIO_RUNTIME_CAPABILITIES.BURN_FATIGUE_DAMAGE,
        "Make burned Pokemon take 33% more damage",
        "burned-pokemon-damage-calculation",
        "When a burned Pokemon takes damage",
      );
      break;
    case ER_SPATIAL_MAGIC_ABILITY_ID:
      builder.attr(
        AbilityStudioRuntimeCapabilityAbAttr,
        ABILITY_STUDIO_RUNTIME_CAPABILITIES.SPATIAL_MAGIC_SWITCH,
        "Switch both Pokemon before a direct hit would knock out the holder",
        "before-lethal-direct-hit",
        "Before an opposing direct hit would knock out the holder",
      );
      break;
    case ER_STELLARIZE_ABILITY_ID:
      builder.attr(StellarizeTypeAbAttr);
      builder.attr(StabAddAbAttr, { targetType: PokemonType.STELLAR });
      builder.attr(StellarizePowerAbAttr);
      break;
    case ER_REAP_AND_SOW_ABILITY_ID:
      builder.attr(PostSummonTerrainChangeAbAttr, TerrainType.GRASSY);
      builder.attr(PostBiomeChangeTerrainChangeAbAttr, TerrainType.GRASSY);
      builder.attr(
        AbilityStudioRuntimeCapabilityAbAttr,
        ABILITY_STUDIO_RUNTIME_CAPABILITIES.REAP_AND_SOW_SUN,
        "Make abilities and moves benefit as though sun were active during Grassy Terrain",
        "grassy-terrain-sun-calculation",
        "While Grassy Terrain is active",
      );
      break;
    case ER_SERFDOM_ABILITY_ID:
      builder.attr(PostTurnRestoreBerryAbAttr, (pokemon: Pokemon) => (isReapAndSowSunActive(pokemon) ? 1 : 0.5));
      break;
    case ER_SLEEPING_IN_ABILITY_ID:
      builder.attr(SleepingInAccuracyAbAttr);
      builder.attr(
        AbilityStudioRuntimeCapabilityAbAttr,
        ABILITY_STUDIO_RUNTIME_CAPABILITIES.SLEEPING_IN_REPEAT_BLOCK,
        "Prevent using the same sleep-inducing move twice in a row",
        "before-sleep-move-selection",
        "Before selecting a sleep-inducing move",
      );
      builder.attr(
        AbilityStudioRuntimeCapabilityAbAttr,
        ABILITY_STUDIO_RUNTIME_CAPABILITIES.SLEEPING_IN_YAWN_STYLE,
        "Give sleep-inducing moves Yawn's delay and a one-turn sleep duration",
        "sleep-move-resolution",
        "When a sleep-inducing move resolves",
      );
      break;
    case ER_HONK_SHOO_ABILITY_ID:
      builder.attr(StatusEffectImmunityAbAttr, ...getNonVolatileStatusEffects());
      builder.attr(BattlerTagImmunityAbAttr, BattlerTagType.DROWSY);
      builder.attr(PassiveRecoveryAbAttr, {
        healFraction: 1 / 8,
        condition: { kind: "always" },
      });
      builder.attr(BadDreamsImmunityAbAttr);
      break;
    case ER_SOMNILOQUY_ABILITY_ID:
      builder.attr(SomniloquyPostTurnAbAttr);
      break;
    case ER_HYDROMANCY_ABILITY_ID:
      builder.attr(HydromancyEffectChanceAbAttr);
      break;
    case ER_BALLASTER_ABILITY_ID:
      builder.attr(BallasterResetAbAttr);
      builder.attr(BallasterAbAttr);
      break;
    case ER_BLIND_JUSTICE_ABILITY_ID:
      builder.attr(BlindJusticeAbAttr);
      break;
    case ER_FALSE_EQUIVALENCE_ABILITY_ID:
      builder.attr(PostSummonWonderRoomAbAttr);
      break;
    case ER_BRIBERY_ABILITY_ID:
      builder.attr(CounterAttackOnHitAbAttr, {
        moveId: MoveId.MAKE_IT_RAIN,
        power: 20,
        filter: { contactRequired: true },
      });
      break;
    case ER_PENTA_PUNCH_ABILITY_ID:
      builder.attr(PentaPunchMarkerAbAttr);
      builder.attr(PentaPunchFuryPowerAbAttr);
      builder.attr(
        ChangeMovePriorityAbAttr,
        (_pokemon: Pokemon, move: Move) => move.id === (ErMoveId.FIVE_STAR_FURY as unknown as MoveId),
        1,
      );
      builder.attr(CritStageBonusAbAttr, {
        bonus: 1,
        filter: { moveIds: [ErMoveId.FIVE_STAR_FURY as unknown as MoveId] },
      });
      break;
    case ER_STARCROSSED_ABILITY_ID:
      builder.attr(StarHitMultiplierAbAttr);
      builder.attr(StarHitPowerAbAttr);
      break;
    case ER_SPLASH_DAMAGE_ABILITY_ID:
      builder.attr(SplashDamageAbAttr);
      break;
    case ER_ASTRAL_PROJECT_ABILITY_ID:
      builder.attr(AstralProjectStarMarkerAbAttr);
      builder.attr(
        ReceivedMoveDamageMultiplierAbAttr,
        (_target: Pokemon, user: Pokemon, move: Move) =>
          [PokemonType.PSYCHIC, PokemonType.DARK].includes(user.getMoveType(move)),
        0.5,
      );
      break;
    case ER_PERPETUAL_MOTION_ABILITY_ID:
      builder.attr(PerpetualMotionTriggerAbAttr);
      builder.attr(PerpetualMotionPostTurnAbAttr);
      builder.attr(PerpetualMotionResolutionAbAttr);
      builder.attr(PerpetualMotionProgressAbAttr);
      builder.attr(PerpetualMotionPowerAbAttr);
      break;
    case ER_SNOWBALL_FIGHT_ABILITY_ID:
      builder.attr(CounterAttackOnHitAbAttr, {
        moveId: MoveId.ICE_BALL,
        power: 40,
        filter: { contactRequired: true },
      });
      break;
    case ER_PHOENIX_FOLIAGE_ABILITY_ID:
      builder.attr(StatusEffectImmunityAbAttr, StatusEffect.PARALYSIS);
      builder.attr(PhoenixFoliageUseFormChangeAbAttr);
      builder.attr(PhoenixFoliageHitFormChangeAbAttr);
      break;
    case ER_PHOTOVOLTAIC_ABILITY_ID:
      builder.attr(PhotovoltaicTypeAbAttr);
      break;
    case ER_MOXIBUSTION_ABILITY_ID:
      builder.attr(MoxibustionAbAttr);
      break;
    case ER_HEAD_FIRST_ABILITY_ID:
      builder.attr(FirstFlaggedMovePriorityAbAttr, MoveFlags.RECKLESS_MOVE);
      builder.attr(ConsumeFirstFlaggedMovePriorityAbAttr, MoveFlags.RECKLESS_MOVE, true);
      break;
    case ER_CONFECTIOUS_ABILITY_ID:
      builder.attr(ConfectiousEntryAbAttr);
      builder.attr(ConfectiousAttackAbAttr);
      builder.attr(ConfectiousDefendAbAttr);
      break;
    case ER_IRRADIATED_FIST_ABILITY_ID:
      builder.attr(IrradiatedFistAbAttr);
      break;
    case ER_ELECTROMANCY_ABILITY_ID:
      builder.attr(ElectromancyEffectChanceAbAttr);
      break;
    case ER_HIJACK_ABILITY_ID:
      builder.attr(HijackAbAttr);
      break;
    case ER_CYBERKINETIC_ABILITY_ID:
      builder.attr(CyberkineticAbAttr);
      break;
    case ER_DOGGED_JAW_ABILITY_ID:
      builder.attr(HitMultiplierAbAttr, { extraStrikes: 1, filter: { flag: MoveFlags.BITING_MOVE } });
      builder.attr(HitMultiplierPowerAbAttr, { multiplier: 0.7, filter: { flag: MoveFlags.BITING_MOVE } });
      break;
    case ER_ELECTRIFIED_ABILITY_ID:
      builder.attr(
        ReceivedMoveDamageMultiplierAbAttr,
        (target: Pokemon, user: Pokemon, move: Move) =>
          !move.doesFlagEffectApply({ flag: MoveFlags.MAKES_CONTACT, user, target }),
        0.5,
      );
      builder.attr(
        ReceivedMoveDamageMultiplierAbAttr,
        (_target: Pokemon, user: Pokemon, move: Move) => user.getMoveType(move) === PokemonType.ELECTRIC,
        2,
      );
      break;
    case ER_POWER_GRINDER_ABILITY_ID:
      builder.attr(
        MovePowerBoostAbAttr,
        (_user: Pokemon, target: Pokemon | null) => !!target && target.isOfType(PokemonType.STEEL),
        1.5,
      );
      builder.attr(
        ReceivedMoveDamageMultiplierAbAttr,
        (_target: Pokemon, user: Pokemon) => user.isOfType(PokemonType.STEEL),
        0.5,
      );
      break;
    case ER_AUGUR_ABILITY_ID:
      builder.attr(StatDebuffOnFlagAttackAbAttr, { flag: MoveFlags.DRILL_BASED, stat: Stat.DEF, stages: -1 });
      break;
    case ER_SPLIT_MIND_ABILITY_ID:
      builder.attr(PostSummonScreensAbAttr);
      break;
    case ER_EULOGY_ABILITY_ID:
      builder.attr(EulogyAbAttr);
      break;
    case ER_ORACLE_ABILITY_ID:
      builder.attr(PostSummonScriptedMoveAbAttr, { moveId: MoveId.FUTURE_SIGHT });
      builder.attr(OracleEntryAbAttr);
      builder.attr(OracleGuardTickAbAttr);
      builder.attr(ReceivedMoveDamageMultiplierAbAttr, (target: Pokemon) => oracleGuardActive(target), 0.5);
      break;
    case ER_PROPHETIC_ABILITY_ID:
      builder.attr(PropheticAbAttr);
      break;
    case ER_SOUTHERN_CROSS_PUNCH_ABILITY_ID:
      builder.attr(SouthernCrossPunchAbAttr);
      break;
    case ER_BITTER_DRILL_ABILITY_ID:
      builder.attr(BitterDrillAbAttr);
      builder.attr(BitterDrillDamageAbAttr);
      break;
    case ER_THIRD_EYE_ABILITY_ID:
      builder.attr(ThirdEyeAbAttr);
      break;
    case ER_METALLOSIS_ABILITY_ID:
      builder.attr(CritDamageMultiplierAbAttr, { multiplier: 1.5 });
      builder.attr(MetallosisPoisonAbAttr);
      break;
    case ER_CONTAMINATED_ABILITY_ID:
      builder.attr(ContaminatedHitMultiplierAbAttr);
      builder.attr(HitMultiplierPowerAbAttr, { multiplier: 0.25, extraStrikesOnly: true });
      break;
    case ER_DECAY_ABILITY_ID:
      builder.attr(DecayEntryAbAttr);
      builder.attr(DecayRestoreAbAttr);
      builder.attr(BlockStatusDamageAbAttr, StatusEffect.POISON, StatusEffect.TOXIC);
      break;
    case ER_MIRACLE_BLADE_ABILITY_ID:
      builder.attr(MiracleBladeTypeChartAbAttr);
      break;
    case ER_SPIRITUAL_SABER_ABILITY_ID:
      builder.attr(SpiritualSaberNoContactAbAttr);
      break;
    case ER_SLABS_CURSE_ABILITY_ID:
      builder.attr(SlabsCurseAbAttr);
      builder.bypassFaint();
      break;
    case ER_BOOBY_TRAP_ABILITY_ID:
      builder.attr(BoobyTrapAbAttr);
      builder.attr(BoobyTrapItemLostAbAttr);
      break;
    case ER_MANIFEST_ABILITY_ID:
      builder.attr(ManifestContactAbAttr);
      break;
    case ER_OFUDA_ABILITY_ID:
      builder.attr(OfudaAbAttr);
      break;
    case ER_LOW_TIDE_ABILITY_ID:
      builder.attr(RedirectTypeMoveAbAttr, PokemonType.WATER);
      builder.attr(TypeImmunityAbAttr, PokemonType.WATER);
      builder.attr(LowTideWaterSurfAbAttr);
      break;
    case ER_SEA_SPECTER_ABILITY_ID:
      builder.attr(SeaSpecterAbAttr);
      break;
    case ER_MOONARCH_ABILITY_ID:
      break;
    case ER_CELESTIAL_JELLY_ABILITY_ID:
      builder.attr(CelestialJellyAbAttr);
      break;
  }
}

/** Prophetic chooses the stronger effective Future Sight or Doom Desire attack. */
export class PropheticAbAttr extends PostSummonAbAttr {
  /** The attacks to choose from when the delayed attack lands; the first one is the named source move. */
  public readonly moves: MoveId[];
  /** Turns until the delayed attack lands. */
  public readonly turns: number;

  constructor(moves: MoveId[] = [MoveId.FUTURE_SIGHT, MoveId.DOOM_DESIRE], turns = 3) {
    super();
    this.moves = moves;
    this.turns = turns;
  }

  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (simulated) {
      return;
    }
    const target = pokemon.getOpponents().find(opponent => !opponent.isFainted());
    if (
      !target
      || !globalScene.arena.positionalTagManager.canAddTag(PositionalTagType.DELAYED_ATTACK, target.getBattlerIndex())
    ) {
      return;
    }
    globalScene.arena.positionalTagManager.addTag({
      tagType: PositionalTagType.DELAYED_ATTACK,
      sourceId: pokemon.id,
      targetIndex: target.getBattlerIndex(),
      sourceMove: this.moves[0] ?? MoveId.FUTURE_SIGHT,
      sourceMoves: [...this.moves],
      turnCount: this.turns,
    });
  }
}

/** Southern Cross Punch rotates queued opposing targets one active slot right. */
export class SouthernCrossPunchAbAttr extends PostAttackAbAttr {
  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1), in the ORIGINAL clause order: `guards`, `gate`, `residual`. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /** Clauses 1 to 3: a real, damaging hit (not a preview, damage dealt, not blocked). Not editable. */
  public guards({ damage, hitResult, simulated }: PostMoveInteractionAbAttrParams): boolean {
    return !simulated && damage > 0 && hitResult < HitResult.NO_EFFECT;
  }

  /** Clause 4, the replaceable condition: the move is a punching move (its own flag, not an injected one). */
  public gate({ move }: PostMoveInteractionAbAttrParams): boolean {
    return move.hasFlag(MoveFlags.PUNCHING_MOVE);
  }

  /** Clause 5: the holder still has this attr on an active ability. */
  public residual({ pokemon }: PostMoveInteractionAbAttrParams): boolean {
    return pokemon.getAllActiveAbilityAttrs().some(attr => attr instanceof SouthernCrossPunchAbAttr);
  }

  override apply({ pokemon, simulated }: PostMoveInteractionAbAttrParams): void {
    if (!simulated) {
      rotateSouthernCrossPunchTargets(pokemon);
    }
  }
}

export function rotateSouthernCrossPunchTargets(pokemon: Pokemon): void {
  const battle = globalScene.currentBattle;
  if (!battle) {
    return;
  }
  const opponents = pokemon.getOpponents().filter(opponent => opponent.isActive(true));
  if (opponents.length < 2) {
    return;
  }
  const opponentIndices = opponents.map(opponent => opponent.getBattlerIndex());
  const nextIndex = new Map(
    opponentIndices.map((index, i) => [index, opponentIndices[(i + 1) % opponentIndices.length]]),
  );
  for (const command of Object.values(battle.turnCommands)) {
    const targets = command?.targets ?? command?.move?.targets;
    if (!targets) {
      continue;
    }
    for (let i = 0; i < targets.length; i++) {
      targets[i] = nextIndex.get(targets[i]) ?? targets[i];
    }
    command.targets = targets;
    if (command.move) {
      command.move.targets = targets;
    }
  }
}

/** Bitter Drill lays persistent grounded entry bits after a successful drill hit. */
export class BitterDrillAbAttr extends PostAttackAbAttr {
  /** The field effect laid after the hit (Drill Bits for the shipped ability). */
  public readonly tag: ArenaTagType;
  /** Which side gets it, seen from the holder. */
  public readonly side: "holder-side" | "opposing-side" | "both";
  /** Turns it lasts; 0 means until removed. */
  public readonly duration: number;

  constructor(
    tag: ArenaTagType = ArenaTagType.ER_DRILL_BITS,
    side: "holder-side" | "opposing-side" | "both" = "opposing-side",
    duration = 0,
  ) {
    super();
    this.tag = tag;
    this.side = side;
    this.duration = duration;
  }

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1), in the ORIGINAL clause order: `guards`, then `gate`. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /** Clauses 1 to 3: a real, damaging hit (not a preview, damage dealt, not blocked). Not editable. */
  public guards({ damage, hitResult, simulated }: PostMoveInteractionAbAttrParams): boolean {
    return !simulated && damage > 0 && hitResult < HitResult.NO_EFFECT;
  }

  /** Clause 4, the replaceable condition: the move is a drill move (its own flag, not an injected one). */
  public gate({ move }: PostMoveInteractionAbAttrParams): boolean {
    return move.hasFlag(MoveFlags.DRILL_BASED);
  }

  override apply({ pokemon, move, simulated }: PostMoveInteractionAbAttrParams): void {
    if (!simulated) {
      globalScene.arena.addTag(
        this.tag,
        this.duration,
        move.id,
        pokemon.id,
        this.side === "both"
          ? ArenaTagSide.BOTH
          : (this.side === "opposing-side") === pokemon.isPlayer()
            ? ArenaTagSide.ENEMY
            : ArenaTagSide.PLAYER,
      );
    }
  }
}

export class BitterDrillDamageAbAttr extends VariableMovePowerAbAttr {
  /** Power multiplier against an Embedded foe (2 = doubled). */
  public readonly multiplier: number;

  constructor(multiplier = 2) {
    super();
    this.multiplier = multiplier;
  }

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PreAttackModifyPowerAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1): the whole rule is the replaceable {@linkcode gate}; no guards, no residual. */
  override canApply(params: PreAttackModifyPowerAbAttrParams): boolean {
    return gatedCanApply<PreAttackModifyPowerAbAttrParams>(this, params);
  }

  /** The replaceable condition, in the original order: a drill move (its own flag), against an Embedded target. */
  public gate({ opponent, move }: PreAttackModifyPowerAbAttrParams): boolean {
    return move.hasFlag(MoveFlags.DRILL_BASED) && opponent.getTag(BattlerTagType.ER_EMBEDDED) !== undefined;
  }

  override apply({ power }: PreAttackModifyPowerAbAttrParams): void {
    power.value *= this.multiplier;
  }
}

export class PostSummonWonderRoomAbAttr extends PostSummonAbAttr {
  /** How many turns the room lasts (the former literal 5). */
  private readonly roomTurns: number;

  /** Ability studio (Tier A): the former literal `5` is now a constructor argument whose default equals the old value. */
  constructor(roomTurns = 5) {
    super();
    this.roomTurns = roomTurns;
  }

  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (!simulated) {
      globalScene.arena.addTag(
        ArenaTagType.WONDER_ROOM,
        this.roomTurns,
        MoveId.WONDER_ROOM,
        pokemon.id,
        ArenaTagSide.BOTH,
      );
    }
  }
}

export class PostSummonScreensAbAttr extends PostSummonAbAttr {
  /** How many turns both screens last; it used to be the literal 3 in `apply`, now a constructor argument with that default. */
  private readonly turns: number;

  constructor(turns = 3) {
    super();
    this.turns = turns;
  }

  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (simulated) {
      return;
    }
    const side = pokemon.isPlayer() ? ArenaTagSide.PLAYER : ArenaTagSide.ENEMY;
    globalScene.arena.addTag(ArenaTagType.REFLECT, this.turns, MoveId.REFLECT, pokemon.id, side);
    globalScene.arena.addTag(ArenaTagType.LIGHT_SCREEN, this.turns, MoveId.LIGHT_SCREEN, pokemon.id, side);
  }
}

/** What the type-chart rewrite gate of {@linkcode MiracleBladeTypeChartAbAttr} reads. */
export interface MiracleBladeGateParams {
  readonly move: Move;
  readonly defenderTypes: readonly PokemonType[];
  readonly user?: Pokemon | null | undefined;
}

/** Miracle Blade rewrites the Dark contribution for any Keen Edge move. */
export class MiracleBladeTypeChartAbAttr extends AbAttr {
  /** The move property that triggers the rewrite (Keen Edge, the slicing flag). */
  public readonly flag: MoveFlags;
  /** The defending type whose matchup is rewritten. */
  public readonly defenderType: PokemonType;
  /** The effectiveness that replaces the natural matchup against that type (2 = super effective). */
  public readonly factor: number;

  constructor(flag: MoveFlags = MoveFlags.SLICING_MOVE, defenderType: PokemonType = PokemonType.DARK, factor = 2) {
    super(false);
    this.flag = flag;
    this.defenderType = defenderType;
    this.factor = factor;
  }

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: MiracleBladeGateParams) => boolean) | undefined;

  /** The replaceable condition, in the original order: the move has the property, and the defender has the type. */
  public gate({ move, defenderTypes, user }: MiracleBladeGateParams): boolean {
    const slicing =
      user === undefined || user === null
        ? move.hasFlag(this.flag)
        : move.doesFlagEffectApply({ flag: this.flag, user });
    return slicing && defenderTypes.includes(this.defenderType);
  }

  fire(
    move: Move,
    defenderTypes: readonly PokemonType[],
    multi: NumberHolder,
    moveType?: PokemonType,
    user?: Pokemon | null,
    weightOf: (type: PokemonType) => number = () => 1,
  ): void {
    if (!gatedCanApply<MiracleBladeGateParams>(this, { move, defenderTypes, user })) {
      return;
    }
    if (moveType === undefined) {
      multi.value = this.factor;
      return;
    }
    const natural = getTypeDamageMultiplier(moveType, this.defenderType);
    if (natural === 0) {
      let rest = 1;
      let consumed = false;
      for (const defenderType of defenderTypes) {
        if (!consumed && defenderType === this.defenderType) {
          consumed = true;
          continue;
        }
        rest *= getTypeDamageMultiplier(moveType, defenderType) ** weightOf(defenderType);
      }
      multi.value = rest * this.factor ** weightOf(this.defenderType);
      return;
    }
    // A Fusion Builder doubled type counts twice: both the natural factor and its replacement.
    const weight = weightOf(this.defenderType);
    multi.value = (multi.value / natural ** weight) * this.factor ** weight;
  }
}

/** Spiritual Saber makes only Keen Edge moves non-contact. */
export class SpiritualSaberNoContactAbAttr extends AbAttr {
  constructor() {
    super(false);
  }
}

/** Marker consumed by Move.doesFlagEffectApply for Manifest's contact rewrite. */
export class ManifestContactAbAttr extends AbAttr {
  constructor() {
    super(false);
  }

  forcesContact(): boolean {
    return true;
  }
}

/** Slab's Curse applies a persistent PP-drain curse after a direct KO. */
export class SlabsCurseAbAttr extends PostFaintAbAttr {
  /** PP each of the foe's moves loses every turn (the curse's strength). */
  public readonly ppLoss: number;
  /** PP each of the foe's adjacent allies' moves loses every turn. */
  public readonly allyPpLoss: number;

  constructor(ppLoss = 2, allyPpLoss = 1) {
    super();
    this.ppLoss = ppLoss;
    this.allyPpLoss = allyPpLoss;
  }

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostFaintAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1), in the ORIGINAL clause order: `guards`, then `gate`. */
  override canApply(params: PostFaintAbAttrParams): boolean {
    return gatedCanApply<PostFaintAbAttrParams>(this, params);
  }

  /** Clauses 1 and 2: a different Pokemon made me faint. Not editable. */
  public guards({ pokemon, attacker }: PostFaintAbAttrParams): boolean {
    return attacker !== undefined && attacker !== pokemon;
  }

  /** Clauses 3 to 5, the replaceable condition: the culprit is a foe, and the faint came from a damaging move. */
  public gate({ pokemon, attacker, move }: PostFaintAbAttrParams): boolean {
    return (
      attacker !== undefined
      && attacker.isPlayer() !== pokemon.isPlayer()
      && move !== undefined
      && move.category !== MoveCategory.STATUS
    );
  }

  override apply({ pokemon, attacker, simulated }: PostFaintAbAttrParams): void {
    if (simulated || attacker === undefined) {
      return;
    }
    attacker.addTag(BattlerTagType.ER_SLAB_CURSE, this.ppLoss, MoveId.CURSE, pokemon.id);
    for (const ally of attacker.getAdjacentAllies().filter(candidate => !candidate.isFainted())) {
      ally.addTag(BattlerTagType.ER_SLAB_CURSE, this.allyPpLoss, MoveId.CURSE, pokemon.id);
    }
  }
}

/** Booby Trap's once-per-entry first-direct-attacker curse. */
export class BoobyTrapAbAttr extends PostDefendAbAttr {
  /** The lingering effect laid on the first direct attacker (Curse for the shipped ability). */
  public readonly tag: BattlerTagType;

  constructor(tag: BattlerTagType = BattlerTagType.CURSED) {
    super();
    this.tag = tag;
  }

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1), in the ORIGINAL clause order: `guards`, `gate`, `residual`. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /** Clauses 1 to 3: a real hit (not a preview, damage dealt, not blocked). Not editable. */
  public guards({ hitResult, damage, simulated }: PostMoveInteractionAbAttrParams): boolean {
    return !simulated && damage > 0 && hitResult < HitResult.NO_EFFECT;
  }

  /** Clauses 4 to 6, the replaceable condition: a damaging move from a foe (clause 5 is implied by clause 6). */
  public gate({ pokemon, opponent, move }: PostMoveInteractionAbAttrParams): boolean {
    return move.category !== MoveCategory.STATUS && opponent !== pokemon && opponent.isPlayer() !== pokemon.isPlayer();
  }

  /** Clauses 7 and 8: the attacker can take the effect, and this entry's one trap is not already spent. */
  public residual({ pokemon, opponent }: PostMoveInteractionAbAttrParams): boolean {
    return opponent.canAddTag(this.tag) && !hasSummonAbilityProvenance(pokemon, "booby-trap:entry");
  }

  override apply({ pokemon, opponent, move, simulated }: PostMoveInteractionAbAttrParams): void {
    if (simulated || !claimSummonAbilityProvenance(pokemon, "booby-trap:entry")) {
      return;
    }
    opponent.addTag(this.tag, 0, move.id, pokemon.id);
    pokemon.summonData.erAbilityProvenance.push(`booby-trap:${opponent.id}`);
  }
}
export class BoobyTrapItemLostAbAttr extends PostItemLostAbAttr {
  /** The lingering effect laid on whoever took or knocked off the item (Curse for the shipped ability). */
  public readonly tag: BattlerTagType;

  constructor(tag: BattlerTagType = BattlerTagType.CURSED) {
    super();
    this.tag = tag;
  }

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostItemLostAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1), in the ORIGINAL clause order: `guards`, then `gate`. */
  override canApply(params: Exact<Parameters<this["apply"]>[0]>): boolean {
    return gatedCanApply<PostItemLostAbAttrParams>(this, params);
  }

  /** Clauses 1 and 2: not a preview, and somebody else caused the loss. Not editable. */
  public guards(params: PostItemLostAbAttrParams): boolean {
    return !params.simulated && params.opponent !== undefined;
  }

  /** Clauses 3 and 4, the replaceable condition: the one who caused it is a foe. */
  public gate(params: PostItemLostAbAttrParams): boolean {
    return (
      params.opponent !== undefined
      && params.opponent !== params.pokemon
      && params.opponent.isPlayer() !== params.pokemon.isPlayer()
    );
  }

  override apply(params: PostItemLostAbAttrParams): void {
    // The foe test that used to be repeated here is the gate; the engine always asks canApply first.
    if (!params.simulated && params.opponent !== undefined) {
      params.opponent.addTag(this.tag, 0, MoveId.NONE, params.pokemon.id);
      params.pokemon.summonData.erAbilityProvenance.push(`booby-trap:${params.opponent.id}`);
    }
  }
}

/** Ofuda curses any attacker with a 30% defensive proc, contact-independent. */
export class OfudaAbAttr extends PostDefendAbAttr {
  /** Chance (percent) that a move against the holder lays the effect on its user. */
  public readonly chance: number;
  /** The lingering effect laid on the attacker (Curse for the shipped ability). */
  public readonly tag: BattlerTagType;

  constructor(chance = 30, tag: BattlerTagType = BattlerTagType.CURSED) {
    super();
    this.chance = chance;
    this.tag = tag;
  }

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1), in the ORIGINAL clause order: `guards`, `gate`, `residual`. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /** Clauses 1 to 3: not a preview, a real hit, and not the holder hitting itself. Not editable. */
  public guards({ pokemon, opponent, hitResult, simulated }: PostMoveInteractionAbAttrParams): boolean {
    return !simulated && hitResult < HitResult.NO_EFFECT && opponent !== pokemon;
  }

  /** Clause 4, the replaceable condition and the ONLY random draw: the chance roll (it sits before clause 5). */
  public gate({ pokemon }: PostMoveInteractionAbAttrParams): boolean {
    return pokemon.randBattleSeedInt(100) < this.chance;
  }

  /** Clause 5: the attacker can take the effect (asked only after the roll passed). */
  public residual({ opponent }: PostMoveInteractionAbAttrParams): boolean {
    return opponent.canAddTag(this.tag);
  }

  override apply({ pokemon, opponent, move, simulated }: PostMoveInteractionAbAttrParams): void {
    if (!simulated) {
      opponent.addTag(this.tag, 0, move.id, pokemon.id);
    }
  }
}

/** Low Tide draws in Water moves, absorbs them, and answers with 50 BP Surf. */
export class LowTideWaterSurfAbAttr extends PostDefendAbAttr {
  /** The move used as the answer (Surf for the shipped ability). */
  public readonly moveId: MoveId;
  /** The power that move is used with (50 for the shipped ability). */
  public readonly power: number;

  constructor(moveId: MoveId = MoveId.SURF, power = 50) {
    super();
    this.moveId = moveId;
    this.power = power;
  }

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1), in the ORIGINAL clause order: `guards`, then `gate`. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /** Clause 1: not a preview. Not editable. */
  public guards({ simulated }: PostMoveInteractionAbAttrParams): boolean {
    return !simulated;
  }

  /** Clauses 2 and 3, the replaceable condition: the move deals damage, and its type (after ability changes) is Water. */
  public gate({ opponent, move }: PostMoveInteractionAbAttrParams): boolean {
    return move.category !== MoveCategory.STATUS && opponent.getMoveType(move) === PokemonType.WATER;
  }

  override apply({ pokemon, simulated }: PostMoveInteractionAbAttrParams): void {
    if (simulated) {
      return;
    }
    const targets = getMoveTargets(pokemon, this.moveId).targets;
    if (targets.length > 0) {
      globalScene.phaseManager.unshiftNew(
        "MovePhase",
        pokemon,
        targets,
        scriptedPokemonMove(this.moveId, this.power),
        MoveUseMode.INDIRECT,
      );
    }
  }
}

/** Sea Specter lets Ghost and Water move families trigger one another. */
export class SeaSpecterAbAttr extends AbAttr {
  /** The first of the two types that trigger one another (Ghost for the shipped ability). */
  public readonly firstType: PokemonType;
  /** The second of the two types that trigger one another (Water for the shipped ability). */
  public readonly secondType: PokemonType;

  constructor(firstType: PokemonType = PokemonType.GHOST, secondType: PokemonType = PokemonType.WATER) {
    super(false);
    this.firstType = firstType;
    this.secondType = secondType;
  }

  getTriggeredMoveTypes(move: Move): readonly PokemonType[] {
    if (move.type === this.firstType) {
      return [this.firstType, this.secondType];
    }
    if (move.type === this.secondType) {
      return [this.secondType, this.firstType];
    }
    return [move.type];
  }
}

/** Celestial Jelly's once-per-battle Misty Terrain OR unsuppressed Rain revival. */
const CELESTIAL_JELLY_USED = "celestial-jelly:spent";
export class CelestialJellyAbAttr extends PreDefendFullHpEndureAbAttr {
  /** Share of max HP left after the saved hit (a quarter for the shipped ability). */
  public readonly hpFraction: number;

  constructor(hpFraction = 0.25) {
    super();
    this.hpFraction = hpFraction;
  }

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PreDefendModifyDamageAbAttrParams) => boolean) | undefined;

  /** Tier B split (ability studio spec 3.1), in the ORIGINAL clause order: `guards`, then `gate`. */
  override canApply(params: PreDefendModifyDamageAbAttrParams): boolean {
    return gatedCanApply<PreDefendModifyDamageAbAttrParams>(this, params);
  }

  /** Clauses 1 to 3: not already used this battle, more than 1 max HP, and the hit would knock me out. Not editable. */
  public guards({ pokemon, damage }: PreDefendModifyDamageAbAttrParams): boolean {
    return !(
      pokemon.battleData.erAbilityProvenance.includes(CELESTIAL_JELLY_USED)
      || pokemon.getMaxHp() <= 1
      || damage.value < pokemon.hp
    );
  }

  /** Clauses 4 to 6, the replaceable condition: Misty Terrain, or Rain (or Heavy Rain) that is not negated. */
  public gate(_params: PreDefendModifyDamageAbAttrParams): boolean {
    const misty = globalScene.arena.terrain?.terrainType === TerrainType.MISTY;
    const weather = globalScene.arena.weather;
    const rain =
      weather !== null
      && !weather.isEffectSuppressed()
      && (weather.weatherType === WeatherType.RAIN || weather.weatherType === WeatherType.HEAVY_RAIN);
    return misty || rain;
  }

  override apply({ pokemon, damage, simulated }: PreDefendModifyDamageAbAttrParams): void {
    const targetHp = Math.max(1, Math.floor(pokemon.getMaxHp() * this.hpFraction));
    damage.value = Math.max(0, pokemon.hp - targetHp);
    if (simulated) {
      return;
    }
    pokemon.battleData.erAbilityProvenance.push(CELESTIAL_JELLY_USED);
    pokemon.resetStatus(true, false, false, false);
    pokemon.updateInfo();
  }
}

/** Booby Trap healing is keyed to the holder's active, summon-local marker. */
export function applyBoobyTrapHealing(
  target: Pokemon,
  damage: number,
  field: readonly Pokemon[] = globalScene.getField(),
): void {
  if (damage <= 0) {
    return;
  }
  const source = field.find(
    pokemon =>
      pokemon != null
      && pokemon !== target
      && pokemon.isActive(true)
      && pokemon.getAllActiveAbilityAttrs().some(attr => attr instanceof BoobyTrapAbAttr)
      && pokemon.summonData.erAbilityProvenance.includes(`booby-trap:${target.id}`),
  );
  source?.heal(Math.floor(damage / 2));
}
