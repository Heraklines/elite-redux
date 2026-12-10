/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// PURE item vocabulary file: ZERO game imports.
// Defines all decoupled, parameterized Consumable/Picker effects and Run-Wide/Party Passive effects,
// plus pure schema export (`item-vocabulary.json`) and deterministic validation shared by the game
// runtime, Editor Item Studio UI, and the item composer worker.

import { STAT_OPTIONS, STATUS_OPTIONS, TYPE_OPTIONS } from "../ability-studio/vocabulary/enums";
import {
  booleanParam,
  numberParam,
  type ParamDef,
  type ParamValues,
  selectParam,
  sliderParam,
  textParam,
} from "../ability-studio/vocabulary/params";
import type { CustomItemBlueprint, ItemEffectRef } from "./item-blueprint";

export const ITEM_TIERS = ["COMMON", "GREAT", "ULTRA", "ROGUE", "MASTER"] as const;
export const ITEM_KINDS = ["held", "consumable", "passive"] as const;
export const ITEM_STACK_MODES = ["none", "additive", "multiplicative"] as const;
export const ITEM_PARTY_FILTERS = ["any", "injured", "fainted", "statused", "can-evolve", "has-moves"] as const;
export const ITEM_LIST_PICKERS = [
  "none",
  "known-moves",
  "learnable-moves",
  "tm-moves",
  "abilities",
  "innates",
  "natures",
  "stats",
  "types",
  "custom-list",
] as const;

export const PERMANENT_STAT_OPTIONS = ["HP", "ATK", "DEF", "SPATK", "SPDEF", "SPD"] as const;
export const NATURE_OPTIONS = [
  "HARDY",
  "LONELY",
  "BRAVE",
  "ADAMANT",
  "NAUGHTY",
  "BOLD",
  "DOCILE",
  "RELAXED",
  "IMPISH",
  "LAX",
  "TIMID",
  "HASTY",
  "SERIOUS",
  "JOLLY",
  "NAIVE",
  "MODEST",
  "MILD",
  "QUIET",
  "BASHFUL",
  "RASH",
  "CALM",
  "GENTLE",
  "SASSY",
  "CAREFUL",
  "QUIRKY",
] as const;

export const POKEBALL_OPTIONS = ["POKEBALL", "GREAT_BALL", "ULTRA_BALL", "ROGUE_BALL", "MASTER_BALL"] as const;
export const VOUCHER_OPTIONS = ["REGULAR", "PLUS", "PREMIUM"] as const;
export const PASSIVE_MECHANIC_OPTIONS = [
  "mega",
  "tera",
  "dynamax",
  "map",
  "iv-scanner",
  "lock-capsule",
  "exp-share",
  "exp-balance",
] as const;
export const SHOP_DISCOUNT_TARGETS = ["all", "healing", "rerolls"] as const;
export const CHARGE_RESET_SCOPES = ["never", "battle", "wave", "switch", "biome"] as const;

export type ItemEffectCategory =
  | "Healing & Recovery"
  | "Growth & Training"
  | "Moves, Abilities & Tera"
  | "Temporary Wave Buffs"
  | "Economy & Rewards"
  | "Run Progression"
  | "Shop & Economy"
  | "Battle Utility";

export interface ItemEffectDef {
  readonly id: string;
  readonly domain: "consumable" | "passive";
  readonly label: string;
  readonly summary: string;
  readonly category: ItemEffectCategory;
  /** Whether this consumable effect needs a target Pokemon (false = can apply globally without party picker). */
  readonly requiresPokemon?: boolean;
  /** Suggested listPicker when this effect consumes a player selection. */
  readonly usesPicker?: (typeof ITEM_LIST_PICKERS)[number];
  readonly params: readonly ParamDef[];
  readonly synonyms: readonly string[];
  readonly examples: readonly string[];
}

const SCOPE_PARAM = (): ParamDef =>
  selectParam("scope", "Who is affected", ["target", "party"], "target", {
    target: "Chosen Pokemon",
    party: "Entire party",
  });

const STAT_CHOICE_PARAM = (def = "chosen-stat"): ParamDef =>
  selectParam("stat", "Which stat", ["chosen-stat", "ALL", ...PERMANENT_STAT_OPTIONS], def, {
    "chosen-stat": "Stat chosen in picker",
    ALL: "All 6 stats",
    HP: "HP",
    ATK: "Attack",
    DEF: "Defense",
    SPATK: "Sp. Atk",
    SPDEF: "Sp. Def",
    SPD: "Speed",
  });

