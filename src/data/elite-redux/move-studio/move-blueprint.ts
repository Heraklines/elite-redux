/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { BlockRef, CompositionRuleV2, ConditionNode } from "../ability-studio/vocabulary/composition-types";
import type { ItemEffectRef } from "../item-studio/item-blueprint";

/** Reserved ID band for Move Studio custom moves (clean gap after ER manual 6000-6999). */
export const CUSTOM_MOVE_ID_MIN = 7000;
export const CUSTOM_MOVE_ID_MAX = 7999;

export const MOVE_TYPE_NAMES = [
  "NORMAL",
  "FIGHTING",
  "FLYING",
  "POISON",
  "GROUND",
  "ROCK",
  "BUG",
  "GHOST",
  "STEEL",
  "FIRE",
  "WATER",
  "GRASS",
  "ELECTRIC",
  "PSYCHIC",
  "ICE",
  "DRAGON",
  "DARK",
  "FAIRY",
] as const;
export type MoveTypeName = (typeof MOVE_TYPE_NAMES)[number];

export const MOVE_CATEGORY_NAMES = ["PHYSICAL", "SPECIAL", "STATUS"] as const;
export type MoveCategoryName = (typeof MOVE_CATEGORY_NAMES)[number];

export const MOVE_CLASS_NAMES = [
  "AttackMove",
  "StatusMove",
  "SelfStatusMove",
  "ChargingAttackMove",
  "ChargingSelfStatusMove",
] as const;
export type MoveClassName = (typeof MOVE_CLASS_NAMES)[number];

export const MOVE_TARGET_NAMES = [
  "USER",
  "OTHER",
  "ALL_OTHERS",
  "NEAR_OTHER",
  "ALL_NEAR_OTHERS",
  "NEAR_ENEMY",
  "ALL_NEAR_ENEMIES",
  "RANDOM_NEAR_ENEMY",
  "ALL_ENEMIES",
  "ATTACKER",
  "NEAR_ALLY",
  "ALLY",
  "USER_OR_NEAR_ALLY",
  "USER_AND_ALLIES",
  "ALL",
  "USER_SIDE",
  "ENEMY_SIDE",
  "BOTH_SIDES",
  "PARTY",
  "CURSE",
] as const;
export type MoveTargetName = (typeof MOVE_TARGET_NAMES)[number];

export const MOVE_FLAG_NAMES = [
  "MAKES_CONTACT",
  "IGNORE_PROTECT",
  "SOUND_BASED",
  "HIDE_USER",
  "HIDE_TARGET",
  "BITING_MOVE",
  "PULSE_MOVE",
  "PUNCHING_MOVE",
  "SLICING_MOVE",
  "RECKLESS_MOVE",
  "BALLBOMB_MOVE",
  "POWDER_MOVE",
  "DANCE_MOVE",
  "WIND_MOVE",
  "TRIAGE_MOVE",
  "IGNORE_ABILITIES",
  "CHECK_ALL_HITS",
  "IGNORE_SUBSTITUTE",
  "REFLECTABLE",
  "GRAVITY",
  "AIR_BASED",
  "ARROW_BASED",
  "BONE_BASED",
  "DRILL_BASED",
  "FIELD_BASED",
  "HAMMER_BASED",
  "HORN_BASED",
  "KICKING_MOVE",
  "LUNAR_MOVE",
  "THROW_BASED",
  "WEATHER_BASED",
] as const;
export type MoveFlagName = (typeof MOVE_FLAG_NAMES)[number];

export const MOVE_ABILITY_MOMENTS = [
  "move.calc-power",
  "move.calc-type",
  "move.calc-accuracy",
  "move.calc-priority",
  "move.before-use",
  "move.on-hit",
  "move.on-crit",
  "move.on-ko",
  "move.on-miss",
] as const;
export type MoveAbilityMoment = (typeof MOVE_ABILITY_MOMENTS)[number];

export const MOVE_AURA_TARGETS = ["user", "target", "ally", "user-side", "enemy-side", "field"] as const;
export type MoveAuraTarget = (typeof MOVE_AURA_TARGETS)[number];

