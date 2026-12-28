/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  ALL_BATTLE_SAFE_ITEM_EFFECT_IDS,
  MOVE_ABILITY_MOMENTS,
  MOVE_CATEGORY_NAMES,
  MOVE_CLASS_NAMES,
  MOVE_TYPE_NAMES,
  type MoveAbilityMoment,
  type MoveFlagName,
  type MoveTargetName,
} from "./move-blueprint";

export type MoveBlockCategory =
  | "damage"
  | "multi-crit"
  | "type"
  | "stats"
  | "status"
  | "healing"
  | "field"
  | "switch-protect"
  | "item-ability"
  | "charge-special";

export interface MoveParamOption {
  value: string | number;
  label: string;
}

export interface MoveParamSchema {
  key: string;
  label: string;
  type: "number" | "percent" | "boolean" | "select" | "multi-select" | "type" | "string";
  defaultValue: unknown;
  min?: number;
  max?: number;
  step?: number;
  options?: readonly MoveParamOption[];
  help?: string;
}

export interface MoveBlockDef {
  id: string;
  category: MoveBlockCategory;
  label: string;
  summary: string;
  attrClass: string;
  params: readonly MoveParamSchema[];
}

export interface MoveFlagMeta {
  id: MoveFlagName;
  label: string;
  group: "contact-weapon" | "elemental" | "rules";
  description: string;
  synergies: readonly string[];
}

export interface MoveTargetMeta {
  id: MoveTargetName;
  label: string;
  group: "foe" | "self-ally" | "field";
}

export interface MoveMomentMeta {
  id: MoveAbilityMoment;
  label: string;
  kind: "calc" | "event";
  description: string;
}

export const STAT_OPTIONS: readonly MoveParamOption[] = [
  { value: "ATK", label: "Attack" },
  { value: "DEF", label: "Defense" },
  { value: "SPATK", label: "Sp. Atk" },
  { value: "SPDEF", label: "Sp. Def" },
  { value: "SPD", label: "Speed" },
  { value: "ACC", label: "Accuracy" },
  { value: "EVA", label: "Evasion" },
];

export const STATUS_OPTIONS: readonly MoveParamOption[] = [
  { value: "BURN", label: "Burn" },
  { value: "PARALYSIS", label: "Paralysis" },
  { value: "POISON", label: "Poison" },
  { value: "TOXIC", label: "Badly Poisoned (Toxic)" },
  { value: "SLEEP", label: "Sleep" },
  { value: "FREEZE", label: "Freeze" },
  { value: "FROSTBITE", label: "Frostbite (ER)" },
  { value: "BLEED", label: "Bleed (ER)" },
];

export const WEATHER_OPTIONS: readonly MoveParamOption[] = [
  { value: "SUNNY", label: "Harsh Sunlight" },
  { value: "RAIN", label: "Rain" },
  { value: "SANDSTORM", label: "Sandstorm" },
  { value: "SNOW", label: "Snow" },
  { value: "HAIL", label: "Hail" },
  { value: "HARSH_SUN", label: "Extremely Harsh Sunlight" },
  { value: "HEAVY_RAIN", label: "Heavy Rain" },
  { value: "STRONG_WINDS", label: "Strong Winds" },
  { value: "FOG", label: "Fog" },
  { value: "TEMPEST_STORM", label: "Tempest Storm" },
  { value: "SNOWY_WRATH", label: "Snowy Wrath" },
];

export const TERRAIN_OPTIONS: readonly MoveParamOption[] = [
  { value: "ELECTRIC", label: "Electric Terrain" },
  { value: "GRASSY", label: "Grassy Terrain" },
  { value: "MISTY", label: "Misty Terrain" },
  { value: "PSYCHIC", label: "Psychic Terrain" },
  { value: "TOXIC", label: "Toxic Terrain" },
];

export const HAZARD_OPTIONS: readonly MoveParamOption[] = [
  { value: "STEALTH_ROCK", label: "Stealth Rock" },
  { value: "SPIKES", label: "Spikes" },
  { value: "TOXIC_SPIKES", label: "Toxic Spikes" },
  { value: "STICKY_WEB", label: "Sticky Web" },
];

export const SCREEN_OPTIONS: readonly MoveParamOption[] = [
  { value: "REFLECT", label: "Reflect (Physical halving)" },
  { value: "LIGHT_SCREEN", label: "Light Screen (Special halving)" },
  { value: "AURORA_VEIL", label: "Aurora Veil (Both)" },
  { value: "TAILWIND", label: "Tailwind (2x Speed)" },
  { value: "SAFEGUARD", label: "Safeguard (Status immunity)" },
  { value: "MIST", label: "Mist (Stat drop immunity)" },
  { value: "LUCKY_CHANT", label: "Lucky Chant (Crit immunity)" },
  { value: "TRICK_ROOM", label: "Trick Room (Speed reversed)" },
  { value: "GRAVITY", label: "Gravity (Grounds all)" },
  { value: "WONDER_ROOM", label: "Wonder Room (Swap Def/SpDef)" },
  { value: "MAGIC_ROOM", label: "Magic Room (Suppress items)" },
];

export const TRAP_TAG_OPTIONS: readonly MoveParamOption[] = [
  { value: "BIND", label: "Bind" },
  { value: "WRAP", label: "Wrap" },
  { value: "FIRE_SPIN", label: "Fire Spin" },
  { value: "WHIRLPOOL", label: "Whirlpool" },
  { value: "CLAMP", label: "Clamp" },
  { value: "SAND_TOMB", label: "Sand Tomb" },
  { value: "MAGMA_STORM", label: "Magma Storm" },
  { value: "INFESTATION", label: "Infestation" },
  { value: "SNAP_TRAP", label: "Snap Trap" },
  { value: "THUNDER_CAGE", label: "Thunder Cage" },
];

export const BATTLER_TAG_OPTIONS: readonly MoveParamOption[] = [
  { value: "TAUNT", label: "Taunt (No Status moves)" },
  { value: "ENCORE", label: "Encore (Lock last move)" },
  { value: "TORMENT", label: "Torment (No repeat moves)" },
  { value: "DISABLE", label: "Disable (Block last move)" },
  { value: "HEAL_BLOCK", label: "Heal Block" },
  { value: "EMBARGO", label: "Embargo (Block items)" },
  { value: "YAWN", label: "Drowsy (Sleep next turn)" },
  { value: "PERISH_SONG", label: "Perish Song (3-turn countdown)" },
  { value: "SALT_CURED", label: "Salt Cure (1/8 HP, 1/4 vs Water/Steel)" },
  { value: "NO_RETREAT", label: "No Retreat (Trapped)" },
  { value: "CURSED", label: "Curse (1/4 HP per turn)" },
  { value: "NIGHTMARE", label: "Nightmare (1/4 HP while asleep)" },
  { value: "INGRAIN", label: "Ingrain (Heal 1/16, rooted)" },
  { value: "AQUA_RING", label: "Aqua Ring (Heal 1/16)" },
  { value: "MAGNET_RISEN", label: "Magnet Rise (Ground immunity)" },
  { value: "FOCUS_ENERGY", label: "Focus Energy (+2 Crit stage)" },
  { value: "DRAGON_CHEER", label: "Dragon Cheer (+Crit stage)" },
  { value: "CHARGED", label: "Charged (2x next Electric move)" },
  { value: "ROOSTED", label: "Roosted (Lose Flying until turn end)" },
  { value: "TAR_SHOT", label: "Tar Shot (Weak to Fire)" },
  { value: "OCTOLOCK", label: "Octolock (-1 Def/SpDef each turn)" },
  { value: "SYRUP_BOMB", label: "Syrup Bomb (-1 Speed each turn)" },
  { value: "DROWSY", label: "Drowsy" },
  { value: "ER_DRENCHED", label: "Drenched (Water-type added, ER)" },
  { value: "ER_BLEED", label: "Bleed (ER — 1/8 HP chip, double on move)" },
];

