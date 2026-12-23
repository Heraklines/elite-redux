/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { allMoves } from "#data/data-lists";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveCategory } from "#enums/move-category";
import { MoveEffectTrigger } from "#enums/move-effect-trigger";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import { PokeballType } from "#enums/pokeball";
import type { PokemonType } from "#enums/pokemon-type";
import { type BattleStat, Stat } from "#enums/stat";
import type { Pokemon } from "#field/pokemon";
import {
  IncrementMovePriorityAttr,
  MissEffectAttr,
  type Move,
  MoveEffectAttr,
  MoveTypeChartOverrideAttr,
  PreMoveMessageAttr,
  VariableAccuracyAttr,
  VariableMoveCategoryAttr,
  VariableMoveTypeAttr,
  VariablePowerAttr,
} from "#moves/move";
import { PokemonMove } from "#moves/pokemon-move";
import type { NumberHolder } from "#utils/common";
import {
  compileConditionList,
  moveIdOf,
  resolvePokemonType as resolveAnyPokemonType,
} from "../ability-studio/vocabulary/evaluate/conditions";
import { type CompiledEffect, compileEffect } from "../ability-studio/vocabulary/evaluate/effects";
import type { Condition, Frame } from "../ability-studio/vocabulary/evaluate/frame";
import { guardsPass } from "../ability-studio/vocabulary/evaluate/guards";
import { applyMoveAuraToPokemon, applyMoveAuraToSide } from "./move-aura-hook";
import type { MoveAbilityHookSpec, MoveAuraSpec, MoveItemHookSpec, MoveTypeName } from "./move-blueprint";
import { moveEnumId, snakeName } from "./validate-move";

function resolvePokemonType(name: string | undefined): PokemonType | undefined {
  if (!name) {
    return;
  }
  return resolveAnyPokemonType(name);
}

function buildMoveFrame(user: Pokemon, target: Pokemon | null | undefined, move: Move, simulated = false): Frame {
  return {
    holder: user,
    other: target ?? undefined,
    move,
    moveUser: user,
    simulated,
    commits: [],
    counts: [],
  };
}

function flushFrameWrites(frame: Frame, passed: boolean): void {
  if (frame.counts) {
    for (const fn of frame.counts) {
      fn();
    }
  }
  if (passed && frame.commits) {
    for (const fn of frame.commits) {
      fn();
    }
  }
}

function rollChance(user: Pokemon, chance: number | undefined): boolean {
  const c = chance ?? 100;
  if (c >= 100) {
    return true;
  }
  if (c <= 0) {
    return false;
  }
  return user.randBattleSeedInt(100) < c;
}

function wasLastMoveCrit(user: Pokemon, target: Pokemon | null | undefined): boolean {
  // attacksReceived is newest-first
  const last = target?.turnData?.attacksReceived?.[0];
  return Boolean(last && last.sourceId === user.id && last.critical);
}

/**
 * Trigger for an effect. Anything that has to see its target runs at POST_APPLY, because POST_TARGET passes none.
 * @param when - The authored moment (`before-use`, `on-hit`, `on-crit`, `on-ko`)
 * @param onTarget - Whether the effect lands on the move's target
 */
function effectTiming(when: string, onTarget: boolean): { trigger: MoveEffectTrigger; lastHitOnly?: boolean } {
  if (when === "before-use") {
    return { trigger: MoveEffectTrigger.PRE_APPLY, lastHitOnly: true };
  }
  // A crit or KO can happen on any strike or target, not just the last one.
  if (when === "on-crit" || when === "on-ko") {
    return { trigger: MoveEffectTrigger.POST_APPLY };
  }
  return { trigger: onTarget ? MoveEffectTrigger.POST_APPLY : MoveEffectTrigger.POST_TARGET, lastHitOnly: true };
}

