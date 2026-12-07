/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// PURE vocabulary file: no game imports. The effect (DO) registry, spec section 1.4.
//
// `implemented` is the honesty flag: it is true only when evaluate/effects.ts has a runnable
// implementation. Planned effects are listed so the editor and AI can already name them, but
// composition validation rejects them with a plain-language message until a class agent wires them
// to the real class code ("factor, don't re-implement").

import { effectAliasOf } from "./effect-aliases";
import { LIBRARY_EFFECTS } from "./effects-library";
import { STAT_OPTIONS, STATUS_OPTIONS, TARGET_OPTIONS, TERRAIN_OPTIONS, TYPE_OPTIONS, WEATHER_OPTIONS } from "./enums";
import {
  booleanParam,
  chargeCostParam,
  chargeSlotParam,
  maxPercentParam,
  numberParam,
  type ParamDef,
  type ParamValue,
  type ParamValues,
  percentPerStackParam,
  scalingModeParam,
  selectParam,
  sliderParam,
  textParam,
} from "./params";
import type { SlotId } from "./slots";
import { type BrowseCategory, withVocabularyText } from "./texts";

/** The eight groups of the Item Studio / Ability Studio effect palette, in display order. */
export const PALETTE_GROUPS = [
  { id: "stats-damage", label: "Stats & Damage" },
  { id: "move-type", label: "Move & Type" },
  { id: "charges-shields", label: "Charges & Shields" },
  { id: "status-cc", label: "Status & CC" },
  { id: "healing-hp", label: "Healing & HP" },
  { id: "field-hazards", label: "Field & Hazards" },
  { id: "items-switching", label: "Items & Switching" },
  { id: "special-rules", label: "Special Rules" },
] as const;

export type PaletteGroupId = (typeof PALETTE_GROUPS)[number]["id"];

/**
 * A label to show instead of `label` when the rule matches: the editor takes the FIRST variant whose `when` equals the
 * rule's trigger (when set), whose `params` all equal the effect's values (defaults filled in) and whose `nonZero`
 * params are all set to something other than 0. Lets one canonical effect read naturally in every mode
 * ("Multiply damage I take by 0.5" on a damage-taken trigger, "... per stored charge" in charge mode).
 */
export interface EffectLabelVariant {
  readonly when?: string;
  readonly params?: Readonly<Record<string, ParamValue>>;
  readonly nonZero?: readonly string[];
  readonly label: string;
}

export type EffectKind = "calc" | "event" | "package";

export interface EffectDef {
  readonly id: string;
  readonly kind: EffectKind;
  readonly label: string;
  readonly requires: readonly SlotId[];
  readonly params: readonly ParamDef[];
  /** Calc effects: the frame value this effect changes; must equal the WHEN's `modifies`. */
  readonly modifies?: string;
  /** Event effects that reuse a V1 effect kind of ability-blueprint.ts. */
  readonly v1Kind?: "stat-stage" | "status" | "heal-percent" | "cure-status" | "set-weather" | "set-terrain";
  /**
   * Safety rules (guard registry ids) that always run before the rule's IF list, in this order. Locked in
   * the editor: staff cannot remove them (spec 1.5). An effect that bundles guards needs the slots they read.
   */
  readonly guards?: readonly string[];
  /** "Also requires" lines for checks the effect itself keeps (spec 1.5 feasibility); shown locked, never toggles. */
  readonly feasibility?: readonly string[];
  readonly implemented: boolean;
  readonly synonyms: readonly string[];
  readonly examples: readonly string[];
  /** One or two short sentences with a concrete example (spec 8.2), written by hand in texts-effects.ts. */
  readonly summary: string;
  /** The browse category of spec 8.4. */
  readonly category: BrowseCategory;
  /** Title Case display name without braces ("Multiply Stat", "Block It", "Heal HP"). */
  readonly title: string;
  /** Which of the eight palette groups (PALETTE_GROUPS) shows the effect. */
  readonly paletteGroup: PaletteGroupId;
  /** A kept-for-compatibility alias of a richer effect: still valid and runnable, never offered in a palette. */
  readonly paletteHidden?: true;
  /** The canonical effect this alias folds into (effect-aliases.ts normalizeEffectRef gives the same outcome). */
  readonly aliasOf?: string;
  /** An ability-only mechanic (forms, abilities, wild encounters, ability charge stacks): not in the Item Studio palette. */
  readonly itemPaletteHidden?: true;
  /** Labels for particular triggers or settings, first match wins (see EffectLabelVariant). */
  readonly labelVariants?: readonly EffectLabelVariant[];
}

/** An effect as written in the registries; its texts come from texts-effects.ts and its palette data from below. */
export type EffectBase = Omit<
  EffectDef,
  "summary" | "category" | "title" | "paletteGroup" | "paletteHidden" | "aliasOf" | "itemPaletteHidden"
>;

const TARGET = (): ParamDef => selectParam("target", "Who is affected", TARGET_OPTIONS, "holder");