export const PROTECT_TAG_OPTIONS: readonly MoveParamOption[] = [
  { value: "PROTECTED", label: "Protect (Blocks all)" },
  { value: "SPIKY_SHIELD", label: "Spiky Shield (1/8 chip on contact)" },
  { value: "KINGS_SHIELD", label: "King's Shield (-1 Atk on contact)" },
  { value: "BANEFUL_BUNKER", label: "Baneful Bunker (Poisons on contact)" },
  { value: "SILK_TRAP", label: "Silk Trap (-1 Speed on contact)" },
  { value: "BURNING_BULWARK", label: "Burning Bulwark (Burns on contact)" },
  { value: "OBSTRUCT", label: "Obstruct (-2 Def on contact)" },
  { value: "ENDURING", label: "Endure (Survive at 1 HP)" },
];

export const SEMI_INVULNERABLE_OPTIONS: readonly MoveParamOption[] = [
  { value: "FLYING", label: "Sky (Fly / Bounce)" },
  { value: "UNDERGROUND", label: "Underground (Dig)" },
  { value: "UNDERWATER", label: "Underwater (Dive)" },
  { value: "HIDDEN", label: "Shadow Realm (Phantom Force)" },
];

export const MULTI_HIT_OPTIONS: readonly MoveParamOption[] = [
  { value: "TWO", label: "2 Hits (Double Kick / Dual Wingbeat)" },
  { value: "THREE", label: "3 Hits (Surging Strikes / Triple Dive)" },
  { value: "TWO_TO_FIVE", label: "2–5 Hits (Bullet Seed / Icicle Spear)" },
  { value: "TEN", label: "Up to 10 Hits (Population Bomb)" },
  { value: "BEAT_UP", label: "Hits Per Healthy Ally (Beat Up)" },
];

export const MOVE_BLOCK_CATEGORIES: ReadonlyArray<{ id: MoveBlockCategory; label: string; icon: string }> = [
  { id: "damage", label: "Damage & Power Scaling", icon: "💥" },
  { id: "multi-crit", label: "Multi-Hit & Criticals", icon: "⚡" },
  { id: "type", label: "Type & Effectiveness", icon: "🔮" },
  { id: "stats", label: "Stat Stages", icon: "📈" },
  { id: "status", label: "Status & Disruption", icon: "☠️" },
  { id: "healing", label: "Healing, Drain & Recoil", icon: "💚" },
  { id: "field", label: "Weather, Terrain & Field", icon: "🌦️" },
  { id: "switch-protect", label: "Pivot, Switch & Protect", icon: "🛡️" },
  { id: "item-ability", label: "Items, Abilities & Accuracy", icon: "🎒" },
  { id: "charge-special", label: "Charge & Special Rules", icon: "⏳" },
];