/** Lets `run` succeed once per move use, however many strikes or targets the move has. */
function oncePerMove(user: Pokemon, key: object, run: () => boolean): boolean {
  if (user.turnData?.moveStudioFired?.has(key)) {
    return false;
  }
  const ran = run();
  if (ran && user.turnData) {
    (user.turnData.moveStudioFired ??= new Set()).add(key);
  }
  return ran;
}

// =============================================================================
// Layer 1 Custom Native Attrs (Generic Type Effectiveness & Match User Type)
// =============================================================================

export class MoveStudioTypeEffectivenessAttr extends MoveTypeChartOverrideAttr {
  public readonly vsType: PokemonType;
  public readonly multiplier: number;

  constructor(vsType: PokemonType, multiplier = 2) {
    super();
    this.vsType = vsType;
    this.multiplier = multiplier;
  }

  public override apply(
    _user: Pokemon,
    _target: Pokemon,
    _move: Move,
    args: [multiplier: NumberHolder, types: readonly PokemonType[], moveType: PokemonType],
  ): boolean {
    const [multHolder, types] = args;
    if (!types.includes(this.vsType)) {
      return false;
    }
    // Replace the standard contribution of vsType cleanly (or force super-effective if immune/resisted)
    if (multHolder.value === 0) {
      multHolder.value = this.multiplier;
    } else {
      multHolder.value = Math.max(multHolder.value, this.multiplier);
    }
    return true;
  }
}

export class MoveStudioMatchUserTypeAttr extends VariableMoveTypeAttr {
  private readonly slot: "PRIMARY" | "SECONDARY";

  constructor(slot: "PRIMARY" | "SECONDARY" = "PRIMARY") {
    super();
    this.slot = slot;
  }

  override apply(user: Pokemon, _target: Pokemon, _move: Move, args: any[]): boolean {
    const typeHolder = args[0] as NumberHolder;
    const types = user.getTypes(true, false);
    if (types.length === 0) {
      return false;
    }
    typeHolder.value = this.slot === "SECONDARY" && types[1] !== undefined ? types[1] : types[0];
    return true;
  }
}

/** Automatically selects Physical when user's Attack exceeds Sp. Atk, else Special. */
export class MoveStudioAdaptiveCategoryAttr extends VariableMoveCategoryAttr {
  override apply(user: Pokemon, target: Pokemon, move: Move, args: any[]): boolean {
    const category = args[0] as NumberHolder;
    const atk = user.getEffectiveStat(Stat.ATK, target, move);
    const spatk = user.getEffectiveStat(Stat.SPATK, target, move);
    category.value = atk > spatk ? MoveCategory.PHYSICAL : MoveCategory.SPECIAL;
    return true;
  }
}

/** Fires an automatic bonus scripted follow-up move after this move hits (guarded against infinite recursion). */
export class MoveStudioFollowupMoveAttr extends MoveEffectAttr {
  private readonly moveRef: string;
  private readonly triggerChance: number;

  constructor(moveRef: string | number, triggerChance = 100) {
    super(false, { trigger: MoveEffectTrigger.POST_APPLY, lastHitOnly: true });
    this.moveRef = String(moveRef || "SWIFT").trim();
    this.triggerChance = Math.max(1, Math.min(100, Math.round(triggerChance)));
  }

  /** Looked up on use, so it can name a custom move that is registered after this one. */
  private followupMoveId(): MoveId {
    if (/^\d+$/.test(this.moveRef) && Number(this.moveRef) > 0) {
      const typed = Number(this.moveRef) as MoveId;
      // The move may have been deleted since; using it would freeze the battle.
      return allMoves[typed] ? typed : MoveId.SWIFT;
    }
    const id = moveEnumId(this.moveRef) ?? moveEnumId(`ER_CUSTOM_MOVE_${snakeName(this.moveRef)}`);
    if (id !== undefined) {
      return id as MoveId;
    }
    try {
      return moveIdOf(this.moveRef) as MoveId;
    } catch {
      return MoveId.SWIFT;
    }
  }