const BASE_EFFECTS: readonly EffectBase[] = [
  // ---- Calc effects ---------------------------------------------------------------------
  {
    id: "effect.multiply-power",
    kind: "calc",
    label: "Multiply the move's power by {multiplier}",
    requires: [],
    params: [
      numberParam("multiplier", "Multiplier (1.5 = 50% more, 0.5 = half)", 1.5, 0, 8, 0.05),
      scalingModeParam(["per-charge", "per-count", "per-consecutive-use"]),
      percentPerStackParam(10),
      maxPercentParam(200),
      selectParam("countSource", "What is counted", ["benched-teammates", "weight-classes"], "benched-teammates", {
        "benched-teammates": "benched teammate",
        "weight-classes": "weight class above the target",
      }),
      numberParam("maxCount", "Most counted ones (number)", 5, 0, 5, 1, true),
      chargeSlotParam(),
    ],
    labelVariants: [
      { params: { mode: "per-charge" }, label: "Change the move's power by {percentPerStack}% per charge" },
      { params: { mode: "per-count" }, label: "Raise the move's power {percentPerStack}% per {countSource}" },
      {
        params: { mode: "per-consecutive-use" },
        label: "Raise the move's power {percentPerStack}% per repeat use",
      },
    ],
    modifies: "power",
    implemented: true,
    synonyms: ["boost power", "power up", "stronger moves", "base power"],
    examples: ["Boost Fire moves by 1.5x"],
  },
  {
    id: "effect.multiply-damage-taken",
    kind: "calc",
    label: "Multiply damage I take by {multiplier}",
    requires: [],
    params: [
      numberParam("multiplier", "Multiplier (1.5 = 50% more, 0.5 = half)", 0.5, 0, 4, 0.05),
      booleanParam("affectsFixedDamage", "Also affects fixed damage", false),
    ],
    modifies: "damage",
    implemented: true,
    synonyms: ["resist", "half damage", "damage reduction", "tank"],
    examples: ["Halve damage at full HP"],
  },
  {
    id: "effect.multiply-damage-dealt",
    kind: "calc",
    label: "Multiply damage I deal by {multiplier}",
    requires: [],
    params: [numberParam("multiplier", "Multiplier (1.5 = 50% more, 0.5 = half)", 1.3, 0, 8, 0.05)],
    modifies: "damage",
    implemented: true,
    synonyms: ["deal more damage", "damage boost", "stronger hits"],
    examples: ["Deal 30% more damage to burned foes"],
  },
  {
    id: "effect.multiply-damage",
    kind: "calc",
    label: "Multiply the damage by {multiplier}",
    requires: [],
    params: [
      numberParam("multiplier", "Multiplier (1.5 = 50% more, 0.5 = half)", 1.3, 0, 8, 0.05),
      scalingModeParam(["per-charge", "per-consecutive-use"]),
      percentPerStackParam(10),
      maxPercentParam(100),
      chargeSlotParam(),
      chargeCostParam(),
      booleanParam("affectsFixedDamage", "Also affects fixed damage (damage I take only)", false),
    ],
    labelVariants: [
      {
        params: { mode: "flat" },
        nonZero: ["chargeCost"],
        label: "Multiply the damage by {multiplier} for {chargeCost} charges",
      },
      { when: "calc.damage-dealt", params: { mode: "flat" }, label: "Multiply damage I deal by {multiplier}" },
      { when: "calc.damage-taken", params: { mode: "flat" }, label: "Multiply damage I take by {multiplier}" },
      { params: { mode: "per-charge" }, label: "Change the damage by {percentPerStack}% per charge" },
      {
        params: { mode: "per-consecutive-use" },
        label: "Raise the damage {percentPerStack}% per repeat use",
      },
    ],
    modifies: "damage",
    feasibility: ["With a charge cost, the holder must have that many charges (never spent while previewing)"],
    implemented: true,
    synonyms: ["damage multiplier", "more damage", "less damage", "omni gem", "metronome item", "momentum"],
    examples: ["Deal 30% more damage to burned foes", "Take half damage at full HP"],
  },
  {
    id: "effect.add-damage",
    kind: "calc",
    label: "Add {amount} damage",
    requires: [],
    params: [numberParam("amount", "Extra damage (HP)", 10, -9999, 9999, 1, true)],
    modifies: "damage",
    implemented: true,
    synonyms: ["extra damage", "flat damage", "bonus damage"],
    examples: ["Deal 10 extra damage"],
  },
  {
    id: "effect.cap-damage",
    kind: "calc",
    label: "Cap each hit I take at {maxPct}% of max HP",
    requires: [],
    params: [sliderParam("maxPct", "Most one hit may take (% of max HP)", 50, 1, 100, 1, true)],
    modifies: "damage",
    implemented: true,
    synonyms: ["damage cap", "limit damage", "survive", "endure"],
    examples: ["Cap each hit at 50% of max HP"],
  },
  {
    id: "effect.negate",
    kind: "calc",
    label: "Block it",
    requires: [],
    params: [
      chargeCostParam(),
      booleanParam("ignoreSelf", "Do not block what I do to myself (e.g. Rest)", false),
      chargeSlotParam(),
    ],
    labelVariants: [{ nonZero: ["chargeCost"], label: "Block it by spending {chargeCost} charges" }],
    modifies: "cancelled",
    implemented: true,
    synonyms: ["immune", "prevent", "cancel", "block", "no effect"],
    examples: ["Block stat drops"],
  },
  {
    id: "effect.block-crit",
    kind: "calc",
    label: "Stop critical hits against me",
    requires: [],
    params: [chargeCostParam(), chargeSlotParam()],
    labelVariants: [{ nonZero: ["chargeCost"], label: "Stop a critical hit by spending {chargeCost} charges" }],
    modifies: "blockCrit",
    implemented: true,
    synonyms: ["no crits", "crit immunity", "cannot be critically hit", "battle armor", "shell armor"],
    examples: ["Critical hits never land on me"],
  },
  {
    id: "effect.set-damage-roll",
    kind: "calc",
    label: "Make attacks against me use {rollPercent}% of the top damage",
    requires: [],
    params: [sliderParam("rollPercent", "Damage roll (percent of the top value)", 85, 85, 100, 1, true)],
    modifies: "rollMultiplier",
    implemented: true,
    synonyms: ["lowest damage roll", "minimum damage roll", "bad luck", "fixed damage roll", "foes roll low"],
    examples: ["Foes always roll the lowest damage against me"],
  },
  {
    id: "effect.change-move-type",
    kind: "calc",
    label: "Change the move's type to {type}",
    requires: [],
    params: [selectParam("type", "Which type", TYPE_OPTIONS, "FLYING")],
    modifies: "moveType",
    implemented: true,
    synonyms: ["aerilate", "pixilate", "convert type", "normalize"],
    examples: ["Normal moves become Flying"],
  },
  {
    id: "effect.grant-stab",
    kind: "calc",
    label: "Treat the move as same-type with a {multiplier}x bonus",
    requires: [],
    params: [numberParam("multiplier", "Multiplier (1.5 = 50% more, 0.5 = half)", 1.5, 1, 3, 0.05)],
    modifies: "stab",
    implemented: true,
    synonyms: ["stab", "adaptability", "same type bonus"],
    examples: ["Always get the same-type bonus"],
  },
  {
    id: "effect.add-stab-bonus",
    kind: "calc",
    label: "Add {bonus} to a same-type bonus the move already has",
    requires: [],
    params: [numberParam("bonus", "Bonus added (0.5 = +50%)", 0.5, 0, 2, 0.05)],
    modifies: "stab",
    implemented: true,
    synonyms: ["adaptability", "stronger stab", "same type bonus", "double stab"],
    examples: ["Same-type moves hit with 2x instead of 1.5x"],
  },
  {
    id: "effect.survive-lethal-hit",
    kind: "calc",
    label: "Survive a knockout hit with 1 HP",
    requires: [],
    params: [chargeCostParam(), chargeSlotParam()],
    labelVariants: [{ nonZero: ["chargeCost"], label: "Survive a knockout hit by spending {chargeCost} charges" }],
    modifies: "damage",
    implemented: true,
    synonyms: ["sturdy", "endure", "survive at 1 hp", "focus sash"],
    examples: ["Survive a hit that would knock me out"],
  },
  {
    id: "effect.more-double-battles",
    kind: "calc",
    label: "Make double battles four times as likely",
    requires: [],
    params: [],
    modifies: "chance",
    implemented: true,
    synonyms: ["more double battles", "arena trap", "double encounters", "no guard"],
    examples: ["Wild double battles show up four times as often"],
  },
  {
    id: "effect.multiply-stat",
    kind: "calc",
    label: "Multiply {stat} by {multiplier}",
    requires: [],
    params: [
      selectParam("stat", "Which stat", [...STAT_OPTIONS, "current"], "ATK", {
        current: "The stat being calculated",
      }),
      numberParam("multiplier", "Multiplier (1.5 = 50% more, 0.5 = half)", 1.5, 0, 8, 0.05),
      scalingModeParam(["per-charge", "per-fainted-ally"]),
      percentPerStackParam(10),
      maxPercentParam(200),
      chargeSlotParam(),
    ],
    labelVariants: [
      { params: { mode: "per-charge" }, label: "Change {stat} by {percentPerStack}% per charge" },
      { params: { mode: "per-fainted-ally" }, label: "Raise {stat} by {percentPerStack}% per fainted teammate" },
    ],
    modifies: "statValue",
    feasibility: ["Only changes the chosen stat (any stat when it is the stat being calculated)"],
    implemented: true,
    synonyms: ["stat boost", "attack up", "speed up", "huge power"],
    examples: ["Double Attack"],
  },
  {
    id: "effect.change-priority",
    kind: "calc",
    label: "Change the move's priority by {amount}",
    requires: [],
    params: [numberParam("amount", "Priority change (+1 = earlier)", 1, -7, 7, 1, true)],
    modifies: "priority",
    implemented: true,
    synonyms: ["go first", "gale wings", "prankster", "priority"],
    examples: ["Give Flying moves +1 priority"],
  },
  {
    id: "effect.lift-slow-move-priority",
    kind: "calc",
    label: "Lift slow moves to normal and give other moves +1 priority",
    requires: [],
    params: [],
    modifies: "priority",
    implemented: true,
    synonyms: ["cancel slow moves", "no negative priority", "go first", "overwatch", "on the prowl"],
    examples: ["On my first turn a move with -5 priority becomes normal, and every other move gets +1 priority"],
  },
  {
    id: "effect.always-hit",
    kind: "calc",
    label: "Make my moves never miss",
    requires: [],
    params: [],
    modifies: "accuracy",
    implemented: true,
    synonyms: ["no guard", "never miss", "perfect accuracy"],
    examples: ["Moves never miss"],
  },
  {
    id: "effect.force-crit",
    kind: "calc",
    label: "Land a critical hit every time",
    requires: [],
    params: [],
    modifies: "isCritical",
    implemented: true,
    synonyms: ["always crit", "guaranteed crit", "merciless"],
    examples: ["Always crit against poisoned foes"],
  },
  {
    id: "effect.hit-n-times",
    kind: "calc",
    label: "Add {extraStrikes} hits to the move",
    requires: [],
    params: [numberParam("extraStrikes", "Extra hits added (1 = hits twice)", 1, 1, 9, 1, true)],
    modifies: "hitCount",
    implemented: true,
    synonyms: ["multi hit", "parental bond", "extra strike", "hit twice", "more hits"],
    examples: ["Hit twice"],
  },
  {
    id: "effect.immune-to-type",
    kind: "calc",
    label: "Be immune to {type} moves",
    requires: [],
    params: [selectParam("type", "Which type", TYPE_OPTIONS, "GROUND")],
    modifies: "cancelled",
    feasibility: [
      "Does not block status moves or moves that treat Flying types neutrally (the same rule as Levitate)",
      "Does not block moves that hit every Pokemon, or my own side",
    ],
    implemented: true,
    synonyms: ["immunity", "levitate", "volt absorb", "water absorb", "ground immune"],
    examples: ["Immune to Ground moves"],
  },

  // ---- Event effects (V1 reuse) ---------------------------------------------------------
  {
    id: "effect.stat-stage",
    kind: "event",
    label: "Change {target}'s {stat} by {stages} stages",
    requires: [],
    params: [
      TARGET(),
      selectParam("stat", "Which stat", STAT_OPTIONS, "ATK"),
      numberParam("stages", "Number of stages (-6 to 6)", 1, -6, 6, 1, true),
    ],
    v1Kind: "stat-stage",
    implemented: true,
    synonyms: ["raise stat", "lower stat", "boost", "drop", "intimidate", "stat stage"],
    examples: ["Raise Speed by 1 stage"],
  },
  {
    id: "effect.inflict-status",
    kind: "event",
    label: "Give {target} {status}",
    requires: [],
    params: [TARGET(), selectParam("status", "Which status", STATUS_OPTIONS, "POISON")],
    v1Kind: "status",
    implemented: true,
    synonyms: ["poison", "burn", "paralyze", "put to sleep", "freeze", "inflict status"],
    examples: ["Burn the attacker"],
  },
  {
    id: "effect.cure-status",
    kind: "event",
    label: "Cure {target} of {status}",
    requires: [],
    params: [
      TARGET(),
      selectParam("status", "Which status", ["ANY", ...STATUS_OPTIONS], "ANY"),
      selectParam("scope", "Who is cured", ["target", "my-side"], "target", {
        target: "Only the Pokemon chosen above",
        "my-side": "Everyone on my side instead (shows a message)",
      }),
      textParam("statuses", "Statuses cured on my side (names, separated by commas; empty = the status above)", ""),
      booleanParam("alsoErAilments", "Cure every status plus frostbite, bleeding and fear, at once", false),
    ],
    v1Kind: "cure-status",
    implemented: true,
    synonyms: ["heal status", "remove burn", "cleanse", "cure", "cure frostbite", "cure bleeding", "cure my team"],
    examples: ["Cure my own status"],
  },
  {
    id: "effect.heal-percent",
    kind: "event",
    label: "Heal {target} by {percent}% of max HP",
    requires: [],
    params: [
      TARGET(),
      sliderParam("percent", "Share (% of max HP)", 25, 1, 100, 1, true),
      booleanParam("instant", "Heal at once, without a healing step", false),
    ],
    v1Kind: "heal-percent",
    implemented: true,
    synonyms: ["restore hp", "recover", "heal", "regenerate"],
    examples: ["Heal 1/8 of max HP"],
  },
  {
    id: "effect.set-weather",
    kind: "event",
    label: "Set the weather to {weather}",
    requires: [],
    params: [
      selectParam("weather", "Which weather", WEATHER_OPTIONS, "RAIN"),
      numberParam("turns", "Turns it lasts (0 = the usual length)", 0, 0, 20, 1, true),
    ],
    labelVariants: [{ nonZero: ["turns"], label: "Set the weather to {weather} for {turns} turns" }],
    v1Kind: "set-weather",
    implemented: true,
    synonyms: [
      "summon rain",
      "drizzle",
      "drought",
      "sand stream",
      "snow warning",
      "weather for 8 turns",
      "rain for 8 turns",
      "weather turns",
      "longer weather",
    ],
    examples: ["Summon rain"],
  },
  {
    id: "effect.set-terrain",
    kind: "event",
    label: "Set the terrain to {terrain}",
    requires: [],
    params: [
      selectParam("terrain", "Which terrain", TERRAIN_OPTIONS, "ELECTRIC"),
      numberParam("turns", "Turns it lasts (0 = the usual length)", 0, 0, 20, 1, true),
    ],
    labelVariants: [{ nonZero: ["turns"], label: "Set the terrain to {terrain} for {turns} turns" }],
    v1Kind: "set-terrain",
    implemented: true,
    synonyms: [
      "surge",
      "electric surge",
      "grassy surge",
      "terrain",
      "terrain for 8 turns",
      "electric terrain for 8 turns",
      "terrain turns",
      "longer terrain",
    ],
    examples: ["Set Electric Terrain"],
  },

  // ---- Event effects (planned) ----------------------------------------------------------
  {
    id: "effect.apply-tag",
    kind: "event",
    label: "Put {tag} on {target}",
    requires: [],
    params: [TARGET(), textParam("tag", "Which battle effect (type its name)", "Taunt")],
    implemented: true,
    synonyms: ["taunt", "confuse", "leech seed", "battle effect"],
    examples: ["Confuse the attacker"],
  },
  {
    id: "effect.remove-tag",
    kind: "event",
    label: "Remove {tag} from {target}",
    requires: [],
    params: [TARGET(), textParam("tag", "Which battle effect (type its name)", "Taunt")],
    implemented: true,
    synonyms: ["cleanse tag", "remove volatile", "cure confusion"],
    examples: ["Remove Leech Seed"],
  },
  {
    id: "effect.recoil",
    kind: "event",
    label: "Take {percent}% of the damage as recoil",
    requires: ["damage"],
    params: [sliderParam("percent", "Share of the damage taken back (%)", 10, 1, 100, 1, true)],
    implemented: true,
    synonyms: ["recoil", "self damage", "life orb"],
    examples: ["Take 10% recoil"],
  },
  {
    id: "effect.drain",
    kind: "event",
    label: "Heal {percent}% of the damage dealt",
    requires: ["damage"],
    params: [sliderParam("percent", "Share of the damage healed (%)", 25, 1, 100, 1, true)],
    implemented: true,
    synonyms: ["lifesteal", "drain", "leech", "absorb hp"],
    examples: ["Heal 25% of damage dealt"],
  },
  {
    id: "effect.arena-tag",
    kind: "event",
    label: "Set {tag} on {side}",
    requires: [],
    params: [
      textParam("tag", "Which field effect (type its name)", "Reflect"),
      selectParam("side", "Which side of the field", ["holder-side", "opposing-side", "both"], "holder-side"),
    ],
    implemented: true,
    synonyms: ["set hazard", "tailwind", "screen", "field effect"],
    examples: ["Set Tailwind"],
  },
  {
    id: "effect.force-switch-out",
    kind: "event",
    label: "Switch out",
    requires: [],
    params: [],
    guards: ["not-own-hp-cost-move", "not-already-forced-out", "sheer-force-negates", "after-final-hit"],
    feasibility: ["A switch must be possible against every foe (nothing traps me or blocks it)"],
    implemented: true,
    synonyms: ["eject", "wimp out", "emergency exit", "pivot", "retreat"],
    examples: ["Switch out when HP drops below 35%"],
  },
  {
    id: "effect.scripted-move",
    kind: "event",
    label: "Use {moveId} with {power} power at {aim}",
    requires: [],
    params: [
      textParam("moveId", "Which move (type its name)", "Steam Eruption"),
      numberParam("power", "Move power (0 = the move's own power)", 50, 0, 250, 1, true),
      selectParam(
        "aim",
        "Who it is aimed at",
        [
          "other-or-first-foe",
          "first-living-foe",
          "every-living-foe",
          "holder",
          "move-targets",
          "neighbour-ally",
          "other",
        ],
        "other-or-first-foe",
        {
          "other-or-first-foe": "The other Pokemon, else the first foe still standing",
          "first-living-foe": "The first foe still standing",
          "every-living-foe": "Every foe still standing",
          holder: "Myself",
          "move-targets": "The move's normal targets",
          "neighbour-ally": "A standing partner of the other Pokemon",
          other: "The other Pokemon",
        },
      ),
      booleanParam("usedMove", "Use the move that was just used instead", false),
      numberParam("powerShare", "Share of the used move's power (0 = not used, 0.5 = half)", 0, 0, 1, 0.05),
      booleanParam("alwaysHit", "The move never misses", false),
    ],
    labelVariants: [
      { params: { usedMove: true }, label: "Use the move just used again at {aim}" },
      { nonZero: ["powerShare"], label: "Use {moveId} with {powerShare} of its power at {aim}" },
      { params: { power: 0 }, label: "Use {moveId} at {aim}" },
    ],
    feasibility: [
      "Both I and the foe must still be standing",
      "Never starts from an indirect move, so a follow-up cannot trigger another follow-up",
    ],
    implemented: true,
    synonyms: ["follow up move", "extra move", "free move", "steam eruption"],
    examples: ["50 power Steam Eruption after a Fire or Water move"],
  },
  {
    id: "effect.change-form",
    kind: "event",
    label: "Change to the {key} form",
    requires: [],
    params: [
      textParam("key", "Which form (type its name)", ""),
      booleanParam("cureStatus", "Cure status when changing", false),
    ],
    implemented: false,
    synonyms: ["transform", "form change", "shift form", "ape shift"],
    examples: ["Change form below half HP"],
  },
  {
    id: "effect.ability-form-change",
    kind: "event",
    label: "Change to the form my ability asks for",
    requires: [],
    params: [],
    implemented: false,
    synonyms: ["ability form change", "reset form", "back to normal form", "zen mode"],
    examples: ["Return to my normal form when a battle begins"],
  },
  {
    id: "effect.return-base-form",
    kind: "event",
    label: "Return to the base form",
    requires: [],
    params: [],
    implemented: false,
    synonyms: ["revert", "base form", "undo transform"],
    examples: ["Revert above half HP"],
  },
  {
    id: "effect.trigger-ability-form-change",
    kind: "event",
    label: "Change to the form my species lists for this ability",
    requires: [],
    params: [],
    implemented: false,
    synonyms: ["ability form change", "restore form", "repair form", "face back", "disguise back"],
    examples: ["Get my ice face back, like Ice Face", "Put my disguise back when fog is set"],
  },
  {
    id: "effect.follow-weather-form",
    kind: "event",
    label: "Change every weather form on the field to match the weather",
    requires: [],
    params: [],
    implemented: false,
    synonyms: ["weather form", "forecast form", "castform form", "cherrim form"],
    examples: ["Castform turns into its Sunny, Rainy or Snowy form, like Forecast"],
  },
  {
    id: "effect.weather-forms-to-normal",
    kind: "event",
    label: "Return every weather form on the field to its normal form",
    requires: [],
    params: [],
    implemented: false,
    synonyms: ["normal form", "plain form", "forecast reset", "cherrim overcast"],
    examples: ["Castform goes back to its normal form in a sandstorm"],
  },
  {
    id: "effect.remove-item",
    kind: "event",
    label: "Remove {target}'s item",
    requires: [],
    params: [TARGET()],
    implemented: true,
    synonyms: ["knock off", "remove held item", "destroy item"],
    examples: ["Knock off the attacker's item"],
  },
  {
    id: "effect.steal-item",
    kind: "event",
    label: "Steal a random held item from {from}",
    requires: [],
    params: [
      selectParam("from", "Steal from", ["other", "any-foe"], "other", {
        other: "the other Pokemon",
        "any-foe": "any foe (only items that can be taken)",
      }),
    ],
    feasibility: ["A foe must hold an item that can be taken"],
    implemented: true,
    synonyms: ["thief", "magician", "pickpocket", "take item"],
    examples: ["Steal the foe's item"],
  },
  {
    id: "effect.use-item",
    kind: "event",
    label: "Use my held item now",
    requires: [],
    params: [],
    implemented: true,
    synonyms: ["eat berry", "consume item", "trigger item"],
    examples: ["Eat my berry immediately"],
  },
  {
    id: "effect.message",
    kind: "event",
    label: 'Show the message "{text}"',
    requires: [],
    params: [
      textParam("text", "Message text", "The air grows tense!"),
      selectParam(
        "announcement",
        "Built-in announcement with my name (replaces the text)",
        [
          "none",
          "PRESSURE",
          "MOLD_BREAKER",
          "ANTICIPATION",
          "TURBOBLAZE",
          "TERAVOLT",
          "DARK_AURA",
          "FAIRY_AURA",
          "AURA_BREAK",
          "TWO_ABILITIES_GLASTRIER",
          "TWO_ABILITIES_SPECTRIER",
          "VESSEL_OF_RUIN",
          "SWORD_OF_RUIN",
          "TABLETS_OF_RUIN",
          "BEADS_OF_RUIN",
        ],
        "none",
        {
          none: "None, show the text",
          PRESSURE: "Pressure",
          MOLD_BREAKER: "Mold Breaker",
          ANTICIPATION: "Anticipation",
          TURBOBLAZE: "Turboblaze",
          TERAVOLT: "Teravolt",
          DARK_AURA: "Dark Aura",
          FAIRY_AURA: "Fairy Aura",
          AURA_BREAK: "Aura Break",
          TWO_ABILITIES_GLASTRIER: "As One (Glastrier)",
          TWO_ABILITIES_SPECTRIER: "As One (Spectrier)",
          VESSEL_OF_RUIN: "Vessel of Ruin",
          SWORD_OF_RUIN: "Sword of Ruin",
          TABLETS_OF_RUIN: "Tablets of Ruin",
          BEADS_OF_RUIN: "Beads of Ruin",
        },
      ),
    ],
    implemented: true,
    synonyms: ["text", "announce", "flavour text", "say"],
    examples: ["Show a short announcement"],
  },
  {
    id: "effect.arm-effect",
    kind: "event",
    label: "Arm another effect for later",
    requires: [],
    params: [textParam("armKey", "Name of the prepared effect (any short word)", "")],
    implemented: false,
    synonyms: ["delayed effect", "queue effect", "next time"],
    examples: ["Arm a boost for the next move"],
  },
  {
    id: "effect.spend-first-move-bonus",
    kind: "event",
    label: "Use up my first-move bonus",
    requires: [],
    params: [],
    implemented: false,
    synonyms: ["spend priority", "lose the bonus", "used up", "one shot bonus", "cutthroat"],
    examples: ["After my slicing move lands, my +1 priority bonus is gone until it comes back"],
  },
  {
    id: "effect.restore-first-move-bonus",
    kind: "event",
    label: "Give me my first-move bonus back",
    requires: [],
    params: [],
    implemented: false,
    synonyms: ["refill priority", "bonus comes back", "reset priority", "re-arm", "edgelord"],
    examples: ["When I use Sharpen, my +1 priority bonus is ready again"],
  },

  // ---- Package --------------------------------------------------------------------------
  {
    id: "effect.package",
    kind: "package",
    label: "Works as one piece: {block}",
    requires: [],
    params: [textParam("block", "Which mechanic", "")],
    implemented: false,
    synonyms: ["one piece", "whole mechanic", "package", "built in mechanic"],
    examples: ["A single-use mechanic that cannot be split"],
  },
];