export const MOVE_AURA_DURATIONS = [
  "1-turn",
  "2-turns",
  "3-turns",
  "4-turns",
  "5-turns",
  "until-switch",
  "rest-of-battle",
] as const;
export type MoveAuraDuration = (typeof MOVE_AURA_DURATIONS)[number];

export const MOVE_ITEM_TRIGGERS = ["before-use", "on-hit", "on-crit", "on-ko"] as const;
export type MoveItemTrigger = (typeof MOVE_ITEM_TRIGGERS)[number];

export const MOVE_ITEM_TARGETS = ["user", "target", "party"] as const;
export type MoveItemTarget = (typeof MOVE_ITEM_TARGETS)[number];

/** Battle-safe Item Studio effects allowed inside custom moves (excludes permanent save/voucher mutators). */
export const BATTLE_SAFE_ITEM_CONSUMABLE_IDS = [
  "item.heal-hp-percent",
  "item.heal-hp-flat",
  "item.revive-percent",
  "item.cure-status",
  "item.pp-restore",
  "item.temp-stat-boost",
  "item.temp-crit-boost",
  "item.add-money",
  "item.boost-friendship",
  "item.change-tera-type",
  "item.add-pokeballs",
] as const;

export const BATTLE_SAFE_ITEM_PASSIVE_IDS = [
  "passive.money-multiplier",
  "passive.exp-multiplier",
  "passive.healing-multiplier",
  "passive.preserve-berry",
  "passive.copy-held-item",
  "passive.critical-catch",
] as const;

export const ALL_BATTLE_SAFE_ITEM_EFFECT_IDS: readonly string[] = [
  ...BATTLE_SAFE_ITEM_CONSUMABLE_IDS,
  ...BATTLE_SAFE_ITEM_PASSIVE_IDS,
];

/** Tier-1 parameterized native MoveAttr block. */
export interface MoveBlockRef {
  id?: string;
  block: string;
  params?: Record<string, unknown>;
  isCharge?: boolean;
}

/** Tier-2 donor attr borrowed directly from an existing vanilla/ER move. */
export interface BorrowedMoveAttrRef {
  id?: string;
  sourceMoveId: number;
  attrIndex: number;
  isCharge?: boolean;
  label?: string;
}

/** Layer 3: Move-lifecycle Ability Studio rule (uses all 143 conditions + 128 effects + 21 guards). */
export interface MoveAbilityHookSpec {
  id?: string;
  label?: string;
  moment: MoveAbilityMoment;
  /** Optional IF condition tree evaluated against the live move Frame. */
  if?: ConditionNode[];
  /** Optional guard IDs (once-per-battle, charges, cooldown, etc.). */
  guards?: readonly string[];
  /** Chance 1..100 (default 100). */
  chance?: number;
  /** For calc-power: multiplier (e.g. 1.5, 2.0) or additive bonus. */
  powerMultiplier?: number;
  powerAdd?: number;
  /** For calc-type: override type (or "USER_PRIMARY" / "USER_SECONDARY" / "TERA"). */
  overrideType?: MoveTypeName | "USER_PRIMARY" | "USER_SECONDARY" | "TERA";
  /** For calc-accuracy: override accuracy (-1 for never-miss, or 1..100). */
  overrideAccuracy?: number;
  /** For calc-priority: priority delta (-6..+6). */
  priorityDelta?: number;
  /** For event moments (before-use, on-hit, on-crit, on-ko, on-miss): Ability Studio DO effects. */
  do?: BlockRef[];
}

/** Layer 4: Timed Stance / Buff / Curse aura applying any Ability or Held-Item CompositionRuleV2[]. */
export interface MoveAuraSpec {
  id?: string;
  name: string;
  description?: string;
  target: MoveAuraTarget;
  duration: MoveAuraDuration;
  trigger: MoveItemTrigger;
  chance?: number;
  /** Optional source tag for UX display (e.g. imported from an ability or held item). */
  sourceLabel?: string;
  /** Full Ability Studio / Held Item Studio V2 rules active while the aura lasts. */
  rules: CompositionRuleV2[];
}

/** Layer 5: Battle-safe Item Studio effect triggered by a move. */
export interface MoveItemHookSpec {
  id?: string;
  trigger: MoveItemTrigger;
  target: MoveItemTarget;
  chance?: number;
  if?: ConditionNode[];
  effect: ItemEffectRef;
}