export const CONSUMABLE_EFFECT_REGISTRY: readonly ItemEffectDef[] = [
  // ---- Healing & Recovery ---------------------------------------------------------------
  {
    id: "item.heal-hp-percent",
    domain: "consumable",
    label: "Heal {percent}% max HP ({scope})",
    summary: "Restores a percentage of max HP (plus optional flat HP) to the chosen Pokemon or whole party.",
    category: "Healing & Recovery",
    requiresPokemon: true,
    params: [
      sliderParam("percent", "Heal (% of max HP)", 50, 1, 100, 1, true),
      numberParam("flatBonus", "Bonus flat HP", 0, 0, 999, 10, true),
      SCOPE_PARAM(),
    ],
    synonyms: ["potion", "hyper potion", "max potion", "full restore", "heal", "restore hp", "sacred ash"],
    examples: ["Restore 50% max HP", "Heal entire party to 100% HP"],
  },
  {
    id: "item.heal-hp-flat",
    domain: "consumable",
    label: "Heal {amount} HP ({scope})",
    summary: "Restores a fixed amount of HP (like Potion, Super Potion, or Hyper Potion).",
    category: "Healing & Recovery",
    requiresPokemon: true,
    params: [numberParam("amount", "Flat HP restored", 60, 1, 9999, 10, true), SCOPE_PARAM()],
    synonyms: ["potion", "super potion", "hyper potion", "fresh water", "soda pop", "flat heal"],
    examples: ["Restore 60 HP (Super Potion)", "Restore 200 HP (Hyper Potion)"],
  },
  {
    id: "item.revive-percent",
    domain: "consumable",
    label: "Revive fainted Pokemon with {percent}% HP ({scope})",
    summary: "Revives a fainted Pokemon (or every fainted ally in the party) with the chosen percentage of max HP.",
    category: "Healing & Recovery",
    requiresPokemon: true,
    params: [
      sliderParam("percent", "Revive HP (% of max HP)", 50, 1, 100, 1, true),
      booleanParam("cureStatus", "Also clear status conditions", true),
      SCOPE_PARAM(),
    ],
    synonyms: ["revive", "max revive", "sacred ash", "resurrect", "bring back fainted"],
    examples: ["Revive at 50% HP (Revive)", "Revive entire party at 100% HP (Sacred Ash)"],
  },
  {
    id: "item.cure-status",
    domain: "consumable",
    label: "Cure {status} status ({scope})",
    summary: "Cures a specific status condition or any status condition on the chosen Pokemon or entire party.",
    category: "Healing & Recovery",
    requiresPokemon: true,
    params: [
      selectParam("status", "Which status", ["ANY", ...STATUS_OPTIONS], "ANY", {
        ANY: "Any status condition",
      }),
      booleanParam("alsoErAilments", "Also cure Elite Redux ailments", true),
      SCOPE_PARAM(),
    ],
    synonyms: ["full heal", "antidote", "burn heal", "paralyze heal", "awakening", "ice heal", "cleanse"],
    examples: ["Cure any status condition (Full Heal)", "Cleanse whole party of status"],
  },
  {
    id: "item.pp-restore",
    domain: "consumable",
    label: "Restore {amount} PP ({which}, {scope})",
    summary: "Restores PP to a chosen move, the lowest-PP move, or every move on the Pokemon or party.",
    category: "Healing & Recovery",
    requiresPokemon: true,
    usesPicker: "known-moves",
    params: [
      numberParam("amount", "PP restored", 10, 1, 64, 1, true),
      selectParam("which", "Which move(s)", ["chosen-move", "lowest-pp", "all-moves"], "chosen-move", {
        "chosen-move": "Move chosen in picker",
        "lowest-pp": "Move with lowest PP",
        "all-moves": "Every move",
      }),
      booleanParam("full", "Restore to full max PP (Max Ether / Max Elixir)", false),
      SCOPE_PARAM(),
    ],
    synonyms: ["ether", "max ether", "elixir", "max elixir", "restore pp", "refill moves"],
    examples: ["Restore 10 PP to chosen move (Ether)", "Restore full PP to all moves (Max Elixir)"],
  },
  {
    id: "item.pp-up",
    domain: "consumable",
    label: "Raise max PP by +{amount} stage(s) ({which})",
    summary: "Permanently increases a move's maximum PP (up to +3 stages, like PP Up or PP Max).",
    category: "Healing & Recovery",
    requiresPokemon: true,
    usesPicker: "known-moves",
    params: [
      sliderParam("amount", "PP Up stages (1 = PP Up, 3 = PP Max)", 1, 1, 3, 1, true),
      selectParam("which", "Which move(s)", ["chosen-move", "all-moves"], "chosen-move", {
        "chosen-move": "Move chosen in picker",
        "all-moves": "Every move",
      }),
    ],
    synonyms: ["pp up", "pp max", "increase max pp", "expand pp"],
    examples: ["Raise chosen move's max PP by 1 (PP Up)", "Max out chosen move's PP (PP Max)"],
  },

  // ---- Growth & Training ----------------------------------------------------------------
  {
    id: "item.level-up",
    domain: "consumable",
    label: "Gain +{levels} level(s) ({scope})",
    summary: "Raises level by the chosen number of levels for one Pokemon or the entire party.",
    category: "Growth & Training",
    requiresPokemon: true,
    params: [
      numberParam("levels", "Levels gained", 1, 1, 20, 1, true),
      SCOPE_PARAM(),
      booleanParam("respectLevelCap", "Stop at the current wave level cap", false),
    ],
    synonyms: ["rare candy", "rarer candy", "level up", "gain levels", "exp candy"],
    examples: ["Raise 1 level (Rare Candy)", "Raise entire party by 1 level (Rarer Candy)"],
  },
  {
    id: "item.boost-iv",
    domain: "consumable",
    label: "Boost {stat} IV by +{amount}",
    summary: "Permanently raises one chosen stat IV (or all 6 IVs) up to 31 (Bottle Cap / Hyper Training).",
    category: "Growth & Training",
    requiresPokemon: true,
    usesPicker: "stats",
    params: [
      STAT_CHOICE_PARAM("chosen-stat"),
      sliderParam("amount", "IV increase", 5, 1, 31, 1, true),
      booleanParam("setToMax", "Set directly to 31 (Hyper Training / Bottle Cap)", false),
    ],
    synonyms: ["bottle cap", "gold bottle cap", "hyper training", "iv boost", "perfect ivs", "max iv"],
    examples: ["Maximize chosen stat IV to 31 (Bottle Cap)", "Raise all 6 IVs to 31 (Gold Bottle Cap)"],
  },
  {
    id: "item.boost-base-stat",
    domain: "consumable",
    label: "Permanently boost {stat} (+{amount} stack)",
    summary:
      "Applies a permanent per-Pokemon stat booster (like Vitamins: Protein, Iron, Carbos, Calcium, Zinc, HP Up).",
    category: "Growth & Training",
    requiresPokemon: true,
    usesPicker: "stats",
    params: [STAT_CHOICE_PARAM("chosen-stat"), sliderParam("amount", "Vitamin stacks", 1, 1, 10, 1, true)],
    synonyms: ["vitamin", "protein", "iron", "calcium", "zinc", "carbos", "hp up", "stat boost", "ev"],
    examples: ["Boost chosen stat permanently (Vitamin)", "Boost all 6 stats permanently"],
  },
  {
    id: "item.set-nature",
    domain: "consumable",
    label: "Change nature to {nature}",
    summary: "Changes the Pokemon's nature to the player's chosen nature, a specific nature, or a random nature.",
    category: "Growth & Training",
    requiresPokemon: true,
    usesPicker: "natures",
    params: [
      selectParam("nature", "New nature", ["chosen-nature", "RANDOM", ...NATURE_OPTIONS], "chosen-nature", {
        "chosen-nature": "Nature chosen in picker",
        RANDOM: "Random nature",
      }),
    ],
    synonyms: ["mint", "nature mint", "adamant mint", "modest mint", "jolly mint", "timid mint", "change nature"],
    examples: ["Pick any nature from a list (Nature Mint)", "Set nature to Adamant"],
  },
  {
    id: "item.boost-friendship",
    domain: "consumable",
    label: "Increase friendship by +{amount} ({scope})",
    summary: "Increases friendship for friendship evolutions and Return damage.",
    category: "Growth & Training",
    requiresPokemon: true,
    params: [sliderParam("amount", "Friendship gained", 40, 1, 255, 5, true), SCOPE_PARAM()],
    synonyms: ["friendship", "happiness", "soothe", "candy treat", "affection"],
    examples: ["Gain +50 friendship on chosen Pokemon", "Raise whole party's friendship"],
  },
  {
    id: "item.evolve-or-form",
    domain: "consumable",
    label: "Trigger evolution or form change",
    summary: "Evolves an eligible Pokemon or triggers a stone/item evolution (Evolution Stones, Link Cable).",
    category: "Growth & Training",
    requiresPokemon: true,
    params: [
      textParam("itemKey", "Specific evolution item key (empty = any eligible evolution)", ""),
      booleanParam("allowAnyEligible", "Allow any level/item/friendship evolution ready for this species", true),
    ],
    synonyms: ["evolution stone", "fire stone", "water stone", "thunder stone", "moon stone", "link cable", "evolve"],
    examples: ["Evolve any ready Pokemon", "Trigger Fire Stone evolution"],
  },
  {
    id: "item.make-shiny",
    domain: "consumable",
    label: "Upgrade shiny tier ({tier})",
    summary: "Makes the chosen Pokemon shiny or upgrades its shiny variant tier (Common -> Rare -> Epic).",
    category: "Growth & Training",
    requiresPokemon: true,
    params: [
      selectParam("tier", "Shiny tier", ["next", "common", "rare", "epic"], "next", {
        next: "Next shiny tier up",
        common: "Common Shiny (Tier 1)",
        rare: "Rare Shiny (Tier 2)",
        epic: "Epic Shiny (Tier 3)",
      }),
    ],
    synonyms: ["shiny", "make shiny", "shiny spray", "upgrade luck", "chromatic"],
    examples: ["Turn a Pokemon shiny or upgrade its shiny rarity"],
  },

  // ---- Moves, Abilities & Tera ----------------------------------------------------------
  {
    id: "item.teach-move",
    domain: "consumable",
    label: "Teach move ({moveSource})",
    summary: "Teaches the move chosen in the picker (or a specific named move) to the Pokemon.",
    category: "Moves, Abilities & Tera",
    requiresPokemon: true,
    usesPicker: "learnable-moves",
    params: [
      selectParam("moveSource", "Which move", ["chosen-move", "specific"], "chosen-move", {
        "chosen-move": "Move chosen in picker",
        specific: "Specific move by name",
      }),
      textParam("moveId", "Move name (when specific)", ""),
    ],
    synonyms: ["tm", "move tutor", "memory mushroom", "teach move", "learn move", "egg move"],
    examples: ["Pick a move from learnset/TM list to teach", "Teach a specific signature move"],
  },
  {
    id: "item.forget-move",
    domain: "consumable",
    label: "Forget move ({moveSource})",
    summary: "Removes the chosen move (or last move) from the Pokemon's moveset.",
    category: "Moves, Abilities & Tera",
    requiresPokemon: true,
    usesPicker: "known-moves",
    params: [
      selectParam("moveSource", "Which move", ["chosen-move", "last-slot"], "chosen-move", {
        "chosen-move": "Move chosen in picker",
        "last-slot": "Last move slot",
      }),
    ],
    synonyms: ["move deleter", "forget move", "remove move", "clear move"],
    examples: ["Forget a chosen move from the Pokemon's moveset"],
  },
  {
    id: "item.add-move-slot",
    domain: "consumable",
    label: "Add +{amount} permanent move slot(s)",
    summary: "Expands the Pokemon's moveset capacity beyond 4 moves (up to 6 slots).",
    category: "Moves, Abilities & Tera",
    requiresPokemon: true,
    params: [sliderParam("amount", "Extra move slots", 1, 1, 2, 1, true)],
    synonyms: ["move slot", "extra move slot", "fifth move", "sixth move", "penta"],
    examples: ["Grant a 5th move slot to a Pokemon"],
  },
  {
    id: "item.change-ability",
    domain: "consumable",
    label: "Change primary ability ({abilitySource})",
    summary: "Changes a Pokemon's primary ability to the chosen ability, a specific ability, or a random ability.",
    category: "Moves, Abilities & Tera",
    requiresPokemon: true,
    usesPicker: "abilities",
    params: [
      selectParam("abilitySource", "Which ability", ["chosen-ability", "specific", "random"], "chosen-ability", {
        "chosen-ability": "Ability chosen in picker",
        specific: "Specific ability by name",
        random: "Random ability",
      }),
      textParam("abilityName", "Ability name (when specific)", ""),
    ],
    synonyms: ["ability capsule", "ability patch", "ability randomizer", "swap ability", "hidden ability"],
    examples: ["Pick a new primary ability (Ability Capsule)", "Randomize primary ability"],
  },
  {
    id: "item.unlock-innate",
    domain: "consumable",
    label: "Unlock or set innate ability ({slot})",
    summary: "Unlocks or changes one of the Pokemon's innate/passive ability slots.",
    category: "Moves, Abilities & Tera",
    requiresPokemon: true,
    usesPicker: "innates",
    params: [
      selectParam(
        "slot",
        "Which innate slot",
        ["chosen-innate", "passive", "slot-1", "slot-2", "slot-3"],
        "chosen-innate",
        {
          "chosen-innate": "Innate chosen in picker",
          passive: "Passive ability unlock",
          "slot-1": "Innate slot 1",
          "slot-2": "Innate slot 2",
          "slot-3": "Innate slot 3",
        },
      ),
      textParam("abilityName", "Optional specific ability name", ""),
    ],
    synonyms: ["innate", "passive unlock", "unlock passive", "innate capsule", "innate slot"],
    examples: ["Unlock a Pokemon's passive innate ability"],
  },
  {
    id: "item.change-tera-type",
    domain: "consumable",
    label: "Change Tera Type to {teraType}",
    summary: "Changes the Pokemon's Tera Type to the chosen type, a specific type, or a random type (Tera Shard).",
    category: "Moves, Abilities & Tera",
    requiresPokemon: true,
    usesPicker: "types",
    params: [
      selectParam("teraType", "New Tera Type", ["chosen-type", "RANDOM", ...TYPE_OPTIONS], "chosen-type", {
        "chosen-type": "Type chosen in picker",
        RANDOM: "Random type",
      }),
    ],
    synonyms: ["tera shard", "tera type", "change tera", "stellar shard", "terastallize type"],
    examples: ["Pick any new Tera Type (Tera Shard)", "Change Tera Type to Dragon"],
  },

  // ---- Temporary Wave Buffs -------------------------------------------------------------
  {
    id: "item.temp-stat-boost",
    domain: "consumable",
    label: "Grant +{stages} {stat} for {waves} waves",
    summary: "Grants a temporary party-wide X-Item stat stage boost lasting for several waves.",
    category: "Temporary Wave Buffs",
    requiresPokemon: false,
    usesPicker: "stats",
    params: [
      selectParam("stat", "Which stat", ["chosen-stat", ...STAT_OPTIONS], "ATK", {
        "chosen-stat": "Stat chosen in picker",
      }),
      sliderParam("stages", "Stat stages", 1, 1, 6, 1, true),
      sliderParam("waves", "Duration (waves)", 5, 1, 20, 1, true),
    ],
    synonyms: ["x attack", "x defense", "x speed", "x sp atk", "x sp def", "x accuracy", "temp boost", "wave buff"],
    examples: ["Grant +1 Attack for 5 waves (X Attack)", "Grant +2 Speed for 5 waves"],
  },
  {
    id: "item.temp-crit-boost",
    domain: "consumable",
    label: "Grant +{stages} crit stage for {waves} waves",
    summary: "Grants a temporary party-wide critical hit rate boost lasting several waves (Dire Hit).",
    category: "Temporary Wave Buffs",
    requiresPokemon: false,
    params: [
      sliderParam("stages", "Crit stages", 1, 1, 3, 1, true),
      sliderParam("waves", "Duration (waves)", 5, 1, 20, 1, true),
    ],
    synonyms: ["dire hit", "temp crit", "crit buff", "critical rate boost"],
    examples: ["Grant +1 crit stage for 5 waves (Dire Hit)"],
  },
  {
    id: "item.temp-double-battle",
    domain: "consumable",
    label: "Boost double battle odds for {waves} waves",
    summary:
      "Temporarily increases wild double battle encounter rate for several waves (Lure / Super Lure / Max Lure).",
    category: "Temporary Wave Buffs",
    requiresPokemon: false,
    params: [sliderParam("waves", "Duration (waves)", 10, 1, 30, 1, true)],
    synonyms: ["lure", "super lure", "max lure", "double battles", "encounters"],
    examples: ["Boost double battle odds for 10 waves (Lure)"],
  },

  // ---- Economy & Rewards ----------------------------------------------------------------
  {
    id: "item.add-money",
    domain: "consumable",
    label: "Gain {amount} Pokedollars",
    summary: "Immediately awards money (optionally scaled by current wave, like Nugget, Big Nugget, or Relic Gold).",
    category: "Economy & Rewards",
    requiresPokemon: false,
    params: [
      numberParam("amount", "Money amount", 2500, 100, 1000000, 500, true),
      booleanParam("scaleByWave", "Scale reward with current wave", false),
    ],
    synonyms: ["nugget", "big nugget", "relic gold", "money", "gold", "pokedollars", "cash"],
    examples: ["Award 5000 Pokedollars (Nugget)", "Award wave-scaled treasure gold"],
  },
  {
    id: "item.add-pokeballs",
    domain: "consumable",
    label: "Gain +{amount} {ballType}",
    summary: "Adds Poke Balls, Great Balls, Ultra Balls, Rogue Balls, or Master Balls to the player's bag.",
    category: "Economy & Rewards",
    requiresPokemon: false,
    params: [
      selectParam("ballType", "Ball type", POKEBALL_OPTIONS, "ULTRA_BALL", {
        POKEBALL: "Poke Ball",
        GREAT_BALL: "Great Ball",
        ULTRA_BALL: "Ultra Ball",
        ROGUE_BALL: "Rogue Ball",
        MASTER_BALL: "Master Ball",
      }),
      sliderParam("amount", "Quantity", 5, 1, 99, 1, true),
    ],
    synonyms: ["pokeball", "great ball", "ultra ball", "rogue ball", "master ball", "balls"],
    examples: ["Add 5 Ultra Balls", "Add 1 Master Ball"],
  },
  {
    id: "item.add-voucher",
    domain: "consumable",
    label: "Gain +{amount} {voucherType} Egg Voucher",
    summary: "Awards Regular, Plus (5x), or Premium (10x) Egg Vouchers.",
    category: "Economy & Rewards",
    requiresPokemon: false,
    params: [
      selectParam("voucherType", "Voucher tier", VOUCHER_OPTIONS, "REGULAR", {
        REGULAR: "Egg Voucher (1x)",
        PLUS: "Egg Voucher Plus (5x)",
        PREMIUM: "Egg Voucher Premium (10x)",
      }),
      sliderParam("amount", "Quantity", 1, 1, 10, 1, true),
    ],
    synonyms: ["voucher", "egg voucher", "gacha", "ticket", "voucher plus", "voucher premium"],
    examples: ["Award 1 Egg Voucher Plus"],
  },
];