  override apply(user: Pokemon, target: Pokemon, _move: Move, _args: any[]): boolean {
    if (user.isFainted() || !target || target.isFainted()) {
      return false;
    }
    // A follow-up is used INDIRECT, so this stops one from chaining into itself.
    const phase = globalScene?.phaseManager?.getCurrentPhase?.() as unknown as { useMode?: MoveUseMode } | undefined;
    if (phase?.useMode === MoveUseMode.INDIRECT) {
      return false;
    }
    return oncePerMove(user, this, () => {
      if (!rollChance(user, this.triggerChance)) {
        return false;
      }
      const pm = new PokemonMove(this.followupMoveId());
      globalScene?.phaseManager?.unshiftNew?.("MovePhase", user, [target.getBattlerIndex()], pm, MoveUseMode.INDIRECT);
      return true;
    });
  }
}

// =============================================================================
// Layer 3 — Ability Studio Bridge Attrs (143 Conditions + 128 Effects + Guards)
// =============================================================================

export class MoveStudioAbilityPowerAttr extends VariablePowerAttr {
  private readonly cond: Condition;
  private readonly guards: readonly string[];
  private readonly mult: number;
  private readonly add: number;

  constructor(spec: MoveAbilityHookSpec) {
    super();
    this.cond = spec.if && spec.if.length > 0 ? compileConditionList(spec.if) : () => true;
    this.guards = spec.guards ?? [];
    this.mult = spec.powerMultiplier ?? 1;
    this.add = spec.powerAdd ?? 0;
  }

  override apply(user: Pokemon, target: Pokemon, move: Move, args: any[]): boolean {
    const power = args[0] as NumberHolder;
    const frame = buildMoveFrame(user, target, move, true);
    if (this.guards.length > 0 && !guardsPass(this.guards, frame)) {
      return false;
    }
    if (!this.cond(frame)) {
      return false;
    }
    if (this.add !== 0) {
      power.value = Math.max(1, Math.floor(power.value + this.add));
    }
    if (this.mult !== 1) {
      power.value = Math.max(1, Math.floor(power.value * this.mult));
    }
    return true;
  }
}

export class MoveStudioAbilityTypeAttr extends VariableMoveTypeAttr {
  private readonly cond: Condition;
  private readonly guards: readonly string[];
  private readonly overrideType: MoveAbilityHookSpec["overrideType"];

  constructor(spec: MoveAbilityHookSpec) {
    super();
    this.cond = spec.if && spec.if.length > 0 ? compileConditionList(spec.if) : () => true;
    this.guards = spec.guards ?? [];
    this.overrideType = spec.overrideType;
  }

  override apply(user: Pokemon, target: Pokemon, move: Move, args: any[]): boolean {
    if (!this.overrideType) {
      return false;
    }
    const typeHolder = args[0] as NumberHolder;
    const frame = buildMoveFrame(user, target, move, true);
    if (this.guards.length > 0 && !guardsPass(this.guards, frame)) {
      return false;
    }
    if (!this.cond(frame)) {
      return false;
    }
    if (this.overrideType === "USER_PRIMARY") {
      const types = user.getTypes(true, false);
      if (types[0] !== undefined) {
        typeHolder.value = types[0];
        return true;
      }
      return false;
    }
    if (this.overrideType === "USER_SECONDARY") {
      const types = user.getTypes(true, false);
      const chosen = types[1] ?? types[0];
      if (chosen !== undefined) {
        typeHolder.value = chosen;
        return true;
      }
      return false;
    }
    if (this.overrideType === "TERA") {
      const tera = (user as unknown as { teraType?: PokemonType }).teraType;
      if (typeof tera === "number") {
        typeHolder.value = tera;
        return true;
      }
      return false;
    }
    const resolved = resolvePokemonType(this.overrideType as MoveTypeName);
    if (resolved !== undefined) {
      typeHolder.value = resolved;
      return true;
    }
    return false;
  }
}