export const MOVE_BLOCK_REGISTRY: readonly MoveBlockDef[] = [
  // ---- Damage & Power Scaling ----
  {
    id: "move.fixed-damage",
    category: "damage",
    label: "Fixed HP Damage",
    summary: "Deals an exact fixed amount of HP damage (Dragon Rage / Sonic Boom).",
    attrClass: "FixedDamageAttr",
    params: [{ key: "damage", label: "Fixed Damage", type: "number", defaultValue: 40, min: 1, max: 999 }],
  },
  {
    id: "move.level-damage",
    category: "damage",
    label: "Level-Based Damage",
    summary: "Deals exact damage equal to the user's level (Seismic Toss / Night Shade).",
    attrClass: "LevelDamageAttr",
    params: [],
  },
  {
    id: "move.target-half-hp",
    category: "damage",
    label: "Halve Target Current HP",
    summary: "Cuts target's current HP in half (Super Fang / Nature's Madness).",
    attrClass: "TargetHalfHpDamageAttr",
    params: [],
  },
  {
    id: "move.match-hp",
    category: "damage",
    label: "Match User HP (Endeavor)",
    summary: "Reduces target's HP to match the user's current HP.",
    attrClass: "MatchHpAttr",
    params: [],
  },
  {
    id: "move.user-hp-damage",
    category: "damage",
    label: "Deal User's Remaining HP",
    summary: "Deals damage equal to the user's current HP (Final Gambit).",
    attrClass: "UserHpDamageAttr",
    params: [],
  },
  {
    id: "move.ohko",
    category: "damage",
    label: "One-Hit KO",
    summary: "Instantly KOs target with level-scaled accuracy (Guillotine / Sheer Cold).",
    attrClass: "OneHitKOAttr",
    params: [],
  },
  {
    id: "move.survive-1hp",
    category: "damage",
    label: "Leave Target at 1 HP",
    summary: "Cannot KO the target; always leaves at least 1 HP (False Swipe).",
    attrClass: "SurviveDamageAttr",
    params: [],
  },
  {
    id: "move.user-hp-power",
    category: "damage",
    label: "Scale Power With User HP",
    summary: "Base power scales linearly with user's remaining HP % (Eruption / Water Spout).",
    attrClass: "HpPowerAttr",
    params: [{ key: "maxPower", label: "Max Power at Full HP", type: "number", defaultValue: 150, min: 10, max: 300 }],
  },
  {
    id: "move.target-hp-power",
    category: "damage",
    label: "Scale Power With Target HP",
    summary: "Higher power when target has more HP remaining (Crush Grip / Wring Out).",
    attrClass: "OpponentHighHpPowerAttr",
    params: [{ key: "maxPower", label: "Max Base Power", type: "number", defaultValue: 120, min: 10, max: 300 }],
  },
  {
    id: "move.weight-power",
    category: "damage",
    label: "Target Weight Power (Grass Knot)",
    summary: "Power scales from 20 to 120 based on the target's weight.",
    attrClass: "WeightPowerAttr",
    params: [],
  },
  {
    id: "move.compare-weight-power",
    category: "damage",
    label: "Weight Ratio Power (Heavy Slam)",
    summary: "Power scales from 40 to 120 based on how much heavier the user is than the target.",
    attrClass: "CompareWeightPowerAttr",
    params: [],
  },
  {
    id: "move.gyro-ball-power",
    category: "damage",
    label: "Slower = Stronger (Gyro Ball)",
    summary: "Deals higher damage the slower the user is compared to the target (up to 150 BP).",
    attrClass: "GyroBallPowerAttr",
    params: [],
  },
  {
    id: "move.electro-ball-power",
    category: "damage",
    label: "Faster = Stronger (Electro Ball)",
    summary: "Deals higher damage the faster the user is compared to the target (up to 150 BP).",
    attrClass: "ElectroBallPowerAttr",
    params: [],
  },
  {
    id: "move.stat-boost-power",
    category: "damage",
    label: "Boosted by User Stat Stages (Stored Power)",
    summary: "+20 Base Power for every positive stat stage on the user.",
    attrClass: "PositiveStatStagePowerAttr",
    params: [],
  },
  {
    id: "move.use-def-as-atk",
    category: "damage",
    label: "Uses Defense Instead of Attack (Body Press)",
    summary: "Calculates damage using the user's Defense stat instead of Attack.",
    attrClass: "DefAtkAttr",
    params: [],
  },
  {
    id: "move.use-target-atk",
    category: "damage",
    label: "Uses Target's Attack (Foul Play)",
    summary: "Calculates damage using the target's Attack stat and stages.",
    attrClass: "TargetAtkUserAtkAttr",
    params: [],
  },
  {
    id: "move.hits-def",
    category: "damage",
    label: "Targets Physical Defense (Psyshock)",
    summary: "Special attack that calculates damage against the target's physical Defense.",
    attrClass: "DefDefAttr",
    params: [],
  },
  {
    id: "move.ignore-def-stages",
    category: "damage",
    label: "Ignore Target Defense & Evasion Stages",
    summary: "Ignores the target's defensive & evasion stat changes (Sacred Sword / Darkest Lariat).",
    attrClass: "IgnoreOpponentStatStagesAttr",
    params: [],
  },
  {
    id: "move.consecutive-double-power",
    category: "damage",
    label: "Escalates on Consecutive Uses (Rollout / Fury Cutter)",
    summary: "Doubles power on each consecutive successful hit.",
    attrClass: "ConsecutiveUseDoublePowerAttr",
    params: [],
  },
  {
    id: "move.conditional-power",
    category: "damage",
    label: "Conditional Power Multiplier",
    summary: "Multiplies base power when a battle condition is met (Facade, Venoshock, Brine, Hex, etc.).",
    attrClass: "MovePowerMultiplierAttr",
    params: [
      {
        key: "condition",
        label: "When Condition",
        type: "select",
        defaultValue: "TARGET_STATUSED",
        options: [
          { value: "USER_STATUSED", label: "User has a status condition (Facade)" },
          { value: "TARGET_STATUSED", label: "Target has any status condition (Hex)" },
          { value: "TARGET_POISONED", label: "Target is Poisoned / Toxic (Venoshock)" },
          { value: "TARGET_BELOW_HALF", label: "Target is below 50% HP (Brine)" },
          { value: "USER_BELOW_HALF", label: "User is below 50% HP" },
          { value: "USER_ACTED_FIRST", label: "User moves first (Bolt Beak / Fishious Rend)" },
          { value: "TARGET_ACTED_FIRST", label: "Target already moved / damaged user (Avalanche / Payback)" },
          { value: "TARGET_HAS_ITEM", label: "Target holds an item (Knock Off)" },
          { value: "USER_NO_ITEM", label: "User holds no item (Acrobatics)" },
          { value: "ANY_WEATHER", label: "Any Weather is active (Weather Ball)" },
          { value: "ANY_TERRAIN", label: "Any Terrain is active" },
        ],
      },
      { key: "multiplier", label: "Power Multiplier", type: "number", defaultValue: 2, min: 0.25, max: 4, step: 0.25 },
    ],
  },

  // ---- Multi-Hit & Criticals ----
  {
    id: "move.multi-hit",
    category: "multi-crit",
    label: "Multi-Hit Attack",
    summary: "Strikes multiple times in a single turn.",
    attrClass: "MultiHitAttr",
    params: [
      { key: "hitType", label: "Hit Pattern", type: "select", defaultValue: "TWO_TO_FIVE", options: MULTI_HIT_OPTIONS },
      { key: "escalating", label: "Escalate Power Each Hit (Triple Axel)", type: "boolean", defaultValue: false },
    ],
  },
  {
    id: "move.high-crit",
    category: "multi-crit",
    label: "High Critical-Hit Ratio (+1 Stage)",
    summary: "Increases critical-hit stage by +1 (Leaf Blade / Stone Edge / Night Slash).",
    attrClass: "HighCritAttr",
    params: [],
  },
  {
    id: "move.always-crit",
    category: "multi-crit",
    label: "Always Critical Hit",
    summary: "Guaranteed critical hit unless blocked by Battle Armor / Shell Armor (Wicked Blow / Flower Trick).",
    attrClass: "CritOnlyAttr",
    params: [],
  },
  {
    id: "move.crit-below-half",
    category: "multi-crit",
    label: "Always Crits When Target Below 50% HP",
    summary: "Guaranteed critical hit if the target is at or below half HP (ER Merciless-style).",
    attrClass: "ErCritBelowHalfHpAttr",
    params: [],
  },

  // ---- Type & Effectiveness ----
  {
    id: "move.super-effective-vs-type",
    category: "type",
    label: "Super-Effective vs Chosen Type (Freeze-Dry)",
    summary: "Overrides effectiveness against a chosen type to 2× super-effective (or custom multiplier).",
    attrClass: "MoveTypeChartOverrideAttr",
    params: [
      { key: "vsType", label: "Target Type", type: "type", defaultValue: "WATER" },
      {
        key: "multiplier",
        label: "Multiplier vs That Type",
        type: "number",
        defaultValue: 2,
        min: 0.5,
        max: 4,
        step: 0.5,
      },
    ],
  },
  {
    id: "move.dual-type",
    category: "type",
    label: "Dual-Type Attack (Flying Press)",
    summary: "Calculates effectiveness using BOTH the move's primary type AND a second type simultaneously.",
    attrClass: "DualTypeMoveAttr",
    params: [{ key: "secondType", label: "Second Type", type: "type", defaultValue: "FLYING" }],
  },
  {
    id: "move.hits-same-type",
    category: "type",
    label: "Ignores Same-Type Resistance / Immunity",
    summary: "Hits targets sharing the move's type neutrally (Thousand Arrows / ER Piercing moves).",
    attrClass: "HitsSameTypeAttr",
    params: [],
  },
  {
    id: "move.match-user-type",
    category: "type",
    label: "Matches User's Primary Type (Revelation Dance)",
    summary: "Dynamically changes this move's type to match the user's primary type.",
    attrClass: "VariableMoveTypeAttr",
    params: [
      {
        key: "slot",
        label: "User Type Slot",
        type: "select",
        defaultValue: "PRIMARY",
        options: [
          { value: "PRIMARY", label: "User's Primary Type" },
          { value: "SECONDARY", label: "User's Secondary Type (or Primary)" },
        ],
      },
    ],
  },

  // ---- Stat Stages ----
  {
    id: "move.stat-change",
    category: "stats",
    label: "Modify Stat Stages",
    summary: "Raises or lowers one or more stat stages on the user or target.",
    attrClass: "StatStageChangeAttr",
    params: [
      { key: "stats", label: "Stats", type: "multi-select", defaultValue: ["ATK"], options: STAT_OPTIONS },
      { key: "stages", label: "Stage Delta (-6 to +6)", type: "number", defaultValue: 1, min: -6, max: 6 },
      { key: "selfTarget", label: "Affects User (Off = Affects Target)", type: "boolean", defaultValue: true },
    ],
  },
  {
    id: "move.cut-hp-boost",
    category: "stats",
    label: "Sacrifice HP for Stat Boost (Belly Drum / Clangorous Soul)",
    summary: "Cuts a percentage of the user's max HP to raise chosen stat stages.",
    attrClass: "CutHpStatStageBoostAttr",
    params: [
      {
        key: "stats",
        label: "Stats",
        type: "multi-select",
        defaultValue: ["ATK", "DEF", "SPATK", "SPDEF", "SPD"],
        options: STAT_OPTIONS,
      },
      { key: "stages", label: "Stages Gained", type: "number", defaultValue: 1, min: 1, max: 6 },
      { key: "hpCostPct", label: "Max HP Cost (%)", type: "percent", defaultValue: 33, min: 10, max: 75 },
    ],
  },
  {
    id: "move.clear-stats",
    category: "stats",
    label: "Reset Stat Stages (Haze / Clear Smog)",
    summary: "Clears all stat changes on the target or on every active Pokémon.",
    attrClass: "ResetStatsAttr",
    params: [
      {
        key: "targetAll",
        label: "Reset All Pokémon on Field (Off = Target Only)",
        type: "boolean",
        defaultValue: true,
      },
    ],
  },
  {
    id: "move.steal-stats",
    category: "stats",
    label: "Steal Positive Stat Boosts (Spectral Thief)",
    summary: "Steals the target's positive stat boosts before dealing damage.",
    attrClass: "SpectralThiefAttr",
    params: [],
  },
  {
    id: "move.swap-stats",
    category: "stats",
    label: "Swap Stat Stages (Heart Swap / Power Swap)",
    summary: "Swaps chosen stat stage changes between user and target.",
    attrClass: "SwapStatStagesAttr",
    params: [
      {
        key: "stats",
        label: "Stats to Swap",
        type: "multi-select",
        defaultValue: ["ATK", "DEF", "SPATK", "SPDEF", "SPD"],
        options: STAT_OPTIONS,
      },
    ],
  },

  // ---- Status & Disruption ----
  {
    id: "move.status",
    category: "status",
    label: "Inflict Status Condition",
    summary: "Applies Burn, Paralysis, Poison, Toxic, Sleep, Freeze, or Frostbite (uses move Secondary Chance).",
    attrClass: "StatusEffectAttr",
    params: [
      { key: "status", label: "Status", type: "select", defaultValue: "BURN", options: STATUS_OPTIONS },
      { key: "selfTarget", label: "Inflict on User", type: "boolean", defaultValue: false },
      { key: "ignoreImmunity", label: "Ignore Type Immunity (Corrosion / ER)", type: "boolean", defaultValue: false },
    ],
  },
  {
    id: "move.flinch",
    category: "status",
    label: "Flinch Target",
    summary: "May cause the target to flinch (uses move Secondary Chance; requires moving first).",
    attrClass: "FlinchAttr",
    params: [],
  },
  {
    id: "move.confuse",
    category: "status",
    label: "Confuse",
    summary: "Confuses the target (or the user if Self Target is checked).",
    attrClass: "ConfuseAttr",
    params: [{ key: "selfTarget", label: "Confuse User", type: "boolean", defaultValue: false }],
  },
  {
    id: "move.trap",
    category: "status",
    label: "Binding Trap (4–5 Turns)",
    summary: "Traps the target and deals 1/8 max HP chip damage per turn.",
    attrClass: "TrapAttr",
    params: [
      { key: "tag", label: "Trap Flavor", type: "select", defaultValue: "FIRE_SPIN", options: TRAP_TAG_OPTIONS },
    ],
  },
  {
    id: "move.leech-seed",
    category: "status",
    label: "Plant Leech Seed",
    summary: "Drains 1/8 max HP from the target each turn to heal the user's side.",
    attrClass: "LeechSeedAttr",
    params: [],
  },
  {
    id: "move.battler-tag",
    category: "status",
    label: "Apply Volatile / Battler Condition",
    summary: "Applies Taunt, Encore, Salt Cure, Yawn, Perish Song, Focus Energy, Aqua Ring, Tar Shot, etc.",
    attrClass: "AddBattlerTagAttr",
    params: [
      { key: "tag", label: "Condition", type: "select", defaultValue: "TAUNT", options: BATTLER_TAG_OPTIONS },
      { key: "selfTarget", label: "Applies to User (Off = Target)", type: "boolean", defaultValue: false },
      { key: "turns", label: "Duration (0 = Default)", type: "number", defaultValue: 0, min: 0, max: 10 },
    ],
  },

  // ---- Healing, Drain & Recoil ----
  {
    id: "move.drain",
    category: "healing",
    label: "Drain HP on Hit (Giga Drain / Drain Punch)",
    summary: "Restores HP to the user equal to a percentage of damage dealt.",
    attrClass: "HitHealAttr",
    params: [
      { key: "ratioPct", label: "Heal % of Damage Dealt", type: "percent", defaultValue: 50, min: 10, max: 100 },
    ],
  },
  {
    id: "move.recoil",
    category: "healing",
    label: "Recoil Damage (Brave Bird / Flare Blitz)",
    summary: "User takes recoil damage based on damage dealt or user max HP.",
    attrClass: "RecoilAttr",
    params: [
      { key: "ratioPct", label: "Recoil %", type: "percent", defaultValue: 33, min: 5, max: 100 },
      { key: "useMaxHp", label: "% of User Max HP (Off = % of Damage Dealt)", type: "boolean", defaultValue: false },
      { key: "unblockable", label: "Ignore Rock Head / Magic Guard", type: "boolean", defaultValue: false },
    ],
  },
  {
    id: "move.heal",
    category: "healing",
    label: "Direct HP Heal (Recover / Roost)",
    summary: "Restores a percentage of max HP to the user or target.",
    attrClass: "HealAttr",
    params: [
      { key: "ratioPct", label: "Heal % of Max HP", type: "percent", defaultValue: 50, min: 10, max: 100 },
      { key: "selfTarget", label: "Heals User (Off = Heals Target)", type: "boolean", defaultValue: true },
    ],
  },
  {
    id: "move.heal-ally-only",
    category: "healing",
    label: "Heal Ally Instead of Damage (Pollen Puff)",
    summary: "When the target is the user's ally, heals it by a percentage of its max HP.",
    attrClass: "HealOnAllyAttr",
    params: [{ key: "ratioPct", label: "Heal % of Max HP", type: "percent", defaultValue: 25, min: 10, max: 100 }],
  },
  {
    id: "move.weather-heal",
    category: "healing",
    label: "Weather-Scaled Heal (Morning Sun / Moonlight)",
    summary: "Heals 50% HP normally, 66% in Sun, and 25% in Rain/Sand/Snow.",
    attrClass: "PlantHealAttr",
    params: [],
  },
  {
    id: "move.wish",
    category: "healing",
    label: "Delayed Wish Heal (Next Turn)",
    summary: "Heals the Pokémon in the user's slot for 50% of the user's max HP next turn.",
    attrClass: "WishAttr",
    params: [],
  },
  {
    id: "move.cure-party-status",
    category: "healing",
    label: "Cure Whole Party Status (Heal Bell / Aromatherapy)",
    summary: "Removes all major status conditions from the user's entire team.",
    attrClass: "PartyStatusCureAttr",
    params: [],
  },
  {
    id: "move.revival-blessing",
    category: "healing",
    label: "Revive Fainted Ally (Revival Blessing)",
    summary: "Revives a fainted party member with half HP.",
    attrClass: "RevivalBlessingAttr",
    params: [],
  },
  {
    id: "move.sacrificial",
    category: "healing",
    label: "User Faints on Use (Explosion / Memento)",
    summary: "User faints immediately after executing the move.",
    attrClass: "SacrificialAttr",
    params: [{ key: "onHitOnly", label: "Only Faint if Move Hits", type: "boolean", defaultValue: false }],
  },

  // ---- Weather, Terrain, Hazards & Screens ----
  {
    id: "move.set-weather",
    category: "field",
    label: "Set Weather",
    summary: "Summons Sun, Rain, Sandstorm, Snow, or Primal Weather.",
    attrClass: "WeatherChangeAttr",
    params: [{ key: "weather", label: "Weather", type: "select", defaultValue: "RAIN", options: WEATHER_OPTIONS }],
  },
  {
    id: "move.clear-weather",
    category: "field",
    label: "Clear Active Weather",
    summary: "Removes the current battle weather.",
    attrClass: "ClearWeatherAttr",
    params: [],
  },
  {
    id: "move.set-terrain",
    category: "field",
    label: "Set Terrain",
    summary: "Sets Electric, Grassy, Misty, or Psychic Terrain.",
    attrClass: "TerrainChangeAttr",
    params: [
      { key: "terrain", label: "Terrain", type: "select", defaultValue: "ELECTRIC", options: TERRAIN_OPTIONS },
      { key: "turns", label: "Turns (0 = Standard 5)", type: "number", defaultValue: 0, min: 0, max: 10 },
    ],
  },
  {
    id: "move.clear-terrain",
    category: "field",
    label: "Clear Active Terrain",
    summary: "Destroys the current battle terrain (Ice Spinner / Steel Roller).",
    attrClass: "ClearTerrainAttr",
    params: [],
  },
  {
    id: "move.set-hazard",
    category: "field",
    label: "Set Entry Hazard",
    summary: "Places Stealth Rock, Spikes, Toxic Spikes, or Sticky Web on the enemy side.",
    attrClass: "AddArenaTrapTagAttr",
    params: [{ key: "hazard", label: "Hazard", type: "select", defaultValue: "STEALTH_ROCK", options: HAZARD_OPTIONS }],
  },
  {
    id: "move.clear-hazards",
    category: "field",
    label: "Clear Entry Hazards (Rapid Spin / Defog)",
    summary: "Removes entry hazards from the user's side or both sides.",
    attrClass: "RemoveArenaTrapAttr",
    params: [
      { key: "bothSides", label: "Clear Both Sides (Off = User Side Only)", type: "boolean", defaultValue: false },
    ],
  },
  {
    id: "move.set-screen",
    category: "field",
    label: "Set Screen, Tailwind, or Room",
    summary: "Sets Reflect, Light Screen, Aurora Veil, Tailwind, Trick Room, Gravity, etc.",
    attrClass: "AddArenaTagAttr",
    params: [
      { key: "screen", label: "Field Effect", type: "select", defaultValue: "TAILWIND", options: SCREEN_OPTIONS },
      { key: "turns", label: "Turn Duration", type: "number", defaultValue: 5, min: 1, max: 10 },
      { key: "selfSide", label: "User Side (Off = Whole Field / Target Side)", type: "boolean", defaultValue: true },
    ],
  },
  {
    id: "move.break-screens",
    category: "field",
    label: "Shatter Screens (Brick Break / Psychic Fangs)",
    summary: "Destroys Reflect, Light Screen, and Aurora Veil on the target's side before hitting.",
    attrClass: "RemoveScreensAttr",
    params: [],
  },

  // ---- Switch, Pivot & Protect ----
  {
    id: "move.self-switch",
    category: "switch-protect",
    label: "Pivot Switch-Out (U-turn / Volt Switch / Baton Pass)",
    summary: "Switches the user out after the move lands.",
    attrClass: "ForceSwitchOutAttr",
    params: [
      { key: "batonPass", label: "Pass Stat Stages & Substitutes (Baton Pass)", type: "boolean", defaultValue: false },
    ],
  },
  {
    id: "move.force-switch",
    category: "switch-protect",
    label: "Force Target Switch (Roar / Dragon Tail)",
    summary: "Phazes the target out and drags in a random ally.",
    attrClass: "ForceSwitchOutAttr",
    params: [],
  },
  {
    id: "move.protect",
    category: "switch-protect",
    label: "Protect / Shield / Endure",
    summary: "Shields the user for the turn (with optional contact retaliation effect).",
    attrClass: "ProtectAttr",
    params: [
      {
        key: "variant",
        label: "Shield Variant",
        type: "select",
        defaultValue: "PROTECTED",
        options: PROTECT_TAG_OPTIONS,
      },
    ],
  },
  {
    id: "move.substitute",
    category: "switch-protect",
    label: "Create Substitute (or Shed Tail)",
    summary: "Spends max HP to put up a protective Substitute decoy.",
    attrClass: "AddSubstituteAttr",
    params: [
      { key: "hpCostPct", label: "HP Cost (%)", type: "percent", defaultValue: 25, min: 10, max: 75 },
      { key: "passable", label: "Shed Tail Pivot Switch", type: "boolean", defaultValue: false },
    ],
  },
  {
    id: "move.destiny-bond",
    category: "switch-protect",
    label: "Destiny Bond",
    summary: "If the user is KO'd before its next move, the attacker faints too.",
    attrClass: "DestinyBondAttr",
    params: [],
  },

  // ---- Items, Abilities & Accuracy ----
  {
    id: "move.remove-item",
    category: "item-ability",
    label: "Knock Off / Remove Held Item",
    summary: "Strips the target's held item (optionally berries only like Incinerate).",
    attrClass: "RemoveHeldItemAttr",
    params: [{ key: "berriesOnly", label: "Berries Only (Incinerate)", type: "boolean", defaultValue: false }],
  },
  {
    id: "move.steal-item",
    category: "item-ability",
    label: "Steal Held Item (Thief / Covet)",
    summary: "Chance to steal a held item from the target.",
    attrClass: "StealHeldItemChanceAttr",
    params: [{ key: "chancePct", label: "Steal Chance (%)", type: "percent", defaultValue: 30, min: 5, max: 100 }],
  },
  {
    id: "move.eat-berry",
    category: "item-ability",
    label: "Steal & Eat Target's Berry (Bug Bite / Pluck)",
    summary: "Consumes the target's held Berry immediately for the user.",
    attrClass: "StealEatBerryAttr",
    params: [],
  },
  {
    id: "move.suppress-ability",
    category: "item-ability",
    label: "Suppress Target Ability (Gastro Acid)",
    summary: "Nullifies the target's ability until it switches out.",
    attrClass: "SuppressAbilitiesAttr",
    params: [],
  },
  {
    id: "move.copy-ability",
    category: "item-ability",
    label: "Copy Target Ability (Role Play)",
    summary: "Copies the target's ability onto the user.",
    attrClass: "AbilityCopyAttr",
    params: [],
  },
  {
    id: "move.swap-ability",
    category: "item-ability",
    label: "Swap Abilities (Skill Swap)",
    summary: "Exchanges abilities between user and target.",
    attrClass: "SwitchAbilitiesAttr",
    params: [],
  },
  {
    id: "move.pay-day",
    category: "item-ability",
    label: "Scatter Coins (Pay Day)",
    summary: "Grants bonus prize money at the end of the battle.",
    attrClass: "MoneyAttr",
    params: [],
  },
  {
    id: "move.weather-accuracy",
    category: "item-ability",
    label: "Weather Perfect Accuracy (Thunder / Blizzard)",
    summary: "Never misses during the chosen weather.",
    attrClass: "VariableAccuracyAttr",
    params: [
      {
        key: "variant",
        label: "Weather Rule",
        type: "select",
        defaultValue: "THUNDER",
        options: [
          { value: "THUNDER", label: "Never misses in Rain, 50% in Sun (Thunder/Hurricane)" },
          { value: "BLIZZARD", label: "Never misses in Snow/Hail (Blizzard)" },
        ],
      },
    ],
  },
  {
    id: "move.always-hit-minimize",
    category: "item-ability",
    label: "Always Hits Minimized Targets (2× Damage)",
    summary: "Bypasses accuracy check and deals double damage against Minimized targets.",
    attrClass: "AlwaysHitMinimizeAttr",
    params: [],
  },

  // ---- Charge & Special Rules ----
  {
    id: "move.recharge",
    category: "charge-special",
    label: "Must Recharge Next Turn (Hyper Beam)",
    summary: "User skips its next turn to recharge after using this move.",
    attrClass: "RechargeAttr",
    params: [],
  },
  {
    id: "move.no-consecutive-use",
    category: "charge-special",
    label: "Cannot Use Twice in a Row (Gigaton Hammer / Blood Moon)",
    summary: "Cannot be selected on consecutive turns; becomes usable again after using another move or switching.",
    attrClass: "consecutiveUseRestriction",
    params: [],
  },
  {
    id: "move.semi-invulnerable",
    category: "charge-special",
    label: "Semi-Invulnerable Charge Turn (Fly / Dig / Dive / Phantom Force)",
    summary: "Makes the user untargetable during the charge turn (use with a Charging Move class).",
    attrClass: "SemiInvulnerableAttr",
    params: [
      {
        key: "state",
        label: "Vanish State",
        type: "select",
        defaultValue: "FLYING",
        options: SEMI_INVULNERABLE_OPTIONS,
      },
    ],
  },
  {
    id: "move.weather-instant-charge",
    category: "charge-special",
    label: "Instant Charge in Weather (Solar Beam / Electro Shot)",
    summary: "Skips the charge turn when the chosen weather is active.",
    attrClass: "WeatherInstantChargeAttr",
    params: [
      {
        key: "weather",
        label: "Instant-Charge Weather",
        type: "select",
        defaultValue: "SUNNY",
        options: WEATHER_OPTIONS,
      },
    ],
  },
  // ---- Wacky & Unique Battlefield / Type / Stat / Combo Mechanics ----
  {
    id: "move.adaptive-category",
    category: "damage",
    label: "Adaptive Physical / Special (Photon Geyser)",
    summary: "Automatically becomes Physical if the user's Attack exceeds Sp. Atk, or Special otherwise.",
    attrClass: "MoveStudioAdaptiveCategoryAttr",
    params: [],
  },
  {
    id: "move.invert-stats",
    category: "stats",
    label: "Invert All Target Stat Stages (Topsy-Turvy)",
    summary: "Flips every stat stage on the target upside-down (+2 becomes -2, -3 becomes +3).",
    attrClass: "InvertStatsAttr",
    params: [],
  },
  {
    id: "move.copy-stats",
    category: "stats",
    label: "Copy Target Stat Stages (Psych Up)",
    summary: "Copies all of the target's stat stage changes and crit focus onto the user.",
    attrClass: "CopyStatsAttr",
    params: [],
  },
  {
    id: "move.hp-split",
    category: "healing",
    label: "Equalize HP (Pain Split)",
    summary: "Adds the user's and target's current HP together and splits it evenly between both.",
    attrClass: "HpSplitAttr",
    params: [],
  },
  {
    id: "move.force-room",
    category: "field",
    label: "Warp Battlefield Room / Law (Trick / Inverse Room / Gravity)",
    summary:
      "Activates a global battlefield law (Trick Room, Inverse Room, Gravity, Magic/Wonder/Swirly Room, Fairy Lock).",
    attrClass: "AddArenaTagAttr",
    params: [
      {
        key: "room",
        label: "Battlefield Law",
        type: "select",
        defaultValue: "TRICK_ROOM",
        options: [
          { value: "TRICK_ROOM", label: "Trick Room (Slower moves first)" },
          { value: "INVERSE_ROOM", label: "Inverse Room (Type chart inverted)" },
          { value: "GRAVITY", label: "Gravity (Grounds all & boosts acc)" },
          { value: "MAGIC_ROOM", label: "Magic Room (Disables held items)" },
          { value: "WONDER_ROOM", label: "Wonder Room (Swaps Def & Sp. Def)" },
          { value: "SWIRLY_ROOM", label: "Swirly Room (ER chaos room)" },
          { value: "ION_DELUGE", label: "Ion Deluge (Normal -> Electric)" },
          { value: "FAIRY_LOCK", label: "Fairy Lock (Traps everyone)" },
        ],
      },
      { key: "turns", label: "Duration (Turns)", type: "number", defaultValue: 5, min: 1, max: 8, step: 1 },
    ],
  },
  {
    id: "move.swap-field-effects",
    category: "field",
    label: "Swap Hazards & Screens (Court Change)",
    summary: "Swaps entry hazards, screens, Mist, Safeguard, and Tailwind between both sides of the field.",
    attrClass: "SwapArenaTagsAttr",
    params: [],
  },
  {
    id: "move.swap-items",
    category: "item-ability",
    label: "Swap Held Items (Trick / Switcheroo)",
    summary: "Exchanges transferable held items between the user and target.",
    attrClass: "ErSwapHeldItemAttr",
    params: [],
  },
  {
    id: "move.change-target-type",
    category: "type",
    label: "Transform Target Type (Soak / Magic Powder)",
    summary: "Replaces the target's typing with the chosen single type.",
    attrClass: "ChangeTypeAttr",
    params: [{ key: "type", label: "New Target Type", type: "type", defaultValue: "WATER" }],
  },
  {
    id: "move.add-target-type",
    category: "type",
    label: "Add 3rd Type to Target (Forest's Curse / Trick-or-Treat)",
    summary: "Adds an extra typing onto the target in addition to its existing types.",
    attrClass: "AddTypeAttr",
    params: [{ key: "type", label: "Added Type", type: "type", defaultValue: "GHOST" }],
  },
  {
    id: "move.copy-target-type",
    category: "type",
    label: "Copy Target's Typing (Reflect Type)",
    summary: "Changes the user's typing to match the target's current types.",
    attrClass: "CopyTypeAttr",
    params: [],
  },
  {
    id: "move.shed-type",
    category: "type",
    label: "Shed Own Type After Use (Burn Up / Double Shock)",
    summary: "Removes the specified type from the user after the move finishes.",
    attrClass: "RemoveTypeAttr",
    params: [{ key: "type", label: "Type to Shed", type: "type", defaultValue: "FIRE" }],
  },
  {
    id: "move.weather-type",
    category: "type",
    label: "Morph Type to Active Weather (Weather Ball)",
    summary:
      "Dynamically changes this move's type to match the active weather (Fire in Sun, Water in Rain, Rock in Sand, Ice in Snow/Hail).",
    attrClass: "WeatherBallTypeAttr",
    params: [],
  },
  {
    id: "move.terrain-type",
    category: "type",
    label: "Morph Type to Active Terrain (Terrain Pulse)",
    summary: "Dynamically changes this move's type to match the active terrain when grounded.",
    attrClass: "TerrainPulseTypeAttr",
    params: [],
  },
  {
    id: "move.typeless",
    category: "type",
    label: "Typeless Strike (Ignores All Type Chart)",
    summary: "Deals neutral typeless damage that bypasses resistances and immunities.",
    attrClass: "TypelessAttr",
    params: [],
  },
  {
    id: "move.bypass-redirect",
    category: "charge-special",
    label: "Ignore Redirection (Snipe Shot)",
    summary: "Ignores Follow Me, Rage Powder, Lightning Rod, and Storm Drain redirection.",
    attrClass: "BypassRedirectAttr",
    params: [],
  },
  {
    id: "move.echo-followup",
    category: "charge-special",
    label: "Echo Follow-Up Move (Combo Strike)",
    summary: "After landing, automatically fires a bonus scripted follow-up move.",
    attrClass: "MoveStudioFollowupMoveAttr",
    params: [
      { key: "moveId", label: "Follow-Up Move (name or ID)", type: "string", defaultValue: "SWIFT" },
      { key: "chance", label: "Trigger Chance (%)", type: "number", defaultValue: 100, min: 1, max: 100, step: 5 },
    ],
  },
  {
    id: "move.random-move",
    category: "charge-special",
    label: "Call Random Move (Metronome Chaos)",
    summary: "Calls a completely random move from the battle movepool.",
    attrClass: "RandomMoveAttr",
    params: [],
  },
  {
    id: "move.copy-last-move",
    category: "charge-special",
    label: "Mimic Target's Last Move (Mirror Move)",
    summary: "Counters by calling the last move the target used.",
    attrClass: "CopyMoveAttr",
    params: [
      {
        key: "fromTarget",
        label: "Copy Target's Move (unchecked = global last move)",
        type: "boolean",
        defaultValue: true,
      },
    ],
  },
];