export const PASSIVE_EFFECT_REGISTRY: readonly ItemEffectDef[] = [
  {
    id: "passive.exp-multiplier",
    domain: "passive",
    label: "+{percent}% party EXP gained",
    summary: "Permanently increases EXP earned by the entire party (like Exp. Charm / Super Exp. Charm).",
    category: "Run Progression",
    params: [sliderParam("percent", "Bonus EXP (%)", 25, 5, 200, 5, true)],
    synonyms: ["exp charm", "super exp charm", "golden exp charm", "more exp", "level faster"],
    examples: ["+25% party EXP (Exp. Charm)", "+60% party EXP (Super Exp. Charm)"],
  },
  {
    id: "passive.money-multiplier",
    domain: "passive",
    label: "+{percent}% battle prize money",
    summary: "Permanently multiplies prize money earned from battles (like Amulet Coin).",
    category: "Shop & Economy",
    params: [sliderParam("percent", "Bonus money (%)", 20, 5, 200, 5, true)],
    synonyms: ["amulet coin", "more money", "gold boost", "prize money", "cash multiplier"],
    examples: ["+20% prize money per stack (Amulet Coin)"],
  },
  {
    id: "passive.healing-multiplier",
    domain: "passive",
    label: "+{percent}% healing received from items & moves",
    summary: "Permanently boosts HP restored by healing items and moves across the run (like Healing Charm).",
    category: "Battle Utility",
    params: [sliderParam("percent", "Bonus healing (%)", 10, 5, 100, 5, true)],
    synonyms: ["healing charm", "stronger potions", "more healing", "recovery boost"],
    examples: ["+10% healing per stack (Healing Charm)"],
  },
  {
    id: "passive.shiny-rate",
    domain: "passive",
    label: "+{bonusRolls} shiny charm luck stack(s)",
    summary: "Permanently increases wild Shiny Pokemon encounter odds (like Shiny Charm).",
    category: "Run Progression",
    params: [sliderParam("bonusRolls", "Shiny Charm stacks", 1, 1, 4, 1, true)],
    synonyms: ["shiny charm", "shiny odds", "shiny luck", "higher shiny rate"],
    examples: ["Grant +1 Shiny Charm stack"],
  },
  {
    id: "passive.critical-catch",
    domain: "passive",
    label: "+{bonusStages} critical capture chance stack(s)",
    summary: "Permanently boosts critical capture odds when throwing Poke Balls (like Catching Charm).",
    category: "Run Progression",
    params: [sliderParam("bonusStages", "Catching Charm stacks", 1, 1, 4, 1, true)],
    synonyms: ["catching charm", "critical catch", "easier catch", "capture rate"],
    examples: ["Grant +1 Catching Charm stack"],
  },
  {
    id: "passive.preserve-berry",
    domain: "passive",
    label: "+{stacks} Berry Pouch stack(s) (chance to keep eaten berries)",
    summary: "Gives eaten berries a chance to remain unconsumed in battle (like Berry Pouch).",
    category: "Battle Utility",
    params: [sliderParam("stacks", "Berry Pouch stacks (30% each)", 1, 1, 3, 1, true)],
    synonyms: ["berry pouch", "keep berries", "preserve berry", "reuse berries", "harvest charm"],
    examples: ["30% chance per stack not to consume eaten berries (Berry Pouch)"],
  },
  {
    id: "passive.extra-shop-slot",
    domain: "passive",
    label: "+{slots} extra shop reward slot(s)",
    summary: "Adds extra item choices in the post-wave reward shop (like Extra Modifier / Golden Poke Ball).",
    category: "Shop & Economy",
    params: [sliderParam("slots", "Extra shop slots", 1, 1, 3, 1, true)],
    synonyms: ["extra shop slot", "more rewards", "shop expansion", "golden pokeball", "extra item"],
    examples: ["Add +1 item slot in the reward shop"],
  },
  {
    id: "passive.shop-discount",
    domain: "passive",
    label: "Cut {target} prices by {percent}%",
    summary:
      "Makes the shop cheaper for the rest of the run: every shop price, only the healing items in the reward shop, or only shop rerolls.",
    category: "Shop & Economy",
    params: [
      sliderParam("percent", "Price discount (%)", 20, 5, 75, 5, true),
      selectParam("target", "Which prices", SHOP_DISCOUNT_TARGETS, "all", {
        all: "all shop",
        healing: "healing item",
        rerolls: "shop reroll",
      }),
    ],
    synonyms: [
      "shop discount",
      "cheaper shop",
      "coupon",
      "sale",
      "cheaper potions",
      "cheaper rerolls",
      "merchant's seal",
    ],
    examples: ["20% off every shop price", "50% off shop rerolls (Merchant's Seal)", "30% off healing items"],
  },
  {
    id: "passive.interest-rate",
    domain: "passive",
    label: "Earn interest on money after every wave (+{stacks} stack)",
    summary: "Awards compound interest on your current Pokedollars after waves (like Coin Case / Money Interest).",
    category: "Shop & Economy",
    params: [sliderParam("stacks", "Interest stacks", 1, 1, 5, 1, true)],
    synonyms: ["coin case", "interest", "passive income", "bank", "money every wave"],
    examples: ["Earn wave interest on held money"],
  },
  {
    id: "passive.unlock-mechanic",
    domain: "passive",
    label: "Unlock run mechanic: {mechanic}",
    summary:
      "Permanently unlocks a key run feature (Mega Bracelet, Tera Orb, Dynamax Band, Map, IV Scanner, Lock Capsule, Exp. Share, Exp. Balance).",
    category: "Run Progression",
    params: [
      selectParam("mechanic", "Which mechanic", PASSIVE_MECHANIC_OPTIONS, "mega", {
        mega: "Mega Evolution (Mega Bracelet)",
        tera: "Terastallization (Tera Orb)",
        dynamax: "Dynamax / Gigantamax (Dynamax Band)",
        map: "Biome Selection Map",
        "iv-scanner": "Wild IV Scanner",
        "lock-capsule": "Shop Rarity Lock Capsule",
        "exp-share": "Party Exp. Share",
        "exp-balance": "Exp. Balance",
      }),
    ],
    synonyms: [
      "mega bracelet",
      "tera orb",
      "dynamax band",
      "map",
      "iv scanner",
      "lock capsule",
      "exp share",
      "exp balance",
      "key item",
    ],
    examples: ["Unlock Mega Evolution", "Unlock Tera Orb + Map"],
  },
  {
    id: "passive.wave-interval-heal",
    domain: "passive",
    label: "Every {everyNWaves} waves, heal the whole party by {percent}% of max HP",
    summary:
      "On every Nth wave, restores a share of max HP to every living party Pokémon before the battle starts (at 100% it is a full heal that also cures status, like Covenant of Rest).",
    category: "Battle Utility",
    params: [
      sliderParam("everyNWaves", "Every N waves", 7, 2, 50, 1, true),
      sliderParam("percent", "Heal (% of max HP)", 100, 5, 100, 5, true),
    ],
    synonyms: ["covenant of rest", "periodic heal", "rest stop", "heal every few waves", "party heal"],
    examples: ["Full party heal every 7th wave (Covenant of Rest)", "Heal the party 25% every 3 waves"],
  },
  {
    id: "passive.egg-hatch-speed",
    domain: "passive",
    label: "Eggs gain {extraWaves} extra wave(s) of hatch progress every wave",
    summary: "Every carried egg hatches faster: each wave counts as extra hatch progress (like Warm Incubator).",
    category: "Run Progression",
    params: [sliderParam("extraWaves", "Extra hatch waves per wave", 1, 1, 5, 1, true)],
    synonyms: ["warm incubator", "hatch faster", "egg speed", "incubator", "flame body eggs"],
    examples: ["+1 hatch wave per wave (Warm Incubator)"],
  },
  {
    id: "passive.mystery-encounter-rate",
    domain: "passive",
    label: "Mystery encounters appear more often (+{targetBonus} expected per run)",
    summary:
      "Raises how many mystery encounters the run aims for, so they show up far more often (+20 is about one every 5 waves, like Mystery Charm).",
    category: "Run Progression",
    params: [sliderParam("targetBonus", "Extra encounters per run", 20, 5, 60, 5, true)],
    synonyms: ["mystery charm", "more mystery encounters", "event rate", "more events"],
    examples: ["+20 mystery encounter target (Mystery Charm)"],
  },
  {
    id: "passive.trainer-extra-drop",
    domain: "passive",
    label: "Trainer battles have a {chance}% chance to offer {extraRewards} extra reward(s)",
    summary:
      "After a trainer battle, rolls once per wave for extra item choices on the reward screen (like Scrap Magnet).",
    category: "Economy & Rewards",
    params: [
      sliderParam("chance", "Chance (%)", 25, 5, 100, 5, true),
      sliderParam("extraRewards", "Extra reward options", 1, 1, 3, 1, true),
    ],
    synonyms: ["scrap magnet", "extra trainer loot", "bonus reward", "trainer drop"],
    examples: ["25% chance of +1 trainer reward (Scrap Magnet)"],
  },
  {
    id: "passive.catch-candy",
    domain: "passive",
    label: "Every {everyNCatches} new species caught grants {candy} candy for that species",
    summary:
      "Counts the different species you catch this run; each time the count reaches a multiple of N, the newest species' line gets candy (like Collector's Album).",
    category: "Run Progression",
    params: [
      sliderParam("everyNCatches", "Every N new species", 3, 1, 10, 1, true),
      sliderParam("candy", "Candy granted", 3, 1, 20, 1, true),
    ],
    synonyms: ["collector's album", "candy for catches", "catch reward", "pokedex reward"],
    examples: ["3 candy every 3rd new species (Collector's Album)"],
  },
  {
    id: "passive.copy-held-item",
    domain: "passive",
    label: "Every {everyNWaves} waves, party slot {recipientSlot} copies a held item from a neighbouring slot",
    summary:
      "On every Nth wave, the chosen party slot gains a copy of one transferable held item from the slot just before or after it (like Quartermaster). Never exceeds the item's stack limit.",
    category: "Economy & Rewards",
    params: [
      sliderParam("everyNWaves", "Every N waves", 10, 2, 50, 1, true),
      sliderParam("recipientSlot", "Receiving party slot", 5, 1, 6, 1, true),
    ],
    synonyms: ["quartermaster", "duplicate item", "copy held item", "item copy", "supply drop"],
    examples: ["Every 10 waves slot 5 copies an item from slot 4 or 6 (Quartermaster)"],
  },
  {
    id: "passive.scout-enemies",
    domain: "passive",
    label: "Before each battle, report the types of the first {enemies} enemy Pokémon",
    summary:
      "Queues a short scout report naming the upcoming enemy Pokémon and their types before every battle (like Lookout).",
    category: "Battle Utility",
    params: [sliderParam("enemies", "Enemies scouted", 1, 1, 6, 1, true)],
    synonyms: ["lookout", "scout", "enemy preview", "scouting report", "foresight"],
    examples: ["Scout the lead enemy's types (Lookout)"],
  },
  {
    id: "passive.extra-map-routes",
    domain: "passive",
    label: "Reveal {routes} extra onward route(s) on the World Map",
    summary:
      "Shows more of your next biome choices on the World Map so you can compare them before picking (like Cartographer's Lens).",
    category: "Run Progression",
    params: [sliderParam("routes", "Extra routes", 1, 1, 3, 1, true)],
    synonyms: ["cartographer's lens", "map", "more routes", "biome choices", "world map"],
    examples: ["+1 onward route (Cartographer's Lens)"],
  },
  {
    id: "passive.notoriety-slowdown",
    domain: "passive",
    label: "Biome notoriety builds {slowPercent}% slower and over-stayed enemies drop {lootBonusPercent}% more loot",
    summary:
      "Lets you linger in a biome: the notoriety that toughens enemies after you over-stay builds slower, and over-stayed enemies drop more items (like Trailblazer's Mark).",
    category: "Run Progression",
    params: [
      sliderParam("slowPercent", "Notoriety slowdown (%)", 50, 10, 90, 5, true),
      sliderParam("lootBonusPercent", "Extra over-stay loot (%)", 50, 0, 200, 10, true),
    ],
    synonyms: ["trailblazer's mark", "notoriety", "linger", "overstay", "slower difficulty"],
    examples: ["Notoriety 50% slower, +50% over-stay loot (Trailblazer's Mark)"],
  },
  {
    id: "passive.trainer-money-gamble",
    domain: "passive",
    label: "Trainer prize money has a {winChance}% chance to be multiplied by {winMultiplier}, otherwise it is lost",
    summary:
      "After each trainer battle, flips a coin (once per wave): on a win the money reward is multiplied, on a loss it is lost entirely (like Gambler's Coin).",
    category: "Shop & Economy",
    params: [
      sliderParam("winChance", "Win chance (%)", 55, 5, 95, 5, true),
      sliderParam("winMultiplier", "Win multiplier", 2, 1.5, 5, 0.5),
    ],
    synonyms: ["gambler's coin", "double or nothing", "gamble", "coin flip", "risky money"],
    examples: ["Double trainer money 55% of the time, lose it 45% (Gambler's Coin)"],
  },
];