export class MoveStudioAbilityAccuracyAttr extends VariableAccuracyAttr {
  private readonly cond: Condition;
  private readonly guards: readonly string[];
  private readonly overrideAccuracy: number;

  constructor(spec: MoveAbilityHookSpec) {
    super();
    this.cond = spec.if && spec.if.length > 0 ? compileConditionList(spec.if) : () => true;
    this.guards = spec.guards ?? [];
    this.overrideAccuracy = spec.overrideAccuracy ?? -1;
  }

  override apply(user: Pokemon, target: Pokemon, move: Move, args: any[]): boolean {
    const accHolder = args[0] as NumberHolder;
    const frame = buildMoveFrame(user, target, move, true);
    if (this.guards.length > 0 && !guardsPass(this.guards, frame)) {
      return false;
    }
    if (!this.cond(frame)) {
      return false;
    }
    accHolder.value = this.overrideAccuracy;
    return true;
  }
}

export function createMoveStudioAbilityPriorityAttr(spec: MoveAbilityHookSpec): IncrementMovePriorityAttr {
  const cond = spec.if && spec.if.length > 0 ? compileConditionList(spec.if) : () => true;
  const guards = spec.guards ?? [];
  const delta = spec.priorityDelta ?? 1;
  return new IncrementMovePriorityAttr((pokemon, target, move) => {
    const frame = buildMoveFrame(pokemon, target, move, true);
    if (guards.length > 0 && !guardsPass(guards, frame)) {
      return false;
    }
    return cond(frame);
  }, delta);
}

function compileHookEffects(spec: MoveAbilityHookSpec): CompiledEffect[] {
  const compiled: CompiledEffect[] = [];
  for (const ref of spec.do ?? []) {
    try {
      compiled.push(compileEffect(ref));
    } catch (err) {
      console.warn(`[move-studio] skipping uncompilable ability effect "${ref.block}":`, err);
    }
  }
  return compiled;
}

function runCompiledAbilityEffects(
  user: Pokemon,
  target: Pokemon | null | undefined,
  move: Move,
  cond: Condition,
  guards: readonly string[],
  effects: readonly CompiledEffect[],
  chance: number | undefined,
): boolean {
  if (effects.length === 0) {
    return false;
  }
  const frame = buildMoveFrame(user, target, move, false);
  const allGuards = new Set<string>(guards);
  for (const eff of effects) {
    for (const g of eff.guards) {
      allGuards.add(g);
    }
  }
  if (allGuards.size > 0 && !guardsPass([...allGuards], frame)) {
    return false;
  }
  const passedCond = cond(frame);
  if (!passedCond) {
    flushFrameWrites(frame, false);
    return false;
  }
  const rawParams: Record<string, unknown> = { pokemon: user, opponent: target, target, move };
  if (!effects.every(e => !e.feasible || e.feasible({ frame, params: rawParams }))) {
    flushFrameWrites(frame, false);
    return false;
  }
  if (!rollChance(user, chance)) {
    flushFrameWrites(frame, false);
    return false;
  }
  flushFrameWrites(frame, true);
  for (const eff of effects) {
    eff.run({ frame, params: rawParams });
  }
  return true;
}

export class MoveStudioAbilityPreUseAttr extends PreMoveMessageAttr {
  private readonly cond: Condition;
  private readonly guards: readonly string[];
  private readonly effects: CompiledEffect[];
  private readonly chance: number;

  constructor(spec: MoveAbilityHookSpec) {
    super("");
    this.cond = spec.if && spec.if.length > 0 ? compileConditionList(spec.if) : () => true;
    this.guards = spec.guards ?? [];
    this.effects = compileHookEffects(spec);
    this.chance = spec.chance ?? 100;
  }

  override apply(user: Pokemon, target: Pokemon, move: Move): boolean {
    return runCompiledAbilityEffects(user, target, move, this.cond, this.guards, this.effects, this.chance);
  }
}