/** Visual recolor & motion transform layered on top of a reused move animation. */
export interface MoveAnimRecolorSpec {
  /** Hue rotation in degrees (-180..180, default 0). */
  hue?: number;
  /** Saturation multiplier (0..2.5, default 1, 0 = grayscale). */
  saturate?: number;
  /** Brightness multiplier (0.3..2.0, default 1). */
  brightness?: number;
  /** Optional hex tint color ("#rrggbb") blended onto VFX sprites. */
  tint?: string;
  /** Tint blend strength (0..1, default 0.7 when tint is set). */
  tintStrength?: number;
  /** Invert VFX sprite colors (void / cosmic negative-space effect). */
  invert?: boolean;
  /** Playback speed multiplier (0.5..2.0, default 1). */
  speed?: number;
  /** VFX sprite scale multiplier (0.5..2.0, default 1). */
  scale?: number;
  /** Extra rotation offset in degrees (-180..180, default 0). */
  angleOffset?: number;
  /** Overall opacity multiplier (0.2..1.0, default 1). */
  opacity?: number;
  /** Mirror VFX sprites horizontally (reverses slash/beam direction). */
  flipX?: boolean;
  /** Flip VFX sprites vertically. */
  flipY?: boolean;
  /** Force additive neon-energy blend mode on VFX sprites. */
  additive?: boolean;
  /** Optional multi-color tint palette (2-6 "#rrggbb" hex colors). Takes precedence over single `tint`. */
  colors?: string[];
  /** How `colors[]` is applied: "gradient" (multi-color gradient across sprites) or "cycle" (smoothly shifts across frames). Default "gradient". */
  colorMode?: "gradient" | "cycle";
}

/** One animation layer in a multi-layer custom move VFX composition (simultaneous or chained). */
export interface MoveAnimLayerSpec {
  /** Optional short label for this VFX layer (max 40 chars). */
  label?: string;
  /** Built-in PokéRogue / ER MoveId whose animation is reused for this layer (1..6999). */
  animSourceMoveId: number;
  /** Optional recolor / multi-color / transform spec for this layer. */
  recolor?: MoveAnimRecolorSpec;
  /** Delay in milliseconds before this layer begins (0..3000; 0 = play together). */
  delayMs?: number;
  /** Optional horizontal offset in battle pixels (-120..120). */
  offsetX?: number;
  /** Optional vertical offset in battle pixels (-120..120). */
  offsetY?: number;
}

export interface MoveLearnsetAssignments {
  levelUp?: Array<{ speciesId: number; level: number }>;
  eggMoves?: number[];
  tmCompatible?: number[];
}

export interface CustomMoveBlueprintV1 {
  version: 1;
  id: number;
  slug: string;
  name: string;
  description: string;
  mode: "custom" | "override";
  baseMoveId?: number;
  /** Core move fields */
  moveClass: MoveClassName;
  type: MoveTypeName;
  category: MoveCategoryName;
  power: number;
  accuracy: number;
  pp: number;
  priority: number;
  chance: number;
  target: MoveTargetName;
  flags: MoveFlagName[];
  /** Visual animation reuse & live recoloring (single or multi-layer) */
  animSourceMoveId?: number;
  animRecolor?: MoveAnimRecolorSpec;
  /** Optional multi-layer / sequenced animation stack (1..6 layers; layer 0 mirrors animSourceMoveId/animRecolor). */
  animLayers?: MoveAnimLayerSpec[];
  chargeAnimSourceMoveId?: number;
  chargeAnimRecolor?: MoveAnimRecolorSpec;
  /** Optional multi-layer / sequenced charge animation stack (1..6 layers). */
  chargeAnimLayers?: MoveAnimLayerSpec[];
  chargeText?: string;
  /** Unified 5-layer effect pipeline */
  nativeBlocks?: MoveBlockRef[];
  borrowedAttrs?: BorrowedMoveAttrRef[];
  abilityHooks?: MoveAbilityHookSpec[];
  auras?: MoveAuraSpec[];
  itemEffects?: MoveItemHookSpec[];
  /** Optional distribution assignments */
  learnsetAssignments?: MoveLearnsetAssignments;
}

export type CustomMoveCatalog = Record<string, CustomMoveBlueprintV1>;
