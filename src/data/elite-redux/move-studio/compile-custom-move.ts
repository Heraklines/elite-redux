/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import { TerrainType } from "#data/terrain";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveCategory } from "#enums/move-category";
import { MoveFlags } from "#enums/move-flags";
import type { MoveId } from "#enums/move-id";
import { MoveTarget } from "#enums/move-target";
import { MultiHitType } from "#enums/multi-hit-type";
import { PokemonType } from "#enums/pokemon-type";
import { type BattleStat, Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { SwitchType } from "#enums/switch-type";
import { WeatherType } from "#enums/weather-type";
import {
  AbilityCopyAttr,
  AddArenaTagAttr,
  AddArenaTrapTagAttr,
  AddBattlerTagAttr,
  AddSubstituteAttr,
  AddTypeAttr,
  AlwaysHitMinimizeAttr,
  AttackMove,
  BlizzardAccuracyAttr,
  BypassRedirectAttr,
  ChangeTypeAttr,
  ChargingAttackMove,
  ChargingSelfStatusMove,
  ClearTerrainAttr,
  CompareWeightPowerAttr,
  ConfuseAttr,
  ConsecutiveUseDoublePowerAttr,
  CopyMoveAttr,
  CopyStatsAttr,
  CopyTypeAttr,
  CritOnlyAttr,
  CutHpStatStageBoostAttr,
  DefAtkAttr,
  DefDefAttr,
  DestinyBondAttr,
  DualTypeMoveAttr,
  ElectroBallPowerAttr,
  ErCritBelowHalfHpAttr,
  ErStatusEffectIgnoreImmunityAttr,
  ErSwapHeldItemAttr,
  FixedDamageAttr,
  FlinchAttr,
  ForceSwitchOutAttr,
  GyroBallPowerAttr,
  HealAttr,
  HealOnAllyAttr,
  HighCritAttr,
  HitHealAttr,
  HitsSameTypeAttr,
  HpPowerAttr,
  HpSplitAttr,
  IgnoreOpponentStatStagesAttr,
  InvertStatsAttr,
  LeechSeedAttr,
  LevelDamageAttr,
  MatchHpAttr,
  MoneyAttr,
  type Move,
  type MoveAttr,
  MovePowerMultiplierAttr,
  MultiHitAttr,
  MultiHitPowerIncrementAttr,
  OneHitKOAccuracyAttr,
  OneHitKOAttr,
  OpponentHighHpPowerAttr,
  PartyStatusCureAttr,
  PlantHealAttr,
  PositiveStatStagePowerAttr,
  ProtectAttr,
  RandomMoveAttr,
  RechargeAttr,
  RecoilAttr,
  RemoveArenaTrapAttr,
  RemoveHeldItemAttr,
  RemoveScreensAttr,
  RemoveTypeAttr,
  ResetStatsAttr,
  RevivalBlessingAttr,
  SacrificialAttr,
  SacrificialAttrOnHit,
  SelfStatusMove,
  SemiInvulnerableAttr,
  SpectralThiefAttr,
  StatStageChangeAttr,
  StatusEffectAttr,
  StatusMove,
  StealEatBerryAttr,
  StealHeldItemChanceAttr,
  SuppressAbilitiesAttr,
  SurviveDamageAttr,
  SwapArenaTagsAttr,
  SwapStatStagesAttr,
  SwitchAbilitiesAttr,
  TargetAtkUserAtkAttr,
  TargetHalfHpDamageAttr,
  TerrainChangeAttr,
  TerrainPulseTypeAttr,
  ThunderAccuracyAttr,
  TrapAttr,
  TypelessAttr,
  UserHpDamageAttr,
  WeatherBallTypeAttr,
  WeatherChangeAttr,
  WeatherInstantChargeAttr,
  WeightPowerAttr,
  WishAttr,
} from "#moves/move";
import { consecutiveUseRestriction } from "#moves/move-condition";
import { resolveEnumValue } from "../ability-studio/vocabulary/evaluate/conditions";
import type { CustomMoveBlueprintV1, MoveBlockRef, MoveFlagName } from "./move-blueprint";
import {
  createMoveStudioAbilityMissAttr,
  createMoveStudioAbilityPriorityAttr,
  MoveStudioAbilityAccuracyAttr,
  MoveStudioAbilityEffectAttr,
  MoveStudioAbilityPowerAttr,
  MoveStudioAbilityPreUseAttr,
  MoveStudioAbilityTypeAttr,
  MoveStudioAdaptiveCategoryAttr,
  MoveStudioApplyAuraAttr,
  MoveStudioFollowupMoveAttr,
  MoveStudioItemEffectAttr,
  MoveStudioMatchUserTypeAttr,
  MoveStudioTypeEffectivenessAttr,
} from "./move-bridges";

function lookupEnum<T extends number | string>(enumObj: unknown, key: unknown, fallback: T): T {
  const resolved = resolveEnumValue(enumObj as Record<string, string | number>, String(key ?? ""));
  if (resolved !== undefined) {
    return resolved as T;
  }
  const v = (enumObj as Record<string, T | undefined>)[String(key ?? "").toUpperCase()];
  return v === undefined ? fallback : v;
}

const STAT_BY_NAME: Record<string, BattleStat> = {
  ATK: Stat.ATK,
  DEF: Stat.DEF,
  SPATK: Stat.SPATK,
  SPDEF: Stat.SPDEF,
  SPD: Stat.SPD,
  ACC: Stat.ACC,
  EVA: Stat.EVA,
};

function parseStats(raw: unknown): BattleStat[] {
  if (!Array.isArray(raw)) {
    return [Stat.ATK];
  }
  const out = raw.map(s => STAT_BY_NAME[String(s).toUpperCase()]).filter((s): s is BattleStat => s !== undefined);
  return out.length > 0 ? out : [Stat.ATK];
}

function buildFlagsMask(flags: readonly MoveFlagName[]): number {
  let mask = 0;
  for (const f of flags) {
    const bit = MoveFlags[f as keyof typeof MoveFlags];
    if (typeof bit === "number") {
      mask |= bit;
    }
  }
  return mask;
}

function compileNativeBlock(ref: MoveBlockRef): MoveAttr[] {
  const p = (ref.params ?? {}) as Record<string, unknown>;
  switch (ref.block) {
    case "move.fixed-damage":
      return [new FixedDamageAttr(Math.max(1, Number(p.damage ?? 40)))];
    case "move.level-damage":
      return [new LevelDamageAttr()];
    case "move.target-half-hp":
      return [new TargetHalfHpDamageAttr()];
    case "move.match-hp":
      return [new MatchHpAttr()];
    case "move.user-hp-damage":
      return [new UserHpDamageAttr()];
    case "move.ohko":
      return [new OneHitKOAttr(), new OneHitKOAccuracyAttr()];
    case "move.survive-1hp":
      return [new SurviveDamageAttr()];
    case "move.user-hp-power":
      return [new HpPowerAttr()];
    case "move.target-hp-power":
      return [new OpponentHighHpPowerAttr(Math.max(10, Number(p.maxPower ?? 120)))];
    case "move.weight-power":
      return [new WeightPowerAttr()];
    case "move.compare-weight-power":
      return [new CompareWeightPowerAttr()];
    case "move.gyro-ball-power":
      return [new GyroBallPowerAttr()];
    case "move.electro-ball-power":
      return [new ElectroBallPowerAttr()];
    case "move.stat-boost-power":
      return [new PositiveStatStagePowerAttr()];
    case "move.use-def-as-atk":
      return [new DefAtkAttr()];
    case "move.use-target-atk":
      return [new TargetAtkUserAtkAttr()];
    case "move.hits-def":
      return [new DefDefAttr()];
    case "move.ignore-def-stages":
      return [new IgnoreOpponentStatStagesAttr()];
    case "move.consecutive-double-power":
      return [new ConsecutiveUseDoublePowerAttr(4, true)];
    case "move.conditional-power": {
      const condKey = String(p.condition ?? "TARGET_STATUSED");
      const mult = Math.max(0.25, Math.min(4, Number(p.multiplier ?? 2)));
      return [
        new MovePowerMultiplierAttr((user, target) => {
          switch (condKey) {
            case "USER_STATUSED":
              return user.status ? mult : 1;
            case "TARGET_STATUSED":
              return target?.status ? mult : 1;
            case "TARGET_POISONED":
              return target?.status?.effect === StatusEffect.POISON || target?.status?.effect === StatusEffect.TOXIC
                ? mult
                : 1;
            case "TARGET_BELOW_HALF":
              return target && target.hp <= Math.floor(target.getMaxHp() / 2) ? mult : 1;
            case "USER_BELOW_HALF":
              return user.hp <= Math.floor(user.getMaxHp() / 2) ? mult : 1;
            case "USER_ACTED_FIRST":
              return target && (target.getLastXMoves?.(1)?.length ?? 0) === 0 ? mult : 1;
            case "TARGET_ACTED_FIRST":
              return (user.turnData?.attacksReceived?.length ?? 0) > 0 ? mult : 1;
            case "TARGET_HAS_ITEM":
              return target && (target.getHeldItems?.()?.length ?? 0) > 0 ? mult : 1;
            case "USER_NO_ITEM":
              return (user.getHeldItems?.()?.length ?? 0) === 0 ? mult : 1;
            case "ANY_WEATHER":
              return globalScene?.arena?.weather && !globalScene.arena.weather.isEffectSuppressed() ? mult : 1;
            case "ANY_TERRAIN":
              return globalScene?.arena?.terrain ? mult : 1;
            default:
              return 1;
          }
        }),
      ];
    }
    case "move.multi-hit": {
      const hitType = lookupEnum<MultiHitType>(MultiHitType, p.hitType, MultiHitType.TWO_TO_FIVE);
      const attrs: MoveAttr[] = [new MultiHitAttr(hitType)];
      if (p.escalating) {
        const maxHits = hitType === MultiHitType.TEN ? 10 : hitType === MultiHitType.TWO ? 2 : 3;
        attrs.push(new MultiHitPowerIncrementAttr(maxHits));
      }
      return attrs;
    }
    case "move.high-crit":
      return [new HighCritAttr()];
    case "move.always-crit":
      return [new CritOnlyAttr()];
    case "move.crit-below-half":
      return [new ErCritBelowHalfHpAttr()];
    case "move.super-effective-vs-type": {
      const vsType = lookupEnum<PokemonType>(PokemonType, p.vsType, PokemonType.WATER);
      const mult = Math.max(0.5, Math.min(4, Number(p.multiplier ?? 2)));
      return [new MoveStudioTypeEffectivenessAttr(vsType, mult)];
    }
    case "move.dual-type": {
      const secondType = lookupEnum<PokemonType>(PokemonType, p.secondType, PokemonType.FLYING);
      return [new DualTypeMoveAttr(secondType)];
    }
    case "move.hits-same-type":
      return [new HitsSameTypeAttr()];
    case "move.match-user-type":
      return [new MoveStudioMatchUserTypeAttr(p.slot === "SECONDARY" ? "SECONDARY" : "PRIMARY")];
    case "move.stat-change": {
      const stats = parseStats(p.stats);
      const stages = Math.max(-6, Math.min(6, Number(p.stages ?? 1)));
      const selfTarget = p.selfTarget !== false;
      return [new StatStageChangeAttr(stats, stages, selfTarget)];
    }
    case "move.cut-hp-boost": {
      const stats = parseStats(p.stats);
      const stages = Math.max(1, Math.min(6, Number(p.stages ?? 1)));
      const ratio = Math.max(0.1, Math.min(0.75, Number(p.hpCostPct ?? 33) / 100));
      return [new CutHpStatStageBoostAttr(stats, stages, ratio)];
    }
    case "move.clear-stats":
      return [new ResetStatsAttr(p.targetAll !== false)];
    case "move.steal-stats":
      return [new SpectralThiefAttr()];
    case "move.swap-stats":
      return [new SwapStatStagesAttr(parseStats(p.stats))];
    case "move.status": {
      const stKey = String(p.status ?? "BURN").toUpperCase();
      const selfTarget = Boolean(p.selfTarget);
      if (stKey === "FROSTBITE" || stKey === "ER_FROSTBITE") {
        return [new AddBattlerTagAttr(BattlerTagType.ER_FROSTBITE, selfTarget)];
      }
      if (stKey === "BLEED" || stKey === "ER_BLEED") {
        return [new AddBattlerTagAttr(BattlerTagType.ER_BLEED, selfTarget)];
      }
      const effect = lookupEnum<StatusEffect>(StatusEffect, stKey, StatusEffect.BURN);
      return [
        p.ignoreImmunity
          ? new ErStatusEffectIgnoreImmunityAttr(effect, selfTarget)
          : new StatusEffectAttr(effect, selfTarget),
      ];
    }
    case "move.flinch":
      return [new FlinchAttr()];
    case "move.confuse":
      return [new ConfuseAttr(Boolean(p.selfTarget))];
    case "move.trap": {
      const tag = lookupEnum<BattlerTagType>(BattlerTagType, p.tag, BattlerTagType.FIRE_SPIN);
      return [new TrapAttr(tag)];
    }
    case "move.leech-seed":
      return [new LeechSeedAttr()];
    case "move.battler-tag": {
      const tag = lookupEnum<BattlerTagType>(BattlerTagType, p.tag, BattlerTagType.TAUNT);
      const selfTarget = Boolean(p.selfTarget);
      const turns = Math.max(0, Number(p.turns ?? 0));
      return [new AddBattlerTagAttr(tag, selfTarget, false, turns)];
    }
    case "move.drain":
      return [new HitHealAttr(Math.max(0.1, Math.min(1, Number(p.ratioPct ?? 50) / 100)))];
    case "move.recoil":
      return [
        new RecoilAttr(
          Boolean(p.useMaxHp),
          Math.max(0.05, Math.min(1, Number(p.ratioPct ?? 33) / 100)),
          Boolean(p.unblockable),
        ),
      ];
    case "move.heal":
      return [new HealAttr(Math.max(0.1, Math.min(1, Number(p.ratioPct ?? 50) / 100)), true, p.selfTarget !== false)];
    case "move.heal-ally-only":
      return [new HealOnAllyAttr(Math.max(0.1, Math.min(1, Number(p.ratioPct ?? 25) / 100)), true, false)];
    case "move.weather-heal":
      return [new PlantHealAttr()];
    case "move.wish":
      return [new WishAttr()];
    case "move.cure-party-status":
      return [new PartyStatusCureAttr(null, AbilityId.SOUNDPROOF)];
    case "move.revival-blessing":
      return [new RevivalBlessingAttr()];
    case "move.sacrificial":
      return [p.onHitOnly ? new SacrificialAttrOnHit() : new SacrificialAttr()];
    case "move.set-weather":
      return [new WeatherChangeAttr(lookupEnum<WeatherType>(WeatherType, p.weather, WeatherType.RAIN))];
    case "move.clear-weather":
      return [new WeatherChangeAttr(WeatherType.NONE)];
    case "move.set-terrain": {
      const terrain = lookupEnum<TerrainType>(TerrainType, p.terrain, TerrainType.ELECTRIC);
      const turns = Number(p.turns ?? 0);
      return [turns > 0 ? new TerrainChangeAttr(terrain, turns) : new TerrainChangeAttr(terrain)];
    }
    case "move.clear-terrain":
      return [new ClearTerrainAttr()];
    case "move.set-hazard":
      return [new AddArenaTrapTagAttr(lookupEnum<ArenaTagType>(ArenaTagType, p.hazard, ArenaTagType.STEALTH_ROCK))];
    case "move.clear-hazards": {
      const bothSides = Boolean(p.bothSides);
      return [
        new RemoveArenaTrapAttr(user =>
          bothSides ? ArenaTagSide.BOTH : user.isPlayer() ? ArenaTagSide.PLAYER : ArenaTagSide.ENEMY,
        ),
      ];
    }
    case "move.set-screen": {
      const screen = lookupEnum<ArenaTagType>(ArenaTagType, p.screen, ArenaTagType.TAILWIND);
      const turns = Math.max(1, Math.min(10, Number(p.turns ?? 5)));
      const selfSide = p.selfSide !== false;
      return [new AddArenaTagAttr(screen, turns, false, selfSide)];
    }
    case "move.break-screens":
      return [new RemoveScreensAttr((_user, target) => (target.isPlayer() ? ArenaTagSide.PLAYER : ArenaTagSide.ENEMY))];
    case "move.self-switch":
      return [new ForceSwitchOutAttr(true, p.batonPass ? SwitchType.BATON_PASS : SwitchType.SWITCH)];
    case "move.force-switch":
      return [new ForceSwitchOutAttr(false, SwitchType.FORCE_SWITCH)];
    case "move.protect":
      return [new ProtectAttr(lookupEnum<BattlerTagType>(BattlerTagType, p.variant, BattlerTagType.PROTECTED))];
    case "move.substitute": {
      const ratio = Math.max(0.1, Math.min(0.75, Number(p.hpCostPct ?? 25) / 100));
      const attrs: MoveAttr[] = [new AddSubstituteAttr(ratio, Boolean(p.passable))];
      if (p.passable) {
        attrs.push(new ForceSwitchOutAttr(true, SwitchType.SHED_TAIL));
      }
      return attrs;
    }
    case "move.destiny-bond":
      return [new DestinyBondAttr()];
    case "move.remove-item":
      return [new RemoveHeldItemAttr(Boolean(p.berriesOnly))];
    case "move.steal-item":
      return [new StealHeldItemChanceAttr(Math.max(0.05, Math.min(1, Number(p.chancePct ?? 30) / 100)))];
    case "move.eat-berry":
      return [new StealEatBerryAttr()];
    case "move.suppress-ability":
      return [new SuppressAbilitiesAttr()];
    case "move.copy-ability":
      return [new AbilityCopyAttr()];
    case "move.swap-ability":
      return [new SwitchAbilitiesAttr()];
    case "move.pay-day":
      return [new MoneyAttr()];
    case "move.weather-accuracy":
      return [p.variant === "BLIZZARD" ? new BlizzardAccuracyAttr() : new ThunderAccuracyAttr()];
    case "move.always-hit-minimize":
      return [new AlwaysHitMinimizeAttr()];
    case "move.recharge":
      return [new RechargeAttr()];
    case "move.semi-invulnerable":
      return [new SemiInvulnerableAttr(lookupEnum<BattlerTagType>(BattlerTagType, p.state, BattlerTagType.FLYING))];
    case "move.weather-instant-charge":
      return [new WeatherInstantChargeAttr([lookupEnum<WeatherType>(WeatherType, p.weather, WeatherType.SUNNY)])];
    case "move.adaptive-category":
      return [new MoveStudioAdaptiveCategoryAttr()];
    case "move.invert-stats":
      return [new InvertStatsAttr(false)];
    case "move.copy-stats":
      return [new CopyStatsAttr(false)];
    case "move.hp-split":
      return [new HpSplitAttr(false)];
    case "move.force-room": {
      const room = lookupEnum<ArenaTagType>(ArenaTagType, p.room, ArenaTagType.TRICK_ROOM);
      const turns = Math.max(1, Math.min(8, Math.round(Number(p.turns ?? 5))));
      return [new AddArenaTagAttr(room, turns, false, false)];
    }
    case "move.swap-field-effects":
      return [
        new SwapArenaTagsAttr([
          ArenaTagType.SPIKES,
          ArenaTagType.TOXIC_SPIKES,
          ArenaTagType.STEALTH_ROCK,
          ArenaTagType.STICKY_WEB,
          ArenaTagType.REFLECT,
          ArenaTagType.LIGHT_SCREEN,
          ArenaTagType.AURORA_VEIL,
          ArenaTagType.MIST,
          ArenaTagType.SAFEGUARD,
          ArenaTagType.TAILWIND,
        ]),
      ];
    case "move.swap-items":
      return [new ErSwapHeldItemAttr()];
    case "move.change-target-type":
      return [new ChangeTypeAttr(lookupEnum<PokemonType>(PokemonType, p.type, PokemonType.WATER))];
    case "move.add-target-type":
      return [new AddTypeAttr(lookupEnum<PokemonType>(PokemonType, p.type, PokemonType.GHOST))];
    case "move.copy-target-type":
      return [new CopyTypeAttr()];
    case "move.shed-type":
      return [new RemoveTypeAttr(lookupEnum<PokemonType>(PokemonType, p.type, PokemonType.FIRE))];
    case "move.weather-type":
      return [new WeatherBallTypeAttr()];
    case "move.terrain-type":
      return [new TerrainPulseTypeAttr()];
    case "move.typeless":
      return [new TypelessAttr()];
    case "move.bypass-redirect":
      return [new BypassRedirectAttr()];
    case "move.echo-followup":
      return [
        new MoveStudioFollowupMoveAttr(
          typeof p.moveId === "number" ? p.moveId : String(p.moveId ?? "SWIFT"),
          Number(p.chance ?? 100),
        ),
      ];
    case "move.random-move":
      return [new RandomMoveAttr(new Set<MoveId>())];
    case "move.copy-last-move":
      return [new CopyMoveAttr(p.fromTarget !== false)];
    default:
      return [];
  }
}

function cloneMoveAttr(attr: MoveAttr): MoveAttr {
  // Shallow prototype-preserving clone so donor move attrs stay completely isolated
  return Object.assign(Object.create(Object.getPrototypeOf(attr)), attr);
}

interface StudioMoveLocalizable {
  name: string;
  effect: string;
  localize(): void;
}

function installCustomLocalization(move: Move, displayName: string, description: string): void {
  const m = move as unknown as StudioMoveLocalizable;
  m.name = displayName;
  m.effect = description;
  m.localize = () => {
    m.name = displayName;
    m.effect = description;
  };
}

export function compileCustomMoveBlueprint(bp: CustomMoveBlueprintV1): Move {
  const moveId = bp.id as MoveId;
  const type = lookupEnum<PokemonType>(PokemonType, bp.type, PokemonType.NORMAL);
  const category = lookupEnum<MoveCategory>(MoveCategory, bp.category, MoveCategory.PHYSICAL);
  const target = lookupEnum<MoveTarget>(MoveTarget, bp.target, MoveTarget.NEAR_OTHER);
  const power = category === MoveCategory.STATUS ? -1 : bp.power;
  const acc = bp.accuracy;
  const pp = bp.pp;
  const chance = bp.chance;
  const priority = bp.priority;

  let move: Move;
  switch (bp.moveClass) {
    case "ChargingAttackMove": {
      const m = new ChargingAttackMove(moveId, type, category, power, acc, pp, chance, priority, 9);
      m.chargeText(bp.chargeText?.trim() || "{USER} is gathering energy!");
      move = m;
      break;
    }
    case "ChargingSelfStatusMove": {
      const m = new ChargingSelfStatusMove(moveId, type, acc, pp, chance, priority, 9);
      m.chargeText(bp.chargeText?.trim() || "{USER} is focusing its power!");
      move = m;
      break;
    }
    case "SelfStatusMove":
      move = new SelfStatusMove(moveId, type, acc, pp, chance, priority, 9);
      break;
    case "StatusMove":
      move = new StatusMove(moveId, type, acc, pp, chance, priority, 9);
      break;
    default:
      move = new AttackMove(moveId, type, category, power, acc, pp, chance, priority, 9);
      break;
  }

  installCustomLocalization(move, bp.name.trim(), bp.description ?? "");
  move.target(target);

  // Set exact MoveFlags bitmask
  (move as unknown as { flags: number }).flags = buildFlagsMask(bp.flags ?? []);

  const pushAttr = (attr: MoveAttr, isCharge?: boolean) => {
    if (isCharge && Array.isArray((move as unknown as { chargeAttrs?: MoveAttr[] }).chargeAttrs)) {
      (move as unknown as { chargeAttrs: MoveAttr[] }).chargeAttrs.push(attr);
    } else {
      move.attrs.push(attr);
    }
  };

  // Layer 1: Native parameterized MoveBlocks
  let hasNoConsecutiveUse = false;
  for (const blockRef of bp.nativeBlocks ?? []) {
    if (blockRef.block === "move.no-consecutive-use") {
      if (!hasNoConsecutiveUse) {
        move.restriction(consecutiveUseRestriction);
        hasNoConsecutiveUse = true;
      }
      continue;
    }
    for (const attr of compileNativeBlock(blockRef)) {
      pushAttr(attr, blockRef.isCharge);
    }
  }

  // Layer 2: Tier-2 Borrowed Donor Attrs from any existing vanilla/ER move
  for (const ref of bp.borrowedAttrs ?? []) {
    const donor = allMoves[ref.sourceMoveId];
    const list = ref.isCharge
      ? ((donor as unknown as { chargeAttrs?: MoveAttr[] } | undefined)?.chargeAttrs ?? [])
      : (donor?.attrs ?? []);
    const srcAttr = list[ref.attrIndex];
    if (srcAttr) {
      pushAttr(cloneMoveAttr(srcAttr), ref.isCharge);
    } else {
      console.warn(`[move-studio] "${bp.slug}": move ${ref.sourceMoveId} has no attr ${ref.attrIndex} to borrow`);
    }
  }

  // Layer 3: Ability Studio Bridge Hooks
  for (const hook of bp.abilityHooks ?? []) {
    switch (hook.moment) {
      case "move.calc-power":
        pushAttr(new MoveStudioAbilityPowerAttr(hook));
        break;
      case "move.calc-type":
        pushAttr(new MoveStudioAbilityTypeAttr(hook));
        break;
      case "move.calc-accuracy":
        pushAttr(new MoveStudioAbilityAccuracyAttr(hook));
        break;
      case "move.calc-priority":
        pushAttr(createMoveStudioAbilityPriorityAttr(hook));
        break;
      case "move.before-use":
        pushAttr(new MoveStudioAbilityPreUseAttr(hook));
        break;
      case "move.on-hit":
      case "move.on-crit":
      case "move.on-ko":
        pushAttr(new MoveStudioAbilityEffectAttr(hook));
        break;
      case "move.on-miss":
        pushAttr(createMoveStudioAbilityMissAttr(hook));
        break;
    }
  }

  // Layer 4: Timed Stance / Buff / Curse Auras
  for (const aura of bp.auras ?? []) {
    pushAttr(new MoveStudioApplyAuraAttr(aura));
  }

  // Layer 5: Battle-safe Item Studio Effects
  for (const itemHook of bp.itemEffects ?? []) {
    pushAttr(new MoveStudioItemEffectAttr(itemHook));
  }

  return move;
}