export class MoveStudioAbilityEffectAttr extends MoveEffectAttr {
  private readonly moment: "move.on-hit" | "move.on-crit" | "move.on-ko";
  private readonly cond: Condition;
  private readonly guards: readonly string[];
  private readonly effects: CompiledEffect[];
  private readonly chance: number;

  constructor(spec: MoveAbilityHookSpec) {
    super(false, { trigger: MoveEffectTrigger.POST_APPLY });
    this.moment = spec.moment as "move.on-hit" | "move.on-crit" | "move.on-ko";
    this.cond = spec.if && spec.if.length > 0 ? compileConditionList(spec.if) : () => true;
    this.guards = spec.guards ?? [];
    this.effects = compileHookEffects(spec);
    this.chance = spec.chance ?? 100;
  }

  override apply(user: Pokemon, target: Pokemon, move: Move, _args: any[]): boolean {
    if (this.moment === "move.on-crit" && !wasLastMoveCrit(user, target)) {
      return false;
    }
    if (this.moment === "move.on-ko" && (!target || !target.isFainted())) {
      return false;
    }
    const run = () => runCompiledAbilityEffects(user, target, move, this.cond, this.guards, this.effects, this.chance);
    return this.moment === "move.on-ko" ? oncePerMove(user, this, run) : run();
  }
}

export function createMoveStudioAbilityMissAttr(spec: MoveAbilityHookSpec): MissEffectAttr {
  const cond = spec.if && spec.if.length > 0 ? compileConditionList(spec.if) : () => true;
  const guards = spec.guards ?? [];
  const effects = compileHookEffects(spec);
  const chance = spec.chance ?? 100;
  return new MissEffectAttr((user, move) => {
    const foes = user.getOpponents?.() ?? [];
    return runCompiledAbilityEffects(user, foes[0] ?? null, move, cond, guards, effects, chance);
  });
}

// =============================================================================
// Layer 4 — Timed Stance / Buff / Curse Aura Applier Attr
// =============================================================================

export class MoveStudioApplyAuraAttr extends MoveEffectAttr {
  private readonly spec: MoveAuraSpec;

  constructor(spec: MoveAuraSpec) {
    super(
      spec.target === "user" || spec.target === "ally" || spec.target === "user-side" || spec.target === "field",
      effectTiming(spec.trigger, spec.target === "target"),
    );
    this.spec = spec;
  }

  override apply(user: Pokemon, target: Pokemon, _move: Move, _args: any[]): boolean {
    return this.spec.target === "target"
      ? this.applyAura(user, target)
      : oncePerMove(user, this, () => this.applyAura(user, target));
  }

  private applyAura(user: Pokemon, target: Pokemon): boolean {
    if (this.spec.trigger === "on-crit" && !wasLastMoveCrit(user, target)) {
      return false;
    }
    if (this.spec.trigger === "on-ko" && (!target || !target.isFainted())) {
      return false;
    }
    if (!rollChance(user, this.spec.chance)) {
      return false;
    }
    const playerSide = user.isPlayer();
    let applied = false;
    switch (this.spec.target) {
      case "user":
        applied = applyMoveAuraToPokemon(user, this.spec) !== null;
        break;
      case "target":
        if (target && !target.isFainted()) {
          applied = applyMoveAuraToPokemon(target, this.spec) !== null;
        }
        break;
      case "ally": {
        const allies = user.getAllies?.() ?? [];
        for (const ally of allies) {
          if (!ally.isFainted() && applyMoveAuraToPokemon(ally, this.spec) !== null) {
            applied = true;
          }
        }
        break;
      }
      case "user-side":
        applied = applyMoveAuraToSide(playerSide ? "player" : "enemy", this.spec) !== null;
        break;
      case "enemy-side":
        applied = applyMoveAuraToSide(playerSide ? "enemy" : "player", this.spec) !== null;
        break;
      case "field":
        applied = applyMoveAuraToSide("field", this.spec) !== null;
        break;
    }
    if (applied && globalScene?.phaseManager?.queueMessage) {
      globalScene.phaseManager.queueMessage(`${getPokemonNameWithAffix(user)}'s ${this.spec.name} took effect!`);
    }
    return applied;
  }
}