export const MOVE_BLOCK_BY_ID: ReadonlyMap<string, MoveBlockDef> = new Map(MOVE_BLOCK_REGISTRY.map(b => [b.id, b]));

export const MOVE_FLAGS_META: readonly MoveFlagMeta[] = [
  {
    id: "MAKES_CONTACT",
    label: "Contact",
    group: "contact-weapon",
    description: "Physically touches the target.",
    synergies: ["Tough Claws", "Fluffy", "Static", "Flame Body", "Rough Skin", "Iron Barbs", "Mummy"],
  },
  {
    id: "PUNCHING_MOVE",
    label: "Punch",
    group: "contact-weapon",
    description: "Fist/punching strike.",
    synergies: ["Iron Fist", "Punching Glove"],
  },
  {
    id: "KICKING_MOVE",
    label: "Kick (ER)",
    group: "contact-weapon",
    description: "Kicking strike.",
    synergies: ["Striker"],
  },
  {
    id: "BITING_MOVE",
    label: "Bite",
    group: "contact-weapon",
    description: "Fang/jaw attack.",
    synergies: ["Strong Jaw"],
  },
  {
    id: "SLICING_MOVE",
    label: "Slicing",
    group: "contact-weapon",
    description: "Blade or claw slash.",
    synergies: ["Sharpness", "Blademaster"],
  },
  {
    id: "HORN_BASED",
    label: "Horn (ER)",
    group: "contact-weapon",
    description: "Horn or antler strike.",
    synergies: ["Mighty Horn"],
  },
  {
    id: "BONE_BASED",
    label: "Bone (ER)",
    group: "contact-weapon",
    description: "Bone weapon strike.",
    synergies: ["Bone Zone"],
  },
  {
    id: "HAMMER_BASED",
    label: "Hammer (ER)",
    group: "contact-weapon",
    description: "Heavy hammer smash.",
    synergies: ["Hammer Time"],
  },
  {
    id: "DRILL_BASED",
    label: "Drill (ER)",
    group: "contact-weapon",
    description: "Piercing drill attack.",
    synergies: ["Drill"],
  },
  {
    id: "ARROW_BASED",
    label: "Arrow (ER)",
    group: "contact-weapon",
    description: "Archery/arrow shot.",
    synergies: ["Marksman"],
  },
  {
    id: "THROW_BASED",
    label: "Throw (ER)",
    group: "contact-weapon",
    description: "Thrown projectile/grapple.",
    synergies: ["Throw Boosters"],
  },
  {
    id: "PULSE_MOVE",
    label: "Pulse / Aura",
    group: "elemental",
    description: "Wave, beam, or aura blast.",
    synergies: ["Mega Launcher"],
  },
  {
    id: "BALLBOMB_MOVE",
    label: "Ball / Bomb",
    group: "elemental",
    description: "Ball, bomb, or bullet projectile.",
    synergies: ["Bulletproof", "Mega Launcher"],
  },
  {
    id: "SOUND_BASED",
    label: "Sound",
    group: "elemental",
    description: "Acoustic/vocal move (bypasses Substitute).",
    synergies: ["Punk Rock", "Liquid Voice", "Soundproof", "Throat Spray"],
  },
  {
    id: "WIND_MOVE",
    label: "Wind",
    group: "elemental",
    description: "Gust, storm, or whirlwind.",
    synergies: ["Wind Power", "Wind Rider"],
  },
  {
    id: "AIR_BASED",
    label: "Air (ER)",
    group: "elemental",
    description: "Aerial/jetstream attack.",
    synergies: ["Air-Based Synergies"],
  },
  {
    id: "POWDER_MOVE",
    label: "Powder / Spore",
    group: "elemental",
    description: "Spore or dust (blocked by Grass & Overcoat).",
    synergies: ["Overcoat", "Safety Goggles"],
  },
  {
    id: "DANCE_MOVE",
    label: "Dance",
    group: "elemental",
    description: "Copied automatically by Dancer.",
    synergies: ["Dancer"],
  },
  {
    id: "LUNAR_MOVE",
    label: "Lunar (ER)",
    group: "elemental",
    description: "Moonlight/cosmic move.",
    synergies: ["Lunar Synergies"],
  },
  {
    id: "WEATHER_BASED",
    label: "Weather (ER)",
    group: "elemental",
    description: "Weather-linked technique.",
    synergies: ["Weather Synergies"],
  },
  {
    id: "FIELD_BASED",
    label: "Field (ER)",
    group: "elemental",
    description: "Terrain/field manipulation.",
    synergies: ["Field Synergies"],
  },
  {
    id: "RECKLESS_MOVE",
    label: "Reckless",
    group: "rules",
    description: "Boosted by Reckless (recoil/crash attacks).",
    synergies: ["Reckless"],
  },
  {
    id: "TRIAGE_MOVE",
    label: "Healing (Triage)",
    group: "rules",
    description: "+3 Priority under Triage.",
    synergies: ["Triage"],
  },
  {
    id: "IGNORE_PROTECT",
    label: "Bypasses Protect",
    group: "rules",
    description: "Hits right through Protect / Detect.",
    synergies: ["Unseen Fist"],
  },
  {
    id: "IGNORE_SUBSTITUTE",
    label: "Bypasses Substitute",
    group: "rules",
    description: "Hits the target behind a Substitute.",
    synergies: ["Infiltrator"],
  },
  {
    id: "IGNORE_ABILITIES",
    label: "Ignores Abilities",
    group: "rules",
    description: "Ignores defensive abilities like Sturdy/Levitate/Disguise.",
    synergies: ["Mold Breaker"],
  },
  {
    id: "REFLECTABLE",
    label: "Magic Coat Reflectable",
    group: "rules",
    description: "Can be bounced back by Magic Bounce / Magic Coat.",
    synergies: ["Magic Bounce"],
  },
  {
    id: "GRAVITY",
    label: "Blocked by Gravity",
    group: "rules",
    description: "Cannot be used while Gravity is active.",
    synergies: ["Gravity"],
  },
  {
    id: "CHECK_ALL_HITS",
    label: "Accuracy Per Hit",
    group: "rules",
    description: "Rolls accuracy independently for every hit (Triple Axel / Pop Bomb).",
    synergies: ["Wide Lens", "Compound Eyes"],
  },
  {
    id: "HIDE_USER",
    label: "Hide User During Anim",
    group: "rules",
    description: "Hides user sprite during move animation.",
    synergies: [],
  },
  {
    id: "HIDE_TARGET",
    label: "Hide Target During Anim",
    group: "rules",
    description: "Hides target sprite during move animation.",
    synergies: [],
  },
];