type PaletteEntry = readonly [title: string, group: PaletteGroupId, itemPaletteHidden?: true];

/**
 * Palette data of every effect: display title, palette group and, for ability-only mechanics, the Item Studio opt-out.
 * Aliases (effect-aliases.ts) are hidden from every palette automatically. The registry throws for a missing entry,
 * so a new effect can never ship without a place in the palette.
 */
const EFFECT_PALETTE: Readonly<Record<string, PaletteEntry>> = {
  // Stats & Damage
  "effect.multiply-stat": ["Multiply Stat", "stats-damage"],
  "effect.multiply-stat-per-charge": ["Multiply Stat per Charge", "stats-damage"],
  "effect.multiply-stat-per-fainted-ally": ["Multiply Stat per Fainted Teammate", "stats-damage"],
  "effect.multiply-damage": ["Multiply Damage", "stats-damage"],
  "effect.multiply-damage-dealt": ["Multiply Damage Dealt", "stats-damage"],
  "effect.multiply-damage-taken": ["Multiply Damage Taken", "stats-damage"],
  "effect.multiply-damage-per-charge": ["Multiply Damage per Charge", "stats-damage"],
  "effect.multiply-ally-damage-taken": ["Shield Allies", "stats-damage"],
  "effect.add-damage": ["Add Damage", "stats-damage"],
  "effect.cap-damage": ["Cap Damage", "stats-damage"],
  "effect.set-damage-roll": ["Set Damage Roll", "stats-damage"],
  "effect.stat-stages": ["Change Stat Stages", "stats-damage"],
  "effect.stat-stage": ["Change One Stat Stage", "stats-damage"],
  "effect.stat-stage-on-highest": ["Change Highest Stat Stage", "stats-damage"],
  "effect.reset-stat-stages": ["Reset Stat Changes", "stats-damage"],
  "effect.reset-negative-stages": ["Reset Lowered Stats", "stats-damage"],
  "effect.ignore-stat-changes": ["Ignore Stat Changes", "stats-damage"],
  "effect.multiply-stat-changes": ["Multiply Stat Changes", "stats-damage"],
  "effect.reflect-stat-drop": ["Bounce Stat Drops", "stats-damage"],
  "effect.add-stat-share": ["Add Stat Share", "stats-damage"],
  "effect.use-weaker-defense": ["Hit Weaker Defense", "stats-damage"],
  "effect.raise-crit-stage": ["Raise Crit Level", "stats-damage"],
  "effect.multiply-crit-damage": ["Multiply Crit Damage", "stats-damage"],
  "effect.force-crit": ["Always Crit", "stats-damage"],
  // Move & Type
  "effect.multiply-power": ["Multiply Power", "move-type"],
  "effect.multiply-power-per-count": ["Multiply Power per Count", "move-type"],
  "effect.multiply-power-per-charge": ["Multiply Power per Charge", "move-type"],
  "effect.set-power": ["Set Power", "move-type"],
  "effect.change-move-type": ["Change Move Type", "move-type"],
  "effect.change-move-category": ["Change Move Category", "move-type"],
  "effect.grant-stab": ["Grant Same-Type Bonus", "move-type"],
  "effect.add-stab-bonus": ["Boost Same-Type Bonus", "move-type"],
  "effect.change-priority": ["Change Priority", "move-type"],
  "effect.set-turn-order-place": ["Set Turn Order", "move-type"],
  "effect.lift-slow-move-priority": ["Lift Slow Moves", "move-type", true],
  "effect.jump-turn-order": ["Move First", "move-type"],
  "effect.always-hit": ["Never Miss", "move-type"],
  "effect.multiply-accuracy": ["Multiply Accuracy", "move-type"],
  "effect.multiply-accuracy-against-me": ["Multiply Accuracy Against Me", "move-type"],
  "effect.multiply-accuracy-per-count": ["Multiply Accuracy per Count", "move-type"],
  "effect.raise-base-accuracy": ["Raise Accuracy Floor", "move-type"],
  "effect.set-accuracy": ["Set Accuracy", "move-type"],
  "effect.hit-n-times": ["Add Hits", "move-type"],
  "effect.hit-random-times": ["Hit 2 to 5 Times", "move-type"],
  "effect.set-min-hits": ["Set Minimum Hits", "move-type"],
  "effect.multiply-effect-chance": ["Multiply Effect Chance", "move-type"],
  "effect.add-effect-chance": ["Add Effect Chance", "move-type"],
  "effect.ignore-secondary-effects": ["Stop Extra Effects", "move-type"],
  "effect.immune-to-type": ["Type Immunity", "move-type"],
  "effect.cap-type-matchup": ["Cap Effectiveness", "move-type"],
  "effect.set-matchup": ["Set Effectiveness", "move-type"],
  "effect.ignore-type-immunity": ["Ignore Type Immunity", "move-type"],
  "effect.change-own-type": ["Change Type", "move-type"],
  "effect.add-type": ["Add Type", "move-type"],
  "effect.remove-type": ["Remove Type", "move-type"],
  "effect.bypass-protections": ["Bypass Screens", "move-type"],
  "effect.ignore-target-abilities": ["Ignore Abilities", "move-type"],
  "effect.reflect-move": ["Bounce Status Moves", "move-type"],
  "effect.scripted-move": ["Use a Move", "move-type"],
  "effect.scripted-move-at": ["Use a Move at a Target", "move-type"],
  "effect.cancel-recharge": ["Skip Recharge", "move-type"],
  "effect.drain-pp": ["Drain PP", "move-type"],
  "effect.restore-pp": ["Restore PP", "move-type"],
  // Charges & Shields
  "effect.negate": ["Block It", "charges-shields"],
  "effect.negate-with-charge": ["Block With Charge", "charges-shields"],
  "effect.block-crit": ["Block Crits", "charges-shields"],
  "effect.block-crit-with-charge": ["Block Crit With Charge", "charges-shields"],
  "effect.survive-lethal-hit": ["Survive at 1 HP", "charges-shields"],
  "effect.gain-charge": ["Gain Charge", "charges-shields"],
  "effect.spend-charge": ["Spend Charge", "charges-shields"],
  "effect.set-charge": ["Set Charges", "charges-shields"],
  "effect.change-charge-stacks": ["Electric Charge", "charges-shields", true],
  "effect.set-marker": ["Set Reminder", "charges-shields"],
  "effect.clear-marker": ["Clear Reminder", "charges-shields"],
  // Status & CC
  "effect.inflict-status": ["Inflict Status", "status-cc"],
  "effect.cure-status": ["Cure Status", "status-cc"],
  "effect.apply-tag": ["Apply Battle Effect", "status-cc"],
  "effect.remove-tag": ["Remove Battle Effect", "status-cc"],
  "effect.cure-mental-tags": ["Cure Mental Effects", "status-cc"],
  "effect.change-status-duration": ["Shorten Status", "status-cc"],
  "effect.multiply-burn-damage": ["Multiply Burn Damage", "status-cc"],
  "effect.ignore-status-type-immunity": ["Status Through Immunity", "status-cc"],
  "effect.trap-foe": ["Trap Foe", "status-cc"],
  // Healing & HP
  "effect.heal-hp": ["Heal HP", "healing-hp"],
  "effect.heal-percent": ["Heal Percent", "healing-hp"],
  "effect.heal-fraction-of-max-hp": ["Heal Fraction", "healing-hp"],
  "effect.damage-hp": ["Damage HP", "healing-hp"],
  "effect.damage-percent": ["Damage Percent", "healing-hp"],
  "effect.hurt-percent-of-max-hp": ["Hurt Fraction", "healing-hp"],
  "effect.drain": ["Drain", "healing-hp"],
  "effect.recoil": ["Recoil", "healing-hp"],
  "effect.drain-adjacent-foes": ["Drain Adjacent Foes", "healing-hp"],
  "effect.faint-self": ["Faint Myself", "healing-hp"],
  "effect.faint-other": ["Faint the Other", "healing-hp"],
  // Field & Hazards
  "effect.set-weather": ["Set Weather", "field-hazards"],
  "effect.clear-weather": ["Clear Weather", "field-hazards"],
  "effect.set-terrain": ["Set Terrain", "field-hazards"],
  "effect.arena-tag": ["Set Field Effect", "field-hazards"],
  "effect.remove-arena-tags": ["Remove Field Effects", "field-hazards"],
  "effect.extend-field-duration": ["Extend Field Effect", "field-hazards"],
  // Items & Switching
  "effect.force-switch-out": ["Switch Out", "items-switching"],
  "effect.force-other-out": ["Force Out", "items-switching"],
  "effect.pass-positive-stages": ["Pass Stat Boosts", "items-switching"],
  "effect.remove-item": ["Remove Item", "items-switching"],
  "effect.steal-item": ["Steal Item", "items-switching"],
  "effect.use-item": ["Use Held Item", "items-switching"],
  "effect.consume-held-item": ["Consume Held Item", "items-switching"],
  "effect.transfer-item": ["Transfer Item", "items-switching"],
  "effect.reveal-held-items": ["Reveal Items", "items-switching"],
  "effect.restore-eaten-berry": ["Restore Berry", "items-switching"],
  "effect.raise-berry-threshold": ["Eat Berries Early", "items-switching"],
  "effect.multiply-berry-effect": ["Multiply Berry Effect", "items-switching"],
  // Special Rules
  "effect.message": ["Show Message", "special-rules"],
  "effect.multiply-weight": ["Multiply Weight", "special-rules"],
  "effect.more-double-battles": ["More Double Battles", "special-rules", true],
  "effect.copy-nature": ["Copy Nature", "special-rules", true],
  "effect.give-ability": ["Give Ability", "special-rules", true],
  "effect.match-weather-form": ["Match Weather Form", "special-rules", true],
  "effect.change-form": ["Change Form", "special-rules", true],
  "effect.ability-form-change": ["Ability Form Change", "special-rules", true],
  "effect.return-base-form": ["Return to Base Form", "special-rules", true],
  "effect.trigger-ability-form-change": ["Species Form Change", "special-rules", true],
  "effect.follow-weather-form": ["Follow Weather Forms", "special-rules", true],
  "effect.weather-forms-to-normal": ["Reset Weather Forms", "special-rules", true],
  "effect.arm-effect": ["Arm Effect", "special-rules", true],
  "effect.spend-first-move-bonus": ["Spend First-Move Bonus", "special-rules", true],
  "effect.restore-first-move-bonus": ["Restore First-Move Bonus", "special-rules", true],
  "effect.package": ["Built-In Mechanic", "special-rules", true],
};