export const ALL_ITEM_EFFECTS: readonly ItemEffectDef[] = [...CONSUMABLE_EFFECT_REGISTRY, ...PASSIVE_EFFECT_REGISTRY];
const EFFECT_BY_ID = new Map<string, ItemEffectDef>(ALL_ITEM_EFFECTS.map(d => [d.id, d]));

export function getItemEffect(id: string): ItemEffectDef | undefined {
  return EFFECT_BY_ID.get(id);
}

/** Map legacy V1 `CustomItemInstantEffect.kind` strings into V2 `ItemEffectRef` blocks cleanly. */
export function normalizeLegacyInstantEffect(legacy: {
  kind?: string;
  percent?: number;
  levels?: number;
  amount?: number;
  block?: string;
  params?: ParamValues;
}): ItemEffectRef | null {
  if (!legacy || typeof legacy !== "object") {
    return null;
  }
  if (typeof legacy.block === "string" && EFFECT_BY_ID.has(legacy.block)) {
    return { block: legacy.block, params: legacy.params ? { ...legacy.params } : {} };
  }
  const k = String(legacy.kind || "").trim();
  if (!k) {
    return null;
  }
  if (EFFECT_BY_ID.has(k)) {
    return { block: k, params: legacy.params ? { ...legacy.params } : {} };
  }
  switch (k) {
    case "heal-hp-percent":
      return { block: "item.heal-hp-percent", params: { percent: Number(legacy.percent ?? 50), scope: "target" } };
    case "revive-percent":
      return { block: "item.revive-percent", params: { percent: Number(legacy.percent ?? 50), scope: "target" } };
    case "cure-status":
      return { block: "item.cure-status", params: { status: "ANY", scope: "target" } };
    case "level-up":
      return { block: "item.level-up", params: { levels: Number(legacy.levels ?? 1), scope: "target" } };
    case "set-nature":
      return { block: "item.set-nature", params: { nature: "chosen-nature" } };
    case "pp-restore":
      return {
        block: "item.pp-restore",
        params: { amount: Number(legacy.amount ?? 10), which: "all-moves", scope: "target" },
      };
    case "pp-up":
      return { block: "item.pp-up", params: { amount: Number(legacy.amount ?? 1), which: "chosen-move" } };
    case "boost-iv":
      return { block: "item.boost-iv", params: { stat: "chosen-stat", amount: Number(legacy.amount ?? 5) } };
    case "boost-base-stat":
      return { block: "item.boost-base-stat", params: { stat: "chosen-stat", amount: Number(legacy.amount ?? 1) } };
    case "add-money":
      return { block: "item.add-money", params: { amount: Number(legacy.amount ?? 2500) } };
    case "add-pokeballs":
      return {
        block: "item.add-pokeballs",
        params: { ballType: "POKEBALL", amount: Number(legacy.amount ?? 5) },
      };
    default:
      return null;
  }
}