export const MOVE_TARGETS_META: readonly MoveTargetMeta[] = [
  { id: "NEAR_OTHER", label: "Single Adjacent Target (Standard)", group: "foe" },
  { id: "OTHER", label: "Any Single Target (Long Range)", group: "foe" },
  { id: "ALL_NEAR_ENEMIES", label: "All Adjacent Foes (Spread)", group: "foe" },
  { id: "ALL_NEAR_OTHERS", label: "All Adjacent Pokémon (Hits Ally Too)", group: "foe" },
  { id: "ALL_ENEMIES", label: "All Foes", group: "foe" },
  { id: "NEAR_ENEMY", label: "Single Adjacent Foe Only", group: "foe" },
  { id: "RANDOM_NEAR_ENEMY", label: "Random Adjacent Foe", group: "foe" },
  { id: "ATTACKER", label: "Last Attacker (Counter)", group: "foe" },
  { id: "USER", label: "User Only (Self)", group: "self-ally" },
  { id: "USER_AND_ALLIES", label: "User and All Allies", group: "self-ally" },
  { id: "USER_OR_NEAR_ALLY", label: "User or Adjacent Ally", group: "self-ally" },
  { id: "NEAR_ALLY", label: "Adjacent Ally", group: "self-ally" },
  { id: "ALLY", label: "Any Ally", group: "self-ally" },
  { id: "PARTY", label: "Entire User Party", group: "self-ally" },
  { id: "ALL", label: "Every Pokémon on Field", group: "field" },
  { id: "ALL_OTHERS", label: "All Other Pokémon", group: "field" },
  { id: "USER_SIDE", label: "User's Side (Screens / Tailwind)", group: "field" },
  { id: "ENEMY_SIDE", label: "Enemy Side (Entry Hazards)", group: "field" },
  { id: "BOTH_SIDES", label: "Both Sides of Field", group: "field" },
  { id: "CURSE", label: "Curse (User if Non-Ghost, Foe if Ghost)", group: "field" },
];