// =============================================================================
// Layer 5 — Battle-Safe Item Studio Bridge Attr
// =============================================================================

const BATTLE_STAT_MAP: Record<string, BattleStat> = {
  ATK: Stat.ATK,
  DEF: Stat.DEF,
  SPATK: Stat.SPATK,
  SPDEF: Stat.SPDEF,
  SPD: Stat.SPD,
  ACC: Stat.ACC,
  EVA: Stat.EVA,
};

const POKEBALL_MAP: Record<string, PokeballType> = {
  POKEBALL: PokeballType.POKEBALL,
  GREAT_BALL: PokeballType.GREAT_BALL,
  ULTRA_BALL: PokeballType.ULTRA_BALL,
  ROGUE_BALL: PokeballType.ROGUE_BALL,
  MASTER_BALL: PokeballType.MASTER_BALL,
};

function executeBattleSafeItemEffect(user: Pokemon, target: Pokemon | null, spec: MoveItemHookSpec): boolean {
  const { block, params = {} } = spec.effect;
  const recipients: Pokemon[] =
    spec.target === "party"
      ? user.isPlayer()
        ? (globalScene?.getPlayerParty?.() ?? [user])
        : (globalScene?.getEnemyParty?.() ?? [user])
      : spec.target === "target" && target
        ? [target]
        : [user];

  switch (block) {
    case "item.heal-hp-percent": {
      const pct = Math.max(1, Math.min(100, Number(params.percent ?? params.amount ?? 25)));
      let healedAny = false;
      for (const mon of recipients) {
        if (!mon.isFainted() && mon.hp < mon.getMaxHp()) {
          const amt = Math.max(1, Math.floor((mon.getMaxHp() * pct) / 100));
          mon.heal(amt);
          healedAny = true;
        }
      }
      return healedAny;
    }
    case "item.heal-hp-flat": {
      const flat = Math.max(1, Number(params.amount ?? params.hp ?? 40));
      let healedAny = false;
      for (const mon of recipients) {
        if (!mon.isFainted() && mon.hp < mon.getMaxHp()) {
          mon.heal(flat);
          healedAny = true;
        }
      }
      return healedAny;
    }
    case "item.cure-status": {
      let curedAny = false;
      for (const mon of recipients) {
        if (!mon.isFainted() && mon.status) {
          mon.resetStatus(true, false, true);
          curedAny = true;
        }
      }
      return curedAny;
    }
    case "item.pp-restore": {
      const amount = Math.max(1, Number(params.amount ?? 5));
      let restoredAny = false;
      for (const mon of recipients) {
        for (const pm of mon.moveset ?? []) {
          if (pm.ppUsed > 0) {
            pm.ppUsed = Math.max(0, pm.ppUsed - amount);
            restoredAny = true;
          }
        }
      }
      return restoredAny;
    }
    case "item.revive-percent": {
      const pct = Math.max(10, Math.min(100, Number(params.percent ?? 50)));
      const party = user.isPlayer() ? (globalScene?.getPlayerParty?.() ?? []) : (globalScene?.getEnemyParty?.() ?? []);
      const fainted = party.find(m => m.isFainted());
      if (!fainted) {
        return false;
      }
      fainted.hp = Math.max(1, Math.floor((fainted.getMaxHp() * pct) / 100));
      fainted.resetStatus(true, false, false);
      globalScene?.phaseManager?.queueMessage?.(`${getPokemonNameWithAffix(fainted)} was revived!`);
      return true;
    }
    case "item.temp-stat-boost": {
      const statKey = String(params.stat ?? "ATK").toUpperCase();
      const stat = BATTLE_STAT_MAP[statKey] ?? Stat.ATK;
      const stages = Math.max(-6, Math.min(6, Number(params.stages ?? 1)));
      for (const mon of recipients) {
        if (!mon.isFainted()) {
          globalScene?.phaseManager?.unshiftNew?.("StatStageChangePhase", mon.getBattlerIndex(), true, [stat], stages);
        }
      }
      return recipients.length > 0;
    }
    case "item.temp-crit-boost": {
      for (const mon of recipients) {
        if (!mon.isFainted()) {
          mon.addTag(BattlerTagType.CRIT_BOOST, 0, undefined, user.id);
        }
      }
      return recipients.length > 0;
    }
    case "item.add-money": {
      if (!user.isPlayer() || !globalScene?.addMoney) {
        return false;
      }
      const amt = Math.max(1, Math.min(50000, Number(params.amount ?? 250)));
      globalScene.addMoney(amt);
      return true;
    }
    case "item.boost-friendship": {
      const amt = Math.max(1, Math.min(50, Number(params.amount ?? 5)));
      let changed = false;
      for (const mon of recipients) {
        if (typeof (mon as unknown as { addFriendship?: (n: number) => void }).addFriendship === "function") {
          (mon as unknown as { addFriendship: (n: number) => void }).addFriendship(amt);
          changed = true;
        }
      }
      return changed;
    }
    case "item.change-tera-type": {
      const t = resolvePokemonType(String(params.type ?? "STELLAR"));
      if (t === undefined) {
        return false;
      }
      for (const mon of recipients) {
        if (!mon.isFainted()) {
          (mon as unknown as { teraType?: PokemonType }).teraType = t;
        }
      }
      return true;
    }
    case "item.add-pokeballs": {
      if (!user.isPlayer() || !globalScene?.pokeballCounts) {
        return false;
      }
      const ballType = POKEBALL_MAP[String(params.ball ?? "POKEBALL").toUpperCase()] ?? PokeballType.POKEBALL;
      const count = Math.max(1, Math.min(5, Number(params.count ?? 1)));
      globalScene.pokeballCounts[ballType] = (globalScene.pokeballCounts[ballType] ?? 0) + count;
      return true;
    }
    default:
      // Battle-scoped passive relic effects (e.g. passive.money-multiplier) emit a clean wave-scoped hook message
      if (block.startsWith("passive.") && globalScene?.phaseManager?.queueMessage) {
        globalScene.phaseManager.queueMessage(
          `${getPokemonNameWithAffix(user)} activated ${block.replace(/^passive\./, "").replace(/-/g, " ")}!`,
        );
        return true;
      }
      return false;
  }
}

export class MoveStudioItemEffectAttr extends MoveEffectAttr {
  private readonly spec: MoveItemHookSpec;
  private readonly cond: Condition;

  constructor(spec: MoveItemHookSpec) {
    super(spec.target === "user" || spec.target === "party", effectTiming(spec.trigger, spec.target === "target"));
    this.spec = spec;
    this.cond = spec.if && spec.if.length > 0 ? compileConditionList(spec.if) : () => true;
  }

  override apply(user: Pokemon, target: Pokemon, move: Move, _args: any[]): boolean {
    return this.spec.target === "target"
      ? this.applyItem(user, target, move)
      : oncePerMove(user, this, () => this.applyItem(user, target, move));
  }

  private applyItem(user: Pokemon, target: Pokemon, move: Move): boolean {
    if (this.spec.trigger === "on-crit" && !wasLastMoveCrit(user, target)) {
      return false;
    }
    if (this.spec.trigger === "on-ko" && (!target || !target.isFainted())) {
      return false;
    }
    const frame = buildMoveFrame(user, target, move, false);
    if (!this.cond(frame)) {
      return false;
    }
    if (!rollChance(user, this.spec.chance)) {
      return false;
    }
    return executeBattleSafeItemEffect(user, target, this.spec);
  }
}