export interface ItemVocabularyExport {
  readonly version: 1;
  readonly hash: string;
  readonly kinds: readonly string[];
  readonly tiers: readonly string[];
  readonly stackModes: readonly string[];
  readonly partyFilters: readonly string[];
  readonly listPickers: readonly string[];
  readonly consumableEffects: readonly ItemEffectDef[];
  readonly passiveEffects: readonly ItemEffectDef[];
}

function djb2Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x1000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`.slice(0, 14);
}

export function exportItemVocabulary(): ItemVocabularyExport {
  const payload = {
    version: 1 as const,
    kinds: ITEM_KINDS,
    tiers: ITEM_TIERS,
    stackModes: ITEM_STACK_MODES,
    partyFilters: ITEM_PARTY_FILTERS,
    listPickers: ITEM_LIST_PICKERS,
    consumableEffects: CONSUMABLE_EFFECT_REGISTRY,
    passiveEffects: PASSIVE_EFFECT_REGISTRY,
  };
  return {
    ...payload,
    hash: djb2Hex(JSON.stringify(payload)),
  };
}

export interface ItemValidationIssue {
  readonly path: string;
  readonly message: string;
}

function validateItemEffectRef(
  ref: ItemEffectRef,
  expectedDomain: "consumable" | "passive",
  path: string,
): ItemValidationIssue[] {
  const issues: ItemValidationIssue[] = [];
  if (!ref || typeof ref !== "object" || typeof ref.block !== "string") {
    return [{ path, message: "Effect must be an object with a valid block id" }];
  }
  const def = EFFECT_BY_ID.get(ref.block);
  if (!def) {
    return [{ path, message: `Unknown item effect "${ref.block}"` }];
  }
  if (def.domain !== expectedDomain) {
    issues.push({
      path,
      message: `Effect "${ref.block}" belongs to ${def.domain} items, not ${expectedDomain} items`,
    });
  }
  const params = ref.params ?? {};
  for (const p of def.params) {
    const raw = params[p.id];
    if (raw === undefined) {
      continue;
    }
    if (p.control === "select" && p.options && !p.options.includes(String(raw))) {
      issues.push({
        path: `${path}.params.${p.id}`,
        message: `"${String(raw)}" is not a valid option for ${p.id} (allowed: ${p.options.slice(0, 8).join(", ")})`,
      });
    } else if (
      (p.control === "number" || p.control === "slider")
      && (typeof raw !== "number" || !Number.isFinite(raw))
    ) {
      issues.push({
        path: `${path}.params.${p.id}`,
        message: `${p.id} must be a finite number`,
      });
    } else if (
      (p.control === "number" || p.control === "slider")
      && ((p.min !== undefined && (raw as number) < p.min)
        || (p.max !== undefined && (raw as number) > p.max)
        || (p.integer === true && !Number.isInteger(raw)))
    ) {
      issues.push({
        path: `${path}.params.${p.id}`,
        message: `${p.label} must be ${p.integer ? "a whole number " : ""}between ${p.min} and ${p.max}`,
      });
    } else if (p.control === "boolean" && typeof raw !== "boolean") {
      issues.push({
        path: `${path}.params.${p.id}`,
        message: `${p.id} must be a boolean`,
      });
    }
  }
  return issues;
}

/**
 * Pure structural validator for CustomItemBlueprint across ALL 3 kinds ("held", "consumable", "passive").
 * Battle `composition` rules are validated separately via `validateComposition` so both stay decoupled.
 */
export function validateCustomItemBlueprint(bp: Partial<CustomItemBlueprint>): ItemValidationIssue[] {
  const issues: ItemValidationIssue[] = [];
  if (!bp || typeof bp !== "object") {
    return [{ path: "", message: "Item blueprint must be an object" }];
  }
  if (!bp.name || typeof bp.name !== "string" || !bp.name.trim()) {
    issues.push({ path: "name", message: "Item name is required" });
  }
  if (!bp.description || typeof bp.description !== "string" || !bp.description.trim()) {
    issues.push({ path: "description", message: "Item description is required" });
  }
  if (!ITEM_KINDS.includes(bp.kind as (typeof ITEM_KINDS)[number])) {
    issues.push({ path: "kind", message: `kind must be one of ${ITEM_KINDS.join(", ")}` });
  }
  if (!ITEM_TIERS.includes(bp.tier as (typeof ITEM_TIERS)[number])) {
    issues.push({ path: "tier", message: `tier must be one of ${ITEM_TIERS.join(", ")}` });
  }
  if (bp.charges != null) {
    const ch = bp.charges;
    if (!Number.isInteger(ch.maxCharges) || ch.maxCharges < 1 || ch.maxCharges > 99) {
      issues.push({ path: "charges.maxCharges", message: "charges.maxCharges must be an integer between 1 and 99" });
    }
    if (
      ch.startCharges !== undefined
      && (!Number.isInteger(ch.startCharges) || ch.startCharges < 0 || ch.startCharges > (ch.maxCharges || 99))
    ) {
      issues.push({
        path: "charges.startCharges",
        message: "charges.startCharges must be an integer between 0 and maxCharges",
      });
    }
    if (
      ch.rechargeWaves !== undefined
      && (!Number.isInteger(ch.rechargeWaves) || ch.rechargeWaves < 0 || ch.rechargeWaves > 999)
    ) {
      issues.push({
        path: "charges.rechargeWaves",
        message: "charges.rechargeWaves must be an integer between 0 and 999",
      });
    }
    if (
      ch.rechargeAmount !== undefined
      && (!Number.isInteger(ch.rechargeAmount) || ch.rechargeAmount < 0 || ch.rechargeAmount > (ch.maxCharges || 99))
    ) {
      issues.push({
        path: "charges.rechargeAmount",
        message: "charges.rechargeAmount must be an integer between 0 and maxCharges",
      });
    }
    if (ch.resetScope !== undefined && !CHARGE_RESET_SCOPES.includes(ch.resetScope)) {
      issues.push({
        path: "charges.resetScope",
        message: `charges.resetScope must be one of ${CHARGE_RESET_SCOPES.join(", ")}`,
      });
    }
  }
  if (bp.kind === "held") {
    const hasComp = Array.isArray(bp.composition) && bp.composition.length > 0;
    const hasStudio = Boolean(
      bp.studioBlueprint
        && ((bp.studioBlueprint.composition?.length ?? 0) > 0
          || (bp.studioBlueprint.rules?.length ?? 0) > 0
          || (bp.studioBlueprint.componentRules?.length ?? 0) > 0
          || (bp.studioBlueprint.modifiers?.length ?? 0) > 0
          || (bp.studioBlueprint.includes?.length ?? 0) > 0),
    );
    if (!hasComp && !hasStudio) {
      issues.push({ path: "composition", message: "Held Battle Item needs at least one battle rule" });
    }
    if (bp.stackMode && !ITEM_STACK_MODES.includes(bp.stackMode)) {
      issues.push({ path: "stackMode", message: `Invalid stackMode "${bp.stackMode}"` });
    }
  } else if (bp.kind === "consumable") {
    const listPicker = bp.ui?.listPicker ?? "none";
    if (!ITEM_LIST_PICKERS.includes(listPicker)) {
      issues.push({ path: "ui.listPicker", message: `Invalid listPicker "${listPicker}"` });
    }
    if (bp.ui?.partyFilter && !ITEM_PARTY_FILTERS.includes(bp.ui.partyFilter)) {
      issues.push({ path: "ui.partyFilter", message: `Invalid partyFilter "${bp.ui.partyFilter}"` });
    }
    const effectsList = Array.isArray(bp.effects) ? bp.effects : [];
    const hasLegacy = Boolean(bp.effect && typeof bp.effect === "object");
    const hasCustomOptions =
      listPicker === "custom-list" && Array.isArray(bp.ui?.customOptions) && bp.ui.customOptions.length > 0;
    if (effectsList.length === 0 && !hasLegacy && !hasCustomOptions) {
      issues.push({ path: "effects", message: "Consumable item needs at least one effect (or customOptions)" });
    }
    effectsList.forEach((ref, i) => {
      issues.push(...validateItemEffectRef(ref, "consumable", `effects[${i}]`));
    });
    if (listPicker === "custom-list") {
      if (!Array.isArray(bp.ui?.customOptions) || bp.ui.customOptions.length === 0) {
        issues.push({ path: "ui.customOptions", message: "custom-list picker requires at least 1 option" });
      } else {
        bp.ui.customOptions.forEach((opt, oi) => {
          if (typeof opt?.label !== "string" || !opt.label.trim()) {
            issues.push({ path: `ui.customOptions[${oi}].label`, message: "Option label is required" });
          }
          const optEffects = Array.isArray(opt?.effects) ? opt.effects : [];
          if (optEffects.length === 0 && !opt?.effect) {
            issues.push({
              path: `ui.customOptions[${oi}].effects`,
              message: "Each custom option needs at least one effect",
            });
          }
          optEffects.forEach((ref, ei) => {
            issues.push(...validateItemEffectRef(ref, "consumable", `ui.customOptions[${oi}].effects[${ei}]`));
          });
        });
      }
    }
  } else if (bp.kind === "passive") {
    const passives = Array.isArray(bp.passiveEffects) ? bp.passiveEffects : [];
    const auraRules = Array.isArray(bp.composition) ? bp.composition : [];
    if (passives.length === 0 && auraRules.length === 0) {
      issues.push({
        path: "passiveEffects",
        message: "Run / Party Passive item needs at least one passive effect or party-wide battle rule",
      });
    }
    passives.forEach((ref, i) => {
      issues.push(...validateItemEffectRef(ref, "passive", `passiveEffects[${i}]`));
    });
  }
  return issues;
}