export const MOVE_MOMENTS_META: readonly MoveMomentMeta[] = [
  {
    id: "move.calc-power",
    label: "When Calculating Power",
    kind: "calc",
    description: "Scale or add base power using any of the 143 Ability Studio IF conditions.",
  },
  {
    id: "move.calc-type",
    label: "When Calculating Type",
    kind: "calc",
    description: "Dynamically shift move type based on conditions (weather, user type, HP, etc.).",
  },
  {
    id: "move.calc-accuracy",
    label: "When Calculating Accuracy",
    kind: "calc",
    description: "Make move never-miss or adjust accuracy under specific conditions.",
  },
  {
    id: "move.calc-priority",
    label: "When Calculating Priority",
    kind: "calc",
    description: "Add or subtract move priority conditionally (e.g., +1 at full HP or in terrain).",
  },
  {
    id: "move.before-use",
    label: "Before Move Hits",
    kind: "event",
    description: "Run Ability Studio effects right before executing the move.",
  },
  {
    id: "move.on-hit",
    label: "When Move Hits",
    kind: "event",
    description: "Run any of the 128 Ability Studio effects when the move lands.",
  },
  {
    id: "move.on-crit",
    label: "When Move Scores a Crit",
    kind: "event",
    description: "Bonus Ability Studio effects triggered only on a critical hit.",
  },
  {
    id: "move.on-ko",
    label: "When Move KOs Target",
    kind: "event",
    description: "Moxie-style bonus effects triggered when this move faints the target.",
  },
  {
    id: "move.on-miss",
    label: "When Move Misses or Fails",
    kind: "event",
    description: "Crash recoil, self-buff, or fail-safe effect on miss / immunity.",
  },
];