function withPaletteData(def: EffectBase): Omit<EffectDef, "summary" | "category"> {
  const entry = EFFECT_PALETTE[def.id];
  if (entry === undefined) {
    throw new Error(`"${def.id}" has no palette title and group (vocabulary/effects.ts EFFECT_PALETTE)`);
  }
  const [title, paletteGroup, itemPaletteHidden] = entry;
  const aliasOf = effectAliasOf(def.id);
  return {
    ...def,
    title,
    paletteGroup,
    ...(aliasOf === undefined ? {} : { paletteHidden: true as const, aliasOf }),
    ...(itemPaletteHidden === true ? { itemPaletteHidden } : {}),
  };
}

/** The base effects plus the effects the librarian pass added (effects-library.ts). */
export const EFFECT_REGISTRY: readonly EffectDef[] = [...BASE_EFFECTS, ...LIBRARY_EFFECTS].map(def =>
  withVocabularyText(withPaletteData(def)),
);

/** Effects the Item Studio palette offers: runnable, not an alias, not an ability-only mechanic. */
export function itemPaletteEffects(registry: readonly EffectDef[] = EFFECT_REGISTRY): EffectDef[] {
  return registry.filter(def => def.implemented && def.paletteHidden !== true && def.itemPaletteHidden !== true);
}

/**
 * The label to show for an effect on a rule: the first matching `labelVariants` entry (trigger, exact params, non-zero
 * params), else the plain label. `values` are the effect's params; defaults are filled in here.
 */
export function effectLabelFor(def: EffectDef, whenId: string | undefined, values: ParamValues | undefined): string {
  const filled: Record<string, ParamValue> = Object.fromEntries(def.params.map(param => [param.id, param.default]));
  Object.assign(filled, values ?? {});
  const variant = def.labelVariants?.find(
    candidate =>
      (candidate.when === undefined || candidate.when === whenId)
      && Object.entries(candidate.params ?? {}).every(([key, value]) => filled[key] === value)
      && (candidate.nonZero ?? []).every(key => filled[key] !== 0 && filled[key] !== undefined),
  );
  return variant?.label ?? def.label;
}

const BY_ID: ReadonlyMap<string, EffectDef> = new Map(EFFECT_REGISTRY.map(def => [def.id, def]));

export function getEffect(id: string): EffectDef | undefined {
  return BY_ID.get(id);
}
