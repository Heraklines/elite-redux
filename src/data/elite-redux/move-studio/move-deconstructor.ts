/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { allMoves } from "#data/data-lists";
import { TerrainType } from "#data/terrain";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveCategory } from "#enums/move-category";
import { MoveFlags } from "#enums/move-flags";
import { MoveTarget } from "#enums/move-target";
import { MultiHitType } from "#enums/multi-hit-type";
import { PokemonType } from "#enums/pokemon-type";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { SwitchType } from "#enums/switch-type";
import { WeatherType } from "#enums/weather-type";
import type { Move, MoveAttr } from "#moves/move";
import { consecutiveUseRestriction } from "#moves/move-condition";
import { MOVE_FLAG_NAMES, type MoveBlockRef, type MoveClassName, type MoveFlagName } from "./move-blueprint";
import { exportMoveVocabulary } from "./move-vocabulary";

export interface DeconstructedRawAttr {
  index: number;
  attrClass: string;
  isCharge: boolean;
  label: string;
  mappedBlock?: string;
  borrowable: true;
}

export interface DeconstructedMoveEntry {
  id: number;
  name: string;
  description: string;
  moveClass: MoveClassName;
  type: string;
  category: string;
  power: number;
  accuracy: number;
  pp: number;
  priority: number;
  chance: number;
  target: string;
  flags: MoveFlagName[];
  chargeText?: string;
  animId: number;
  blocks: MoveBlockRef[];
  rawAttrs: DeconstructedRawAttr[];
}

export interface DeconstructedMoveCatalog {
  version: 1;
  hash: string;
  stats: {
    totalMoves: number;
    totalAttrs: number;
    tier1MappedAttrs: number;
    tier2OnlyAttrs: number;
    distinctAttrClasses: number;
  };
  moves: DeconstructedMoveEntry[];
}

function enumName(enumObj: Record<number | string, string | number>, val: unknown, fallback = "UNKNOWN"): string {
  if (typeof val !== "number") {
    return fallback;
  }
  const name = enumObj[val];
  return typeof name === "string" ? name : fallback;
}