function fnv1aHash(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export interface MoveVocabularyExport {
  version: 1;
  types: readonly string[];
  categories: readonly string[];
  moveClasses: readonly string[];
  targets: readonly MoveTargetMeta[];
  flags: readonly MoveFlagMeta[];
  blockCategories: typeof MOVE_BLOCK_CATEGORIES;
  blocks: readonly MoveBlockDef[];
  abilityMoments: readonly MoveMomentMeta[];
  battleSafeItemEffects: readonly string[];
  hash: string;
}

export function exportMoveVocabulary(): MoveVocabularyExport {
  const core = {
    version: 1 as const,
    types: MOVE_TYPE_NAMES,
    categories: MOVE_CATEGORY_NAMES,
    moveClasses: MOVE_CLASS_NAMES,
    targets: MOVE_TARGETS_META,
    flags: MOVE_FLAGS_META,
    blockCategories: MOVE_BLOCK_CATEGORIES,
    blocks: MOVE_BLOCK_REGISTRY,
    abilityMoments: MOVE_MOMENTS_META,
    battleSafeItemEffects: ALL_BATTLE_SAFE_ITEM_EFFECT_IDS,
  };
  return {
    ...core,
    hash: fnv1aHash(JSON.stringify(core)),
  };
}

export { MOVE_ABILITY_MOMENTS };