function prettifyClassName(cls: string): string {
  return cls
    .replace(/^Er/, "ER ")
    .replace(/Attr$/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

function resolveMoveClass(move: Move): MoveClassName {
  const name = move.constructor?.name ?? "";
  if (name.includes("ChargingSelfStatus")) {
    return "ChargingSelfStatusMove";
  }
  if (name.includes("ChargingAttack") || Array.isArray((move as unknown as { chargeAttrs?: unknown[] }).chargeAttrs)) {
    return move.category === MoveCategory.STATUS ? "ChargingSelfStatusMove" : "ChargingAttackMove";
  }
  if (name.includes("SelfStatus")) {
    return "SelfStatusMove";
  }
  if (name.includes("Status") || move.category === MoveCategory.STATUS) {
    return "StatusMove";
  }
  return "AttackMove";
}

function decodeFlags(move: Move): MoveFlagName[] {
  const rawFlags = (move as unknown as { flags?: number }).flags ?? 0;
  const out: MoveFlagName[] = [];
  for (const name of MOVE_FLAG_NAMES) {
    const bit = MoveFlags[name as keyof typeof MoveFlags];
    if (typeof bit === "number" && bit !== 0 && (rawFlags & bit) !== 0) {
      out.push(name);
    }
  }
  return out;
}

const STAT_KEY_BY_NUM: Record<number, string> = {
  [Stat.ATK]: "ATK",
  [Stat.DEF]: "DEF",
  [Stat.SPATK]: "SPATK",
  [Stat.SPDEF]: "SPDEF",
  [Stat.SPD]: "SPD",
  [Stat.ACC]: "ACC",
  [Stat.EVA]: "EVA",
};

const PROTECT_TAG_NAMES = new Set([
  "PROTECTED",
  "SPIKY_SHIELD",
  "KINGS_SHIELD",
  "BANEFUL_BUNKER",
  "SILK_TRAP",
  "BURNING_BULWARK",
  "OBSTRUCT",
  "ENDURING",
]);

const SEMI_INVULNERABLE_NAMES = new Set(["FLYING", "UNDERGROUND", "UNDERWATER", "HIDDEN"]);

const HAZARD_TAG_NAMES = new Set(["STEALTH_ROCK", "SPIKES", "TOXIC_SPIKES", "STICKY_WEB"]);

const SCREEN_TAG_NAMES = new Set([
  "REFLECT",
  "LIGHT_SCREEN",
  "AURORA_VEIL",
  "TAILWIND",
  "SAFEGUARD",
  "MIST",
  "LUCKY_CHANT",
  "TRICK_ROOM",
  "GRAVITY",
  "WONDER_ROOM",
  "MAGIC_ROOM",
]);

function mapAttrToBlock(attr: MoveAttr, isCharge: boolean): { block?: MoveBlockRef; label: string } {
  const cls = attr.constructor?.name ?? "MoveAttr";
  const raw = attr as unknown as Record<string, unknown>;

  switch (cls) {
    case "StatStageChangeAttr": {
      const statsArr = Array.isArray(raw.stats)
        ? (raw.stats as number[]).map(s => STAT_KEY_BY_NUM[s]).filter(Boolean)
        : ["ATK"];
      const stages = typeof raw.stages === "number" ? raw.stages : 1;
      const selfTarget = Boolean(raw.selfTarget);
      const sign = stages >= 0 ? `+${stages}` : String(stages);
      return {
        block: { block: "move.stat-change", params: { stats: statsArr, stages, selfTarget }, isCharge },
        label: `${selfTarget ? "User" : "Target"} ${statsArr.join("/")} ${sign}`,
      };
    }
    case "CutHpStatStageBoostAttr": {
      const statsArr = Array.isArray(raw.stats)
        ? (raw.stats as number[]).map(s => STAT_KEY_BY_NUM[s]).filter(Boolean)
        : ["ATK"];
      const stages = Math.min(6, typeof raw.stages === "number" ? raw.stages : 1);
      // cutRatio divides max HP (2 = half), the block stores the percentage.
      const hpCostPct = Math.round(100 / (typeof raw.cutRatio === "number" ? raw.cutRatio : 3));
      return {
        block: { block: "move.cut-hp-boost", params: { stats: statsArr, stages, hpCostPct }, isCharge },
        label: `Cut ${hpCostPct}% HP for +${stages} ${statsArr.join("/")}`,
      };
    }
    case "StatusEffectAttr":
    case "ErStatusEffectIgnoreImmunityAttr": {
      const st = enumName(StatusEffect as unknown as Record<number, string>, raw.effect, "BURN");
      const selfTarget = Boolean(raw.selfTarget);
      const ignoreImmunity = cls === "ErStatusEffectIgnoreImmunityAttr";
      return {
        block: { block: "move.status", params: { status: st, selfTarget, ignoreImmunity }, isCharge },
        label: `Inflict ${st}${selfTarget ? " (self)" : ""}${ignoreImmunity ? " (ignores immunity)" : ""}`,
      };
    }
    case "FlinchAttr":
      return { block: { block: "move.flinch", params: {}, isCharge }, label: "Flinch target" };
    case "ConfuseAttr": {
      const selfTarget = Boolean(raw.selfTarget);
      return {
        block: { block: "move.confuse", params: { selfTarget }, isCharge },
        label: selfTarget ? "Confuse user" : "Confuse target",
      };
    }
    case "HighCritAttr":
      return { block: { block: "move.high-crit", params: {}, isCharge }, label: "High critical-hit ratio (+1)" };
    case "CritOnlyAttr":
      return { block: { block: "move.always-crit", params: {}, isCharge }, label: "Always critical hit" };
    case "ErCritBelowHalfHpAttr":
      return {
        block: { block: "move.crit-below-half", params: {}, isCharge },
        label: "Always crits below 50% HP",
      };
    case "MultiHitAttr": {
      const hitType = enumName(
        MultiHitType as unknown as Record<number, string>,
        raw.intrinsicMultiHitType ?? raw.multiHitType,
        "TWO_TO_FIVE",
      );
      return {
        block: { block: "move.multi-hit", params: { hitType, escalating: false }, isCharge },
        label: `Multi-hit (${hitType})`,
      };
    }
    case "RecoilAttr": {
      const ratioPct = Math.round((typeof raw.damageRatio === "number" ? raw.damageRatio : 0.25) * 100);
      const useMaxHp = Boolean(raw.useHp);
      const unblockable = Boolean(raw.unblockable);
      return {
        block: { block: "move.recoil", params: { ratioPct, useMaxHp, unblockable }, isCharge },
        label: `${ratioPct}% ${useMaxHp ? "Max HP" : "damage"} recoil`,
      };
    }
    case "HitHealAttr": {
      const ratioPct = Math.round((typeof raw.healRatio === "number" ? raw.healRatio : 0.5) * 100);
      return {
        block: { block: "move.drain", params: { ratioPct }, isCharge },
        label: `Drain ${ratioPct}% of damage dealt`,
      };
    }
    case "HealAttr": {
      const ratioPct = Math.round((typeof raw.healRatio === "number" ? raw.healRatio : 0.5) * 100);
      const selfTarget = raw.selfTarget !== false;
      return {
        block: { block: "move.heal", params: { ratioPct, selfTarget }, isCharge },
        label: `Heal ${selfTarget ? "user" : "target"} ${ratioPct}% HP`,
      };
    }
    case "PlantHealAttr":
      return { block: { block: "move.weather-heal", params: {}, isCharge }, label: "Weather-scaled HP heal" };
    case "WishAttr":
      return { block: { block: "move.wish", params: {}, isCharge }, label: "Delayed Wish heal (50% next turn)" };
    case "PartyStatusCureAttr":
      return { block: { block: "move.cure-party-status", params: {}, isCharge }, label: "Cure party status" };
    case "RevivalBlessingAttr":
      return { block: { block: "move.revival-blessing", params: {}, isCharge }, label: "Revive fainted ally (50% HP)" };
    case "SacrificialAttr":
    case "SacrificialAttrOnHit": {
      const onHitOnly = cls === "SacrificialAttrOnHit";
      return {
        block: { block: "move.sacrificial", params: { onHitOnly }, isCharge },
        label: onHitOnly ? "User faints on hit" : "User faints on use",
      };
    }
    case "ForceSwitchOutAttr": {
      const selfSwitch = Boolean(raw.selfSwitch);
      const batonPass = raw.switchType === SwitchType.BATON_PASS;
      if (selfSwitch) {
        return {
          block: { block: "move.self-switch", params: { batonPass }, isCharge },
          label: batonPass ? "Baton Pass pivot switch" : "User pivots out on hit",
        };
      }
      return { block: { block: "move.force-switch", params: {}, isCharge }, label: "Forces target to switch out" };
    }
    case "ProtectAttr": {
      const tag = enumName(BattlerTagType as unknown as Record<number, string>, raw.tagType, "PROTECTED");
      const variant = PROTECT_TAG_NAMES.has(tag) ? tag : "PROTECTED";
      return {
        block: { block: "move.protect", params: { variant }, isCharge },
        label: `Shield (${variant})`,
      };
    }
    case "AddSubstituteAttr": {
      const hpCostPct = Math.round((typeof raw.hpCostRatio === "number" ? raw.hpCostRatio : 0.25) * 100);
      const passable = Boolean(raw.passable ?? raw.shedTail);
      return {
        block: { block: "move.substitute", params: { hpCostPct, passable }, isCharge },
        label: `Create Substitute (${hpCostPct}% HP)`,
      };
    }
    case "DestinyBondAttr":
      return { block: { block: "move.destiny-bond", params: {}, isCharge }, label: "Destiny Bond" };
    case "TrapAttr": {
      const tag = enumName(BattlerTagType as unknown as Record<number, string>, raw.tagType, "BIND");
      return {
        block: { block: "move.trap", params: { tag }, isCharge },
        label: `Binding trap (${tag})`,
      };
    }
    case "LeechSeedAttr":
      return { block: { block: "move.leech-seed", params: {}, isCharge }, label: "Plant Leech Seed" };
    case "AddBattlerTagAttr": {
      const tag = enumName(BattlerTagType as unknown as Record<number, string>, raw.tagType, "TAUNT");
      const selfTarget = Boolean(raw.selfTarget);
      const turns = typeof raw.turnCountMin === "number" ? raw.turnCountMin : 0;
      if (tag === "ER_FROSTBITE") {
        return {
          block: { block: "move.status", params: { status: "FROSTBITE", selfTarget, ignoreImmunity: false }, isCharge },
          label: `Inflict FROSTBITE${selfTarget ? " (self)" : ""}`,
        };
      }
      return {
        block: { block: "move.battler-tag", params: { tag, selfTarget, turns }, isCharge },
        label: `Apply ${tag}${selfTarget ? " (self)" : ""}`,
      };
    }
    case "WeatherChangeAttr": {
      const weather = enumName(WeatherType as unknown as Record<number, string>, raw.weatherType, "RAIN");
      return {
        block: { block: "move.set-weather", params: { weather }, isCharge },
        label: `Set weather: ${weather}`,
      };
    }
    case "ClearWeatherAttr":
      return { block: { block: "move.clear-weather", params: {}, isCharge }, label: "Clear active weather" };
    case "TerrainChangeAttr": {
      const terrain = enumName(TerrainType as unknown as Record<number, string>, raw.terrainType, "ELECTRIC");
      const turns = typeof raw.turnsOverride === "number" ? raw.turnsOverride : 0;
      return {
        block: { block: "move.set-terrain", params: { terrain, turns }, isCharge },
        label: `Set terrain: ${terrain}`,
      };
    }
    case "ClearTerrainAttr":
      return { block: { block: "move.clear-terrain", params: {}, isCharge }, label: "Clear active terrain" };
    case "AddArenaTrapTagAttr": {
      const hazard = enumName(ArenaTagType as unknown as Record<number, string>, raw.tagType, "STEALTH_ROCK");
      if (HAZARD_TAG_NAMES.has(hazard)) {
        return {
          block: { block: "move.set-hazard", params: { hazard }, isCharge },
          label: `Set hazard: ${hazard}`,
        };
      }
      return { label: `Set arena trap: ${hazard}` };
    }
    case "AddArenaTagAttr": {
      const screen = enumName(ArenaTagType as unknown as Record<number, string>, raw.tagType, "TAILWIND");
      const turns = typeof raw.turnCount === "number" && raw.turnCount > 0 ? raw.turnCount : 5;
      const selfSide = Boolean(raw.selfSideTarget);
      if (SCREEN_TAG_NAMES.has(screen)) {
        return {
          block: { block: "move.set-screen", params: { screen, turns, selfSide }, isCharge },
          label: `Set ${screen} (${turns}t)`,
        };
      }
      return { label: `Set field tag: ${screen}` };
    }
    case "RemoveArenaTrapAttr":
      return {
        block: { block: "move.clear-hazards", params: { bothSides: false }, isCharge },
        label: "Clear entry hazards",
      };
    case "RemoveScreensAttr":
      return {
        block: { block: "move.break-screens", params: {}, isCharge },
        label: "Shatter screens (Reflect/Light Screen/Veil)",
      };
    case "FixedDamageAttr": {
      const damage = typeof raw.damage === "number" ? raw.damage : 40;
      return {
        block: { block: "move.fixed-damage", params: { damage }, isCharge },
        label: `Deals exact ${damage} HP damage`,
      };
    }
    case "LevelDamageAttr":
      return {
        block: { block: "move.level-damage", params: {}, isCharge },
        label: "Deals damage equal to user's level",
      };
    case "TargetHalfHpDamageAttr":
      return { block: { block: "move.target-half-hp", params: {}, isCharge }, label: "Halves target's current HP" };
    case "MatchHpAttr":
      return { block: { block: "move.match-hp", params: {}, isCharge }, label: "Reduces target HP to match user HP" };
    case "UserHpDamageAttr":
      return {
        block: { block: "move.user-hp-damage", params: {}, isCharge },
        label: "Deals damage equal to user's remaining HP",
      };
    case "OneHitKOAttr":
      return { block: { block: "move.ohko", params: {}, isCharge }, label: "One-Hit KO" };
    case "SurviveDamageAttr":
      return {
        block: { block: "move.survive-1hp", params: {}, isCharge },
        label: "Always leaves target with at least 1 HP",
      };
    case "HpPowerAttr": {
      const maxPower = typeof raw.baseAtFullHp === "number" ? raw.baseAtFullHp : 150;
      return {
        block: { block: "move.user-hp-power", params: { maxPower }, isCharge },
        label: `Power scales with user HP (max ${maxPower})`,
      };
    }
    case "OpponentHighHpPowerAttr": {
      const maxPower = typeof raw.maxBasePower === "number" ? raw.maxBasePower : 120;
      return {
        block: { block: "move.target-hp-power", params: { maxPower }, isCharge },
        label: `Power scales with target HP (max ${maxPower})`,
      };
    }
    case "WeightPowerAttr":
      return { block: { block: "move.weight-power", params: {}, isCharge }, label: "Power scales with target weight" };
    case "CompareWeightPowerAttr":
      return {
        block: { block: "move.compare-weight-power", params: {}, isCharge },
        label: "Power scales with user/target weight ratio",
      };
    case "GyroBallPowerAttr":
      return {
        block: { block: "move.gyro-ball-power", params: {}, isCharge },
        label: "Power scales when user is slower (Gyro Ball)",
      };
    case "ElectroBallPowerAttr":
      return {
        block: { block: "move.electro-ball-power", params: {}, isCharge },
        label: "Power scales when user is faster (Electro Ball)",
      };
    case "PositiveStatStagePowerAttr":
      return {
        block: { block: "move.stat-boost-power", params: {}, isCharge },
        label: "+20 BP per positive user stat stage",
      };
    case "DefAtkAttr":
      return {
        block: { block: "move.use-def-as-atk", params: {}, isCharge },
        label: "Uses user's Defense as Attack stat",
      };
    case "TargetAtkUserAtkAttr":
      return { block: { block: "move.use-target-atk", params: {}, isCharge }, label: "Uses target's Attack stat" };
    case "DefDefAttr":
      return { block: { block: "move.hits-def", params: {}, isCharge }, label: "Targets physical Defense" };
    case "IgnoreOpponentStatStagesAttr":
      return {
        block: { block: "move.ignore-def-stages", params: {}, isCharge },
        label: "Ignores target defensive/evasion stat stages",
      };
    case "ConsecutiveUseDoublePowerAttr":
      return {
        block: { block: "move.consecutive-double-power", params: {}, isCharge },
        label: "Doubles power on consecutive uses",
      };
    case "FreezeDryAttr":
      return {
        block: { block: "move.super-effective-vs-type", params: { vsType: "WATER", multiplier: 2 }, isCharge },
        label: "Super-effective (2×) against Water-types",
      };
    case "DualTypeMoveAttr": {
      const secondType = enumName(PokemonType as unknown as Record<number, string>, raw.secondType, "FLYING");
      return {
        block: { block: "move.dual-type", params: { secondType }, isCharge },
        label: `Dual-type attack (+ ${secondType})`,
      };
    }
    case "FlyingTypeMultiplierAttr":
      return {
        block: { block: "move.dual-type", params: { secondType: "FLYING" }, isCharge },
        label: "Dual-type attack (+ FLYING)",
      };
    case "HitsSameTypeAttr":
      return {
        block: { block: "move.hits-same-type", params: {}, isCharge },
        label: "Hits same-type targets neutrally",
      };
    case "ResetStatsAttr": {
      const targetAll = Boolean(raw.targetAllPokemon);
      return {
        block: { block: "move.clear-stats", params: { targetAll }, isCharge },
        label: targetAll ? "Reset all stat stages on field" : "Reset target's stat stages",
      };
    }
    case "SpectralThiefAttr":
      return {
        block: { block: "move.steal-stats", params: {}, isCharge },
        label: "Steals target's positive stat boosts",
      };
    case "SwapStatStagesAttr": {
      const statsArr = Array.isArray(raw.stats)
        ? (raw.stats as number[]).map(s => STAT_KEY_BY_NUM[s]).filter(Boolean)
        : ["ATK", "DEF", "SPATK", "SPDEF", "SPD"];
      return {
        block: { block: "move.swap-stats", params: { stats: statsArr }, isCharge },
        label: `Swaps ${statsArr.join("/")} stages`,
      };
    }
    case "RemoveHeldItemAttr": {
      const berriesOnly = Boolean(raw.berriesOnly);
      return {
        block: { block: "move.remove-item", params: { berriesOnly }, isCharge },
        label: berriesOnly ? "Destroys target's Berry" : "Removes target's held item",
      };
    }
    case "StealHeldItemChanceAttr": {
      const chancePct = Math.round((typeof raw.chance === "number" ? raw.chance : 0.3) * 100);
      return {
        block: { block: "move.steal-item", params: { chancePct }, isCharge },
        label: `${chancePct}% chance to steal held item`,
      };
    }
    case "StealEatBerryAttr":
      return { block: { block: "move.eat-berry", params: {}, isCharge }, label: "Steals and eats target's Berry" };
    case "SuppressAbilitiesAttr":
      return { block: { block: "move.suppress-ability", params: {}, isCharge }, label: "Suppresses target's ability" };
    case "AbilityCopyAttr":
      return { block: { block: "move.copy-ability", params: {}, isCharge }, label: "Copies target's ability" };
    case "SwitchAbilitiesAttr":
      return { block: { block: "move.swap-ability", params: {}, isCharge }, label: "Swaps abilities with target" };
    case "MoneyAttr":
      return { block: { block: "move.pay-day", params: {}, isCharge }, label: "Scatters bonus prize money" };
    case "ThunderAccuracyAttr":
      return {
        block: { block: "move.weather-accuracy", params: { variant: "THUNDER" }, isCharge },
        label: "Never misses in Rain (50% in Sun)",
      };
    case "BlizzardAccuracyAttr":
      return {
        block: { block: "move.weather-accuracy", params: { variant: "BLIZZARD" }, isCharge },
        label: "Never misses in Snow/Hail",
      };
    case "AlwaysHitMinimizeAttr":
      return {
        block: { block: "move.always-hit-minimize", params: {}, isCharge },
        label: "Never misses Minimized targets",
      };
    case "RechargeAttr":
      return { block: { block: "move.recharge", params: {}, isCharge }, label: "Must recharge next turn" };
    case "SemiInvulnerableAttr": {
      const state = enumName(BattlerTagType as unknown as Record<number, string>, raw.tagType, "FLYING");
      const safe = SEMI_INVULNERABLE_NAMES.has(state) ? state : "FLYING";
      return {
        block: { block: "move.semi-invulnerable", params: { state: safe }, isCharge },
        label: `Semi-invulnerable during charge (${safe})`,
      };
    }
    case "WeatherInstantChargeAttr": {
      const weathers = Array.isArray(raw.weatherTypes) ? (raw.weatherTypes as number[]) : [];
      const weather = enumName(WeatherType as unknown as Record<number, string>, weathers[0], "SUNNY");
      return {
        block: { block: "move.weather-instant-charge", params: { weather }, isCharge },
        label: `Skips charge turn in ${weather}`,
      };
    }
    default:
      return { label: `${prettifyClassName(cls)} (signature mechanic)` };
  }
}

export function deconstructAllMoves(): DeconstructedMoveCatalog {
  const vocab = exportMoveVocabulary();
  const entries: DeconstructedMoveEntry[] = [];
  let totalAttrs = 0;
  let tier1MappedAttrs = 0;
  let tier2OnlyAttrs = 0;
  const distinctClasses = new Set<string>();

  for (let id = 1; id < allMoves.length; id++) {
    const move = allMoves[id];
    if (!move || !move.name || move.name === "-" || move.name.startsWith("Move ")) {
      continue;
    }

    const blocks: MoveBlockRef[] = [];
    const rawAttrs: DeconstructedRawAttr[] = [];

    const inspectList = (list: readonly MoveAttr[], isCharge: boolean) => {
      list.forEach((attr, index) => {
        if (!attr) {
          return;
        }
        const attrClass = attr.constructor?.name ?? "MoveAttr";
        // Skip internal Angel's Wrath ability-specific wrappers so we only surface real move mechanics
        if (attrClass.startsWith("AngelsWrath")) {
          return;
        }
        distinctClasses.add(attrClass);
        totalAttrs++;
        const mapped = mapAttrToBlock(attr, isCharge);
        if (mapped.block) {
          tier1MappedAttrs++;
          blocks.push(mapped.block);
        } else {
          tier2OnlyAttrs++;
        }
        rawAttrs.push({
          index,
          attrClass,
          isCharge,
          label: mapped.label,
          ...(mapped.block ? { mappedBlock: mapped.block.block } : {}),
          borrowable: true,
        });
      });
    };

    const chargeAttrs = (move as unknown as { chargeAttrs?: MoveAttr[] }).chargeAttrs;
    if (Array.isArray(chargeAttrs) && chargeAttrs.length > 0) {
      inspectList(chargeAttrs, true);
    }
    inspectList(move.attrs ?? [], false);

    const restrictions = (move as unknown as { restrictions?: readonly unknown[] }).restrictions;
    if (Array.isArray(restrictions) && restrictions.includes(consecutiveUseRestriction)) {
      blocks.push({ block: "move.no-consecutive-use", params: {}, isCharge: false });
    }

    // Upgrade MultiHitAttr + MultiHitPowerIncrementAttr pair into escalating: true
    const hasEscalation = (move.attrs ?? []).some(a => a?.constructor?.name === "MultiHitPowerIncrementAttr");
    if (hasEscalation) {
      const mh = blocks.find(b => b.block === "move.multi-hit");
      if (mh && mh.params) {
        mh.params.escalating = true;
      }
    }

    const rawChargeText = (move as unknown as { _chargeText?: string })._chargeText;
    entries.push({
      id: move.id,
      name: move.name,
      description: typeof move.effect === "string" ? move.effect : "",
      moveClass: resolveMoveClass(move),
      type: enumName(PokemonType as unknown as Record<number, string>, move.type, "NORMAL"),
      category: enumName(MoveCategory as unknown as Record<number, string>, move.category, "PHYSICAL"),
      power: move.power,
      accuracy: move.accuracy,
      pp: move.pp,
      priority: move.priority,
      chance: move.chance,
      target: enumName(MoveTarget as unknown as Record<number, string>, move.moveTarget, "NEAR_OTHER"),
      flags: decodeFlags(move),
      ...(typeof rawChargeText === "string" && rawChargeText.length > 0 ? { chargeText: rawChargeText } : {}),
      animId: move.id,
      blocks,
      rawAttrs,
    });
  }

  entries.sort((a, b) => a.id - b.id);

  return {
    version: 1,
    hash: vocab.hash,
    stats: {
      totalMoves: entries.length,
      totalAttrs,
      tier1MappedAttrs,
      tier2OnlyAttrs,
      distinctAttrClasses: distinctClasses.size,
    },
    moves: entries,
  };
}
