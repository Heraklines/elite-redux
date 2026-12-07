/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// PURE decomposed Item Catalog builder (ZERO game imports).
// Decomposes 68 real Elite Redux + PokéRogue Held Battle Items, Consumable/Picker UI Items,
// and Run-Wide/Party Passive Items into exact, parameterized, decoupled V2 blueprints so they
// can be searched, inspected, and cloned in BOTH Item Studio AND Ability Studio ("From ability / item")
// and used as verified recipe examples by the AI Item Composer.

import type { BlockRef, CompositionRuleV2, ConditionNode } from "../ability-studio/vocabulary/composition-types";
import type { CustomItemBlueprint, CustomItemKind, CustomItemTier, ItemEffectRef } from "./item-blueprint";

interface RuleShorthand {
  when: string;
  if?: ConditionNode[];
  do: BlockRef[];
  chance?: number;
}

export interface DecomposedItemEntry {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly kind: CustomItemKind;
  readonly tier: CustomItemTier;
  readonly icon: string;
  readonly iconTint?: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly blueprint: CustomItemBlueprint;
}

function heldItem(
  id: string,
  name: string,
  description: string,
  icon: string,
  tier: CustomItemTier,
  category: string,
  tags: readonly string[],
  rules: RuleShorthand[],
  opts: Partial<CustomItemBlueprint> = {},
): DecomposedItemEntry {
  const composition: CompositionRuleV2[] = rules.map((r, idx) => ({
    key: `${id}-r${idx + 1}`,
    when: { block: r.when },
    if: r.if ?? [],
    do: r.do,
    chance: r.chance ?? 100,
  }));
  return {
    id,
    name,
    description,
    kind: "held",
    tier,
    icon,
    ...(opts.iconTint ? { iconTint: opts.iconTint } : {}),
    category,
    tags,
    blueprint: {
      version: 1,
      id,
      name,
      description,
      kind: "held",
      tier,
      weight: opts.weight ?? 8,
      maxStack: opts.maxStack ?? 1,
      icon,
      consumable: opts.consumable ?? false,
      transferable: opts.transferable ?? true,
      stackMode: opts.stackMode ?? "none",
      ...(opts.iconTint ? { iconTint: opts.iconTint } : {}),
      ...(opts.speciesFilter ? { speciesFilter: opts.speciesFilter } : {}),
      ...(opts.charges ? { charges: opts.charges } : {}),
      composition,
    },
  };
}

function consumableItem(
  id: string,
  name: string,
  description: string,
  icon: string,
  tier: CustomItemTier,
  category: string,
  tags: readonly string[],
  ui: NonNullable<CustomItemBlueprint["ui"]>,
  effects: ItemEffectRef[],
  opts: Partial<CustomItemBlueprint> = {},
): DecomposedItemEntry {
  return {
    id,
    name,
    description,
    kind: "consumable",
    tier,
    icon,
    category,
    tags,
    blueprint: {
      version: 1,
      id,
      name,
      description,
      kind: "consumable",
      tier,
      weight: opts.weight ?? 12,
      maxStack: opts.maxStack ?? 1,
      icon,
      ui,
      effects,
    },
  };
}

function passiveItem(
  id: string,
  name: string,
  description: string,
  icon: string,
  tier: CustomItemTier,
  category: string,
  tags: readonly string[],
  passiveEffects: ItemEffectRef[],
  opts: Partial<CustomItemBlueprint> = {},
): DecomposedItemEntry {
  return {
    id,
    name,
    description,
    kind: "passive",
    tier,
    icon,
    ...(opts.iconTint ? { iconTint: opts.iconTint } : {}),
    category,
    tags,
    blueprint: {
      version: 1,
      id,
      name,
      description,
      kind: "passive",
      tier,
      weight: opts.weight ?? 6,
      maxStack: opts.maxStack ?? 3,
      icon,
      ...(opts.iconTint ? { iconTint: opts.iconTint } : {}),
      ...(opts.charges ? { charges: opts.charges } : {}),
      passiveEffects,
      ...(opts.composition ? { composition: opts.composition } : {}),
    },
  };
}

export function buildDecomposedItemCatalog(): DecomposedItemEntry[] {
  return [
    // =========================================================================
    // HELD BATTLE ITEMS (40 decomposed items)
    // =========================================================================
    heldItem(
      "life-orb",
      "Life Orb",
      "Boosts the holder's attack damage by 30%, at the cost of 10% max HP after landing a damaging hit.",
      "er_life_orb",
      "ROGUE",
      "Offense",
      ["damage", "recoil", "offense", "chip"],
      [
        {
          when: "calc.damage-dealt",
          if: [{ block: "move.damaging" }],
          do: [{ block: "effect.multiply-damage-dealt", params: { multiplier: 1.3 } }],
        },
        {
          when: "event.after-my-hit",
          if: [{ block: "move.damaging" }],
          do: [{ block: "effect.damage-percent", params: { target: "holder", percent: 10, basedOn: "holder" } }],
        },
      ],
    ),
    heldItem(
      "choice-band",
      "Choice Band",
      "Raises the holder's Attack stat by 50%.",
      "er_muscle_band",
      "ROGUE",
      "Offense",
      ["attack", "physical", "stat boost"],
      [
        {
          when: "calc.stat-value",
          if: [{ block: "stat.is", params: { stats: "Attack" } }],
          do: [{ block: "effect.multiply-stat", params: { stat: "ATK", multiplier: 1.5 } }],
        },
      ],
    ),
    heldItem(
      "choice-specs",
      "Choice Specs",
      "Raises the holder's Sp. Atk stat by 50%.",
      "er_wise_glasses",
      "ROGUE",
      "Offense",
      ["spatk", "special", "stat boost"],
      [
        {
          when: "calc.stat-value",
          if: [{ block: "stat.is", params: { stats: "Sp. Atk" } }],
          do: [{ block: "effect.multiply-stat", params: { stat: "SPATK", multiplier: 1.5 } }],
        },
      ],
    ),
    heldItem(
      "choice-scarf",
      "Choice Scarf",
      "Raises the holder's Speed stat by 50%.",
      "quick_claw",
      "ROGUE",
      "Speed",
      ["speed", "stat boost"],
      [
        {
          when: "calc.stat-value",
          if: [{ block: "stat.is", params: { stats: "Speed" } }],
          do: [{ block: "effect.multiply-stat", params: { stat: "SPD", multiplier: 1.5 } }],
        },
      ],
    ),
    heldItem(
      "assault-vest",
      "Assault Vest",
      "Raises the holder's Sp. Def by 50%.",
      "er_assault_vest",
      "ULTRA",
      "Defense",
      ["spdef", "bulk", "wall"],
      [
        {
          when: "calc.stat-value",
          if: [{ block: "stat.is", params: { stats: "Sp. Def" } }],
          do: [{ block: "effect.multiply-stat", params: { stat: "SPDEF", multiplier: 1.5 } }],
        },
      ],
    ),
    heldItem(
      "eviolite",
      "Eviolite",
      "Boosts Defense and Sp. Def by 50% if the holder is not fully evolved.",
      "eviolite",
      "ULTRA",
      "Defense",
      ["nfe", "defense", "spdef", "bulk"],
      [
        {
          when: "calc.stat-value",
          if: [
            { block: "mon.not-fully-evolved", params: { who: "holder" } },
            { block: "stat.is", params: { stats: "Defense, Sp. Def" } },
          ],
          do: [{ block: "effect.multiply-stat", params: { stat: "current", multiplier: 1.5 } }],
        },
      ],
      { speciesFilter: { notFullyEvolved: true } },
    ),
    heldItem(
      "rocky-helmet",
      "Rocky Helmet",
      "If the holder is hit by a contact move, the attacker loses 17% of its max HP.",
      "er_rocky_helmet",
      "ULTRA",
      "Defense",
      ["contact", "chip", "thorns", "retaliation"],
      [
        {
          when: "event.after-hit",
          if: [{ block: "move.flag", params: { flag: "MAKES_CONTACT" } }],
          do: [{ block: "effect.damage-percent", params: { target: "other", percent: 17, basedOn: "target" } }],
        },
      ],
    ),
    heldItem(
      "leftovers",
      "Leftovers",
      "Gradually restores 1/16 of the holder's max HP at the end of every turn.",
      "leftovers",
      "ROGUE",
      "Recovery",
      ["heal", "recovery", "end of turn", "sustain"],
      [
        {
          when: "event.end-of-turn",
          if: [],
          do: [
            {
              block: "effect.heal-fraction-of-max-hp",
              params: { target: "holder", denominator: 16, basedOn: "target" },
            },
          ],
        },
      ],
      { maxStack: 4, stackMode: "additive" },
    ),
    heldItem(
      "black-sludge",
      "Black Sludge",
      "Restores 1/16 max HP each turn to Poison-types, but hurts non-Poison holders for 12% max HP.",
      "black_sludge",
      "ULTRA",
      "Recovery",
      ["poison", "heal", "chip", "type conditional"],
      [
        {
          when: "event.end-of-turn",
          if: [{ block: "mon.has-type", params: { who: "holder", type: "POISON" } }],
          do: [
            {
              block: "effect.heal-fraction-of-max-hp",
              params: { target: "holder", denominator: 16, basedOn: "target" },
            },
          ],
        },
        {
          when: "event.end-of-turn",
          if: [{ not: { block: "mon.has-type", params: { who: "holder", type: "POISON" } } }],
          do: [
            {
              block: "effect.damage-percent",
              params: { target: "holder", percent: 12, basedOn: "holder", sparedTypes: "Poison" },
            },
          ],
        },
      ],
    ),
    heldItem(
      "shell-bell",
      "Shell Bell",
      "Heals the holder for 12% of the damage dealt whenever its attack lands.",
      "shell_bell",
      "ROGUE",
      "Recovery",
      ["drain", "lifesteal", "heal", "on hit"],
      [
        {
          when: "event.after-my-hit",
          if: [{ block: "move.damaging" }],
          do: [{ block: "effect.drain", params: { percent: 12 } }],
        },
      ],
      { maxStack: 4, stackMode: "additive" },
    ),
    heldItem(
      "focus-sash",
      "Focus Sash",
      "If the holder is at full HP, it endures a lethal hit with 1 HP remaining. Single use.",
      "focus_band",
      "ULTRA",
      "Defense",
      ["survive", "endure", "1 hp", "single use", "sturdy"],
      [
        {
          when: "calc.damage-taken",
          if: [{ block: "hp.full", params: { who: "holder" } }],
          do: [{ block: "effect.survive-lethal-hit" }],
        },
      ],
      { consumable: true },
    ),
    heldItem(
      "float-stone",
      "Float Stone",
      "Halves the holder's weight, reducing damage taken from Low Kick and Grass Knot.",
      "er_float_stone",
      "GREAT",
      "Defense",
      ["weight", "light metal", "low kick", "grass knot"],
      [
        {
          when: "calc.weight",
          if: [],
          do: [{ block: "effect.multiply-weight", params: { multiplier: 0.5 } }],
        },
      ],
    ),
    heldItem(
      "expert-belt",
      "Expert Belt",
      "Boosts the damage of the holder's super-effective moves by 20%.",
      "er_expert_belt",
      "ULTRA",
      "Offense",
      ["super effective", "damage boost", "coverage"],
      [
        {
          when: "calc.damage-dealt",
          if: [{ block: "move.effectiveness", params: { cmp: "gte", n: 2 } }],
          do: [{ block: "effect.multiply-damage-dealt", params: { multiplier: 1.2 } }],
        },
      ],
    ),
    heldItem(
      "muscle-band",
      "Muscle Band",
      "Boosts physical moves by 10% and protects the holder's Attack from being lowered.",
      "er_muscle_band",
      "ULTRA",
      "Offense",
      ["physical", "power", "protect attack"],
      [
        {
          when: "calc.move-power",
          if: [{ block: "move.category", params: { category: "PHYSICAL" } }],
          do: [{ block: "effect.multiply-power", params: { multiplier: 1.1 } }],
        },
        {
          when: "cancel.stat-protect",
          if: [{ block: "stat.is", params: { stats: "Attack" } }],
          do: [{ block: "effect.negate" }],
        },
      ],
    ),
    heldItem(
      "wise-glasses",
      "Wise Glasses",
      "Boosts special moves by 10% and protects the holder's Sp. Atk from being lowered.",
      "er_wise_glasses",
      "ULTRA",
      "Offense",
      ["special", "power", "protect spatk"],
      [
        {
          when: "calc.move-power",
          if: [{ block: "move.category", params: { category: "SPECIAL" } }],
          do: [{ block: "effect.multiply-power", params: { multiplier: 1.1 } }],
        },
        {
          when: "cancel.stat-protect",
          if: [{ block: "stat.is", params: { stats: "Sp. Atk" } }],
          do: [{ block: "effect.negate" }],
        },
      ],
    ),
    heldItem(
      "punching-glove",
      "Punching Glove",
      "Boosts the power of the holder's punching moves by 10%.",
      "er_punching_glove",
      "ULTRA",
      "Offense",
      ["punch", "move flag", "power"],
      [
        {
          when: "calc.move-power",
          if: [{ block: "move.flag", params: { flag: "PUNCHING_MOVE" } }],
          do: [{ block: "effect.multiply-power", params: { multiplier: 1.1 } }],
        },
      ],
    ),
    heldItem(
      "weakness-policy",
      "Weakness Policy",
      "Sharply raises Attack and Sp. Atk (+2) when hit by a super-effective move, then consumes itself.",
      "er_weakness_policy",
      "ULTRA",
      "Reactive",
      ["super effective", "stat boost", "single use", "reactive"],
      [
        {
          when: "event.after-hit",
          if: [{ block: "move.effectiveness", params: { cmp: "gte", n: 2 } }, { block: "move.damaging" }],
          do: [
            { block: "effect.stat-stages", params: { target: "me", stats: "Attack, Sp. Atk", stages: 2 } },
            { block: "effect.consume-held-item" },
          ],
        },
      ],
    ),
    heldItem(
      "air-balloon",
      "Air Balloon",
      "Grants Ground immunity until the holder is hit by a damaging attack, which pops the balloon.",
      "er_air_balloon",
      "ULTRA",
      "Defense",
      ["ground immune", "levitate", "pop", "hybrid", "single use"],
      [
        {
          when: "calc.move-immunity",
          if: [],
          do: [{ block: "effect.immune-to-type", params: { type: "GROUND" } }],
        },
        {
          when: "event.after-hit",
          if: [{ block: "move.damaging" }],
          do: [{ block: "effect.consume-held-item" }],
        },
      ],
    ),
    heldItem(
      "white-herb",
      "White Herb",
      "Restores any lowered stat stages back to 0 when a stat drops, then consumes itself.",
      "white_herb",
      "GREAT",
      "Reactive",
      ["reset stats", "clear drops", "stat restore", "single use"],
      [
        {
          when: "event.stat-changed",
          if: [{ block: "stage.has-negative", params: { who: "holder" } }],
          do: [
            { block: "effect.reset-negative-stages", params: { target: "holder" } },
            { block: "effect.consume-held-item" },
          ],
        },
      ],
      { maxStack: 2 },
    ),
    heldItem(
      "mental-herb",
      "Mental Herb",
      "Cures Taunt, Encore, Infatuation, Torment, Disable, and Heal Block at turn end, then consumes itself.",
      "er_mental_herb",
      "GREAT",
      "Reactive",
      ["taunt", "encore", "mental", "cleanse", "single use"],
      [
        {
          when: "event.end-of-turn",
          if: [{ block: "tag.has-mental", params: { who: "holder" } }],
          do: [
            { block: "effect.cure-mental-tags", params: { target: "holder" } },
            { block: "effect.consume-held-item" },
          ],
        },
      ],
    ),
    heldItem(
      "red-card",
      "Red Card",
      "Forces the attacker to switch out when the holder is hit by a damaging move, then consumes itself.",
      "er_red_card",
      "ULTRA",
      "Tactical",
      ["force switch", "phaze", "reactive", "single use"],
      [
        {
          when: "event.after-hit",
          if: [{ block: "move.damaging" }],
          do: [{ block: "effect.force-other-out", params: { target: "other" } }, { block: "effect.consume-held-item" }],
        },
      ],
    ),
    heldItem(
      "eject-button",
      "Eject Button",
      "Switches the holder out immediately when hit by a damaging move, then consumes itself.",
      "er_eject_button",
      "GREAT",
      "Tactical",
      ["pivot", "switch out", "reactive", "single use"],
      [
        {
          when: "event.after-hit",
          if: [{ block: "move.damaging" }],
          do: [{ block: "effect.force-switch-out" }, { block: "effect.consume-held-item" }],
        },
      ],
    ),
    heldItem(
      "eject-pack",
      "Eject Pack",
      "Switches the holder out whenever one of its stats is lowered, then consumes itself.",
      "er_eject_pack",
      "GREAT",
      "Tactical",
      ["pivot", "stat drop", "switch out", "single use"],
      [
        {
          when: "event.stat-changed",
          if: [{ block: "stage.has-negative", params: { who: "holder" } }],
          do: [{ block: "effect.force-switch-out" }, { block: "effect.consume-held-item" }],
        },
      ],
    ),
    heldItem(
      "throat-spray",
      "Throat Spray",
      "Raises Sp. Atk by 1 stage when the holder lands a sound-based move, then consumes itself.",
      "er_throat_spray",
      "ULTRA",
      "Reactive",
      ["sound", "spatk", "boost", "single use"],
      [
        {
          when: "event.after-my-hit",
          if: [{ block: "move.flag", params: { flag: "SOUND_BASED" } }],
          do: [
            { block: "effect.stat-stage", params: { target: "holder", stat: "SPATK", stages: 1 } },
            { block: "effect.consume-held-item" },
          ],
        },
      ],
    ),
    heldItem(
      "adrenaline-orb",
      "Adrenaline Orb",
      "Raises Speed by 1 stage when Intimidate hits the holder, then consumes itself.",
      "er_adrenaline_orb",
      "GREAT",
      "Reactive",
      ["intimidate", "speed", "single use"],
      [
        {
          when: "event.intimidated",
          if: [],
          do: [
            { block: "effect.stat-stage", params: { target: "holder", stat: "SPD", stages: 1 } },
            { block: "effect.consume-held-item" },
          ],
        },
      ],
    ),
    heldItem(
      "room-service",
      "Room Service",
      "Lowers the holder's Speed by 1 stage while Trick Room is active, then consumes itself.",
      "er_room_service",
      "GREAT",
      "Tactical",
      ["trick room", "speed", "slow", "single use"],
      [
        {
          when: "event.end-of-turn",
          if: [{ block: "field.trick-room" }],
          do: [
            { block: "effect.stat-stage", params: { target: "holder", stat: "SPD", stages: -1 } },
            { block: "effect.consume-held-item" },
          ],
        },
      ],
    ),
    heldItem(
      "covert-cloak",
      "Covert Cloak",
      "Shields the holder from secondary effects of incoming moves (flinch, burns, drops).",
      "er_covert_cloak",
      "ULTRA",
      "Defense",
      ["shield dust", "secondary effects", "flinch immune"],
      [
        {
          when: "calc.incoming-effect-chance",
          if: [],
          do: [{ block: "effect.ignore-secondary-effects" }],
        },
      ],
    ),
    heldItem(
      "clear-amulet",
      "Clear Amulet",
      "Prevents foes from lowering any of the holder's stats.",
      "er_clear_amulet",
      "ULTRA",
      "Defense",
      ["clear body", "stat protection", "intimidate immune"],
      [
        {
          when: "cancel.stat-protect",
          if: [],
          do: [{ block: "effect.negate" }],
        },
      ],
    ),
    heldItem(
      "safety-goggles",
      "Safety Goggles",
      "Protects the holder from weather damage and powder moves.",
      "er_safety_goggles",
      "ULTRA",
      "Defense",
      ["overcoat", "weather", "powder", "spore immune"],
      [
        {
          when: "cancel.weather-damage",
          if: [],
          do: [{ block: "effect.negate" }],
        },
        {
          when: "calc.move-immunity",
          if: [{ block: "move.flag", params: { flag: "POWDER_MOVE" } }],
          do: [{ block: "effect.negate" }],
        },
      ],
    ),
    heldItem(
      "wide-lens",
      "Wide Lens",
      "Boosts the accuracy of the holder's moves by 10% per stack.",
      "wide_lens",
      "ULTRA",
      "Utility",
      ["accuracy", "aim", "stackable"],
      [
        {
          when: "calc.accuracy",
          if: [],
          do: [{ block: "effect.multiply-accuracy", params: { multiplier: 1.1 } }],
        },
      ],
      { maxStack: 3, stackMode: "additive" },
    ),
    heldItem(
      "zoom-lens",
      "Zoom Lens",
      "Boosts the holder's move accuracy by 20% when acting after the target.",
      "er_zoom_lens",
      "ULTRA",
      "Utility",
      ["accuracy", "slow", "moving last"],
      [
        {
          when: "calc.accuracy",
          if: [{ block: "time.acted-before", params: { order: "other-first" } }],
          do: [{ block: "effect.multiply-accuracy", params: { multiplier: 1.2 } }],
        },
      ],
    ),
    heldItem(
      "scope-lens",
      "Scope Lens",
      "Raises the holder's critical-hit ratio by +1 stage per stack.",
      "scope_lens",
      "ULTRA",
      "Offense",
      ["crit", "critical hit", "super luck"],
      [
        {
          when: "calc.crit-stage",
          if: [],
          do: [{ block: "effect.raise-crit-stage", params: { stages: 1 } }],
        },
      ],
      { maxStack: 3, stackMode: "additive" },
    ),
    heldItem(
      "custap-berry",
      "Custap Berry",
      "Lets the holder move first in its priority bracket when at 25% HP or lower.",
      "quick_claw",
      "ROGUE",
      "Berries",
      ["priority", "go first", "turn order", "pinch berry", "custap"],
      [
        {
          when: "calc.speed-bypass",
          if: [{ block: "hp.at-most", params: { who: "holder", pct: 25 } }],
          do: [{ block: "effect.jump-turn-order" }],
        },
      ],
      { consumable: true },
    ),
    heldItem(
      "kings-rock",
      "King's Rock",
      "Gives damaging attacks a 10% chance to make the target flinch.",
      "kings_rock",
      "ROGUE",
      "Offense",
      ["flinch", "on hit", "rng"],
      [
        {
          when: "event.after-my-hit",
          if: [{ block: "move.damaging" }, { block: "rng.chance", params: { pct: 10 } }],
          do: [{ block: "effect.apply-tag", params: { target: "other", tag: "Flinched" } }],
        },
      ],
      { maxStack: 3 },
    ),
    heldItem(
      "flame-orb",
      "Flame Orb",
      "Burns the holder at the end of the turn if it has no status condition (synergizes with Guts/Flare Boost).",
      "flame_orb",
      "ULTRA",
      "Status",
      ["burn", "self status", "guts", "facade"],
      [
        {
          when: "event.end-of-turn",
          if: [{ block: "status.has", params: { who: "holder", status: "NONE" } }],
          do: [{ block: "effect.inflict-status", params: { target: "holder", status: "BURN" } }],
        },
      ],
    ),
    heldItem(
      "toxic-orb",
      "Toxic Orb",
      "Badly poisons the holder at the end of the turn if it has no status condition (synergizes with Poison Heal/Toxic Boost).",
      "toxic_orb",
      "ULTRA",
      "Status",
      ["toxic", "poison", "self status", "poison heal"],
      [
        {
          when: "event.end-of-turn",
          if: [{ block: "status.has", params: { who: "holder", status: "NONE" } }],
          do: [{ block: "effect.inflict-status", params: { target: "holder", status: "TOXIC" } }],
        },
      ],
    ),
    heldItem(
      "sticky-barb",
      "Sticky Barb",
      "Damages the holder for 12% max HP each turn and latches onto contact attackers holding no item.",
      "er_sticky_barb",
      "GREAT",
      "Tactical",
      ["chip", "transfer", "contact", "trick"],
      [
        {
          when: "event.end-of-turn",
          if: [],
          do: [{ block: "effect.damage-percent", params: { target: "holder", percent: 12, basedOn: "holder" } }],
        },
        {
          when: "event.after-hit",
          if: [{ block: "move.flag", params: { flag: "MAKES_CONTACT" } }],
          do: [{ block: "effect.transfer-item", params: { mode: "give-to-other" } }],
        },
      ],
    ),
    heldItem(
      "sitrus-berry",
      "Sitrus Berry",
      "Restores 25% of max HP when the holder drops to 50% HP or lower, then consumes itself.",
      "sitrus_berry",
      "COMMON",
      "Berries",
      ["berry", "heal", "pinch", "single use"],
      [
        {
          when: "event.after-taking-damage",
          if: [{ block: "hp.at-most", params: { who: "holder", pct: 50 } }],
          do: [
            { block: "effect.heal-percent", params: { target: "holder", percent: 25, instant: true } },
            { block: "effect.consume-held-item" },
          ],
        },
      ],
      { maxStack: 2 },
    ),
    heldItem(
      "lum-berry",
      "Lum Berry",
      "Immediately cures any status condition inflicted on the holder, then consumes itself.",
      "lum_berry",
      "GREAT",
      "Berries",
      ["berry", "cure status", "cleanse", "single use"],
      [
        {
          when: "event.got-status",
          if: [],
          do: [
            { block: "effect.cure-status", params: { target: "holder", status: "ANY", alsoErAilments: true } },
            { block: "effect.consume-held-item" },
          ],
        },
      ],
      { maxStack: 2 },
    ),
    heldItem(
      "leppa-berry",
      "Leppa Berry",
      "Restores 10 PP to the holder's lowest-PP move at turn end, then consumes itself.",
      "leppa_berry",
      "COMMON",
      "Berries",
      ["berry", "pp restore", "single use"],
      [
        {
          when: "event.end-of-turn",
          if: [],
          do: [
            { block: "effect.restore-pp", params: { target: "holder", which: "lowest-pp", amount: 10 } },
            { block: "effect.consume-held-item" },
          ],
        },
      ],
      { maxStack: 2 },
    ),
    heldItem(
      "chili-sample",
      "Chili Sample",
      "The holder's damaging moves gain a 10% chance to burn the target.",
      "charcoal",
      "ULTRA",
      "Community",
      ["burn", "on hit", "status", "community"],
      [
        {
          when: "event.after-my-hit",
          if: [{ block: "move.damaging" }, { block: "rng.chance", params: { pct: 10 } }],
          do: [{ block: "effect.inflict-status", params: { target: "other", status: "BURN" } }],
        },
      ],
      { iconTint: "#ff5533" },
    ),
    heldItem(
      "copper-rod",
      "Copper Rod",
      "10% chance to paralyze on contact, both when attacking and when struck.",
      "quick_claw",
      "ULTRA",
      "Community",
      ["paralyze", "contact", "static", "community"],
      [
        {
          when: "event.after-my-hit",
          if: [
            { block: "move.flag", params: { flag: "MAKES_CONTACT" } },
            { block: "rng.chance", params: { pct: 10 } },
          ],
          do: [{ block: "effect.inflict-status", params: { target: "other", status: "PARALYSIS" } }],
        },
        {
          when: "event.after-hit",
          if: [
            { block: "move.flag", params: { flag: "MAKES_CONTACT" } },
            { block: "rng.chance", params: { pct: 10 } },
          ],
          do: [{ block: "effect.inflict-status", params: { target: "other", status: "PARALYSIS" } }],
        },
      ],
      { iconTint: "#d98850" },
    ),
    heldItem(
      "lucky-heart",
      "Lucky Heart",
      "Adds +15% flat secondary effect chance to the holder's moves per stack.",
      "healing_charm",
      "ULTRA",
      "Community",
      ["effect chance", "serene grace", "luck", "community"],
      [
        {
          when: "calc.effect-chance",
          if: [],
          do: [{ block: "effect.add-effect-chance", params: { bonus: 15 } }],
        },
      ],
      { iconTint: "#ff7faa", maxStack: 2, stackMode: "additive" },
    ),
    heldItem(
      "mystical-rock",
      "Mystical Rock",
      "Extends active weather and terrain durations by +3 turns when they change.",
      "mystical_rock",
      "ULTRA",
      "Field",
      ["weather", "terrain", "heat rock", "damp rock", "duration"],
      [
        {
          when: "event.weather-changed",
          if: [],
          do: [{ block: "effect.extend-field-duration", params: { fieldKind: "weather", extraTurns: 3 } }],
        },
        {
          when: "event.terrain-changed",
          if: [],
          do: [{ block: "effect.extend-field-duration", params: { fieldKind: "terrain", extraTurns: 3 } }],
        },
      ],
    ),
    heldItem(
      "type-booster-charcoal",
      "Charcoal (Type Booster)",
      "Boosts Fire-type move power by 20% per stack (template for any type booster).",
      "charcoal",
      "GREAT",
      "Offense",
      ["fire", "type boost", "power", "stackable"],
      [
        {
          when: "calc.move-power",
          if: [{ block: "move.type", params: { type: "FIRE" } }],
          do: [{ block: "effect.multiply-power", params: { multiplier: 1.2 } }],
        },
      ],
      { maxStack: 99, stackMode: "additive" },
    ),

    // =========================================================================
    // CONSUMABLE / PICKER UI ITEMS (15 decomposed items)
    // =========================================================================
    consumableItem(
      "hyper-potion",
      "Hyper Potion",
      "Restores 200 HP to a single injured Pokemon.",
      "hyper_potion",
      "GREAT",
      "Healing",
      ["potion", "heal", "hp"],
      { partyPicker: true, partyFilter: "injured", listPicker: "none" },
      [{ block: "item.heal-hp-flat", params: { amount: 200, scope: "target" } }],
    ),
    consumableItem(
      "full-restore",
      "Full Restore",
      "Fully restores HP and cures any status condition on the chosen Pokemon.",
      "full_restore",
      "ULTRA",
      "Healing",
      ["heal", "cure status", "full hp"],
      { partyPicker: true, partyFilter: "any", listPicker: "none" },
      [
        { block: "item.heal-hp-percent", params: { percent: 100, scope: "target" } },
        { block: "item.cure-status", params: { status: "ANY", alsoErAilments: true, scope: "target" } },
      ],
    ),
    consumableItem(
      "max-revive",
      "Max Revive",
      "Revives a fainted Pokemon with 100% of its max HP.",
      "max_revive",
      "ULTRA",
      "Healing",
      ["revive", "fainted", "full hp"],
      { partyPicker: true, partyFilter: "fainted", listPicker: "none" },
      [{ block: "item.revive-percent", params: { percent: 100, cureStatus: true, scope: "target" } }],
    ),
    consumableItem(
      "sacred-ash",
      "Sacred Ash",
      "Revives all fainted party members and restores the entire party to 100% HP and clean status.",
      "sacred_ash",
      "ROGUE",
      "Healing",
      ["revive", "party", "full heal"],
      { partyPicker: false, partyFilter: "any", listPicker: "none" },
      [
        { block: "item.revive-percent", params: { percent: 100, cureStatus: true, scope: "party" } },
        { block: "item.heal-hp-percent", params: { percent: 100, scope: "party" } },
        { block: "item.cure-status", params: { status: "ANY", alsoErAilments: true, scope: "party" } },
      ],
    ),
    consumableItem(
      "max-elixir",
      "Max Elixir",
      "Fully restores PP for every move on the chosen Pokemon.",
      "max_elixir",
      "ULTRA",
      "Recovery",
      ["pp", "elixir", "refill"],
      { partyPicker: true, partyFilter: "has-moves", listPicker: "none" },
      [{ block: "item.pp-restore", params: { amount: 64, which: "all-moves", full: true, scope: "target" } }],
    ),
    consumableItem(
      "pp-max",
      "PP Max",
      "Maximizes the PP stages (+3) of a chosen move.",
      "pp_max",
      "ULTRA",
      "Training",
      ["pp up", "pp max", "move picker"],
      { partyPicker: true, partyFilter: "has-moves", listPicker: "known-moves", listTitle: "Choose a Move" },
      [{ block: "item.pp-up", params: { amount: 3, which: "chosen-move" } }],
    ),
    consumableItem(
      "rare-candy",
      "Rare Candy",
      "Raises the level of a chosen Pokemon by 1.",
      "rare_candy",
      "GREAT",
      "Growth",
      ["level", "candy", "exp"],
      { partyPicker: true, partyFilter: "any", listPicker: "none" },
      [{ block: "item.level-up", params: { levels: 1, scope: "target" } }],
    ),
    consumableItem(
      "rarer-candy",
      "Rarer Candy",
      "Raises the level of every Pokemon in your party by 1.",
      "rarer_candy",
      "ROGUE",
      "Growth",
      ["level", "party", "candy"],
      { partyPicker: false, partyFilter: "any", listPicker: "none" },
      [{ block: "item.level-up", params: { levels: 1, scope: "party" } }],
    ),
    consumableItem(
      "nature-mint",
      "Nature Mint",
      "Opens the nature picker to change a Pokemon's nature.",
      "mint",
      "ULTRA",
      "Training",
      ["mint", "nature", "picker"],
      { partyPicker: true, partyFilter: "any", listPicker: "natures", listTitle: "Choose New Nature" },
      [{ block: "item.set-nature", params: { nature: "chosen-nature" } }],
    ),
    consumableItem(
      "gold-bottle-cap",
      "Gold Bottle Cap",
      "Maximizes all 6 IVs of the chosen Pokemon to 31.",
      "relic_gold",
      "MASTER",
      "Training",
      ["iv", "hyper training", "perfect"],
      { partyPicker: true, partyFilter: "any", listPicker: "none" },
      [{ block: "item.boost-iv", params: { stat: "ALL", amount: 31, setToMax: true } }],
    ),
    consumableItem(
      "ability-capsule",
      "Ability Capsule",
      "Lets the player pick a new primary ability for the chosen Pokemon.",
      "ability_capsule",
      "ULTRA",
      "Abilities",
      ["ability", "picker", "capsule"],
      { partyPicker: true, partyFilter: "any", listPicker: "abilities", listTitle: "Choose Ability" },
      [{ block: "item.change-ability", params: { abilitySource: "chosen-ability" } }],
    ),
    consumableItem(
      "tera-shard",
      "Tera Shard",
      "Lets the player choose a new Tera Type for the chosen Pokemon.",
      "tera_orb",
      "ULTRA",
      "Tera",
      ["tera", "type", "picker"],
      { partyPicker: true, partyFilter: "any", listPicker: "types", listTitle: "Choose Tera Type" },
      [{ block: "item.change-tera-type", params: { teraType: "chosen-type" } }],
    ),
    consumableItem(
      "memory-mushroom",
      "Memory Mushroom",
      "Opens the learnable-move picker to teach a move to the chosen Pokemon.",
      "memory_mushroom",
      "GREAT",
      "Moves",
      ["move tutor", "teach move", "picker"],
      { partyPicker: true, partyFilter: "any", listPicker: "learnable-moves", listTitle: "Choose Move to Teach" },
      [{ block: "item.teach-move", params: { moveSource: "chosen-move" } }],
    ),
    consumableItem(
      "x-attack",
      "X Attack",
      "Grants +1 Attack stage to the whole party for the next 5 waves.",
      "x_attack",
      "COMMON",
      "Wave Buff",
      ["x item", "temp boost", "attack", "waves"],
      { partyPicker: false, partyFilter: "any", listPicker: "none" },
      [{ block: "item.temp-stat-boost", params: { stat: "ATK", stages: 1, waves: 5 } }],
    ),
    consumableItem(
      "dire-hit",
      "Dire Hit",
      "Grants +1 critical-hit stage to the whole party for the next 5 waves.",
      "dire_hit",
      "COMMON",
      "Wave Buff",
      ["crit", "temp boost", "waves"],
      { partyPicker: false, partyFilter: "any", listPicker: "none" },
      [{ block: "item.temp-crit-boost", params: { stages: 1, waves: 5 } }],
    ),

    // =========================================================================
    // RUN-WIDE / PARTY PASSIVE ITEMS (12 decomposed items)
    // =========================================================================
    passiveItem(
      "exp-charm",
      "Exp. Charm",
      "Permanently increases party EXP earned by +25% per stack.",
      "exp_charm",
      "GREAT",
      "Progression",
      ["exp", "charm", "leveling"],
      [{ block: "passive.exp-multiplier", params: { percent: 25 } }],
      { maxStack: 5 },
    ),
    passiveItem(
      "super-exp-charm",
      "Super Exp. Charm",
      "Permanently increases party EXP earned by +60% per stack.",
      "super_exp_charm",
      "ULTRA",
      "Progression",
      ["exp", "charm", "leveling"],
      [{ block: "passive.exp-multiplier", params: { percent: 60 } }],
      { maxStack: 3 },
    ),
    passiveItem(
      "amulet-coin",
      "Amulet Coin",
      "Permanently increases battle prize money by +20% per stack.",
      "amulet_coin",
      "ULTRA",
      "Economy",
      ["money", "gold", "economy"],
      [{ block: "passive.money-multiplier", params: { percent: 20 } }],
      { maxStack: 5 },
    ),
    passiveItem(
      "healing-charm",
      "Healing Charm",
      "Permanently increases HP restored by items and healing moves by +10% per stack.",
      "healing_charm",
      "ULTRA",
      "Utility",
      ["healing", "potions", "sustain"],
      [{ block: "passive.healing-multiplier", params: { percent: 10 } }],
      { maxStack: 5 },
    ),
    passiveItem(
      "shiny-charm",
      "Shiny Charm",
      "Permanently boosts wild Shiny Pokemon encounter odds.",
      "shiny_charm",
      "MASTER",
      "Progression",
      ["shiny", "luck", "charm"],
      [{ block: "passive.shiny-rate", params: { bonusRolls: 1 } }],
      { maxStack: 4 },
    ),
    passiveItem(
      "catching-charm",
      "Catching Charm",
      "Permanently raises critical capture odds when throwing Poke Balls.",
      "catching_charm",
      "ROGUE",
      "Progression",
      ["catch", "pokeball", "charm"],
      [{ block: "passive.critical-catch", params: { bonusStages: 1 } }],
      { maxStack: 3 },
    ),
    passiveItem(
      "berry-pouch",
      "Berry Pouch",
      "Gives eaten berries a 30% chance per stack not to be consumed.",
      "berry_pouch",
      "ROGUE",
      "Utility",
      ["berry", "preserve", "reuse"],
      [{ block: "passive.preserve-berry", params: { stacks: 1 } }],
      { maxStack: 3 },
    ),
    passiveItem(
      "golden-pokeball",
      "Golden Poke Ball",
      "Permanently adds +1 extra item slot in the post-wave reward shop.",
      "golden_pokeball",
      "ROGUE",
      "Economy",
      ["shop", "extra slot", "rewards"],
      [{ block: "passive.extra-shop-slot", params: { slots: 1 } }],
      { maxStack: 3 },
    ),
    passiveItem(
      "coin-case",
      "Coin Case",
      "Earns compound interest on your held Pokedollars after waves.",
      "coin_case",
      "ROGUE",
      "Economy",
      ["interest", "money", "passive income"],
      [{ block: "passive.interest-rate", params: { stacks: 1 } }],
      { maxStack: 5 },
    ),
    passiveItem(
      "mega-bracelet",
      "Mega Bracelet",
      "Permanently unlocks Mega Evolution for your run.",
      "mega_bracelet",
      "ROGUE",
      "Key Items",
      ["mega", "unlock", "key item"],
      [{ block: "passive.unlock-mechanic", params: { mechanic: "mega" } }],
      { maxStack: 1 },
    ),
    passiveItem(
      "tera-orb",
      "Tera Orb",
      "Permanently unlocks Terastallization for your run.",
      "tera_orb",
      "ROGUE",
      "Key Items",
      ["tera", "unlock", "key item"],
      [{ block: "passive.unlock-mechanic", params: { mechanic: "tera" } }],
      { maxStack: 1 },
    ),
    passiveItem(
      "lock-capsule",
      "Lock Capsule",
      "Unlocks rarity tier locking when rerolling the post-wave shop.",
      "lock_capsule",
      "ROGUE",
      "Economy",
      ["shop", "lock", "reroll"],
      [{ block: "passive.unlock-mechanic", params: { mechanic: "lock-capsule" } }],
      { maxStack: 1 },
    ),
    // =========================================================================
    // CHARGE-BASED ITEMS (Ward Stones, Conditional Charge Buildup & Party Relic)
    // =========================================================================
    heldItem(
      "minor-ward-stone",
      "Minor Ward Stone",
      "Holds 1 charge. Instantly blocks an incoming status or crowd-control effect (flinch, confusion, Taunt, Encore, Frostbite, Bleed, Fear), spending 1 charge. Recharges after 10 won waves; arrives empty if stolen.",
      "absolite",
      "ROGUE",
      "Ward & Charges",
      ["ward stone", "charges", "block status", "block flinch", "block confusion", "recharge", "crowd control"],
      [
        {
          when: "cancel.status-immunity",
          if: [{ block: "status.incoming", params: { status: "ANY" } }],
          do: [{ block: "effect.negate-with-charge", params: { cost: 1, ignoreSelf: true, slot: "default" } }],
        },
        {
          when: "cancel.battle-effect-immunity",
          if: [{ block: "tag.incoming", params: { tags: "ANY_CC" } }],
          do: [{ block: "effect.negate-with-charge", params: { cost: 1, ignoreSelf: true, slot: "default" } }],
        },
      ],
      {
        iconTint: "#BFE8FF",
        transferable: true,
        charges: {
          maxCharges: 1,
          startCharges: 1,
          rechargeWaves: 10,
          rechargeAmount: 0,
          drainOnSteal: true,
          resetScope: "never",
        },
      },
    ),
    heldItem(
      "greater-ward-stone",
      "Greater Ward Stone",
      "Holds 2 charges. Instantly blocks incoming statuses and crowd-control effects by spending 1 charge each. Refills both charges after 15 won waves; arrives empty if stolen.",
      "absolite",
      "MASTER",
      "Ward & Charges",
      ["ward stone", "charges", "block status", "block cc", "recharge", "2 charges"],
      [
        {
          when: "cancel.status-immunity",
          if: [{ block: "status.incoming", params: { status: "ANY" } }],
          do: [{ block: "effect.negate-with-charge", params: { cost: 1, ignoreSelf: true, slot: "default" } }],
        },
        {
          when: "cancel.battle-effect-immunity",
          if: [{ block: "tag.incoming", params: { tags: "ANY_CC" } }],
          do: [{ block: "effect.negate-with-charge", params: { cost: 1, ignoreSelf: true, slot: "default" } }],
        },
      ],
      {
        iconTint: "#52E8FF",
        transferable: true,
        charges: {
          maxCharges: 2,
          startCharges: 2,
          rechargeWaves: 15,
          rechargeAmount: 0,
          drainOnSteal: true,
          resetScope: "never",
        },
      },
    ),
    heldItem(
      "prime-ward-stone",
      "Prime Ward Stone",
      "Holds 3 charges and cannot be stolen. Instantly blocks incoming statuses and crowd-control effects by spending 1 charge each. Refills after 20 won waves.",
      "absolite",
      "MASTER",
      "Ward & Charges",
      ["ward stone", "charges", "prime", "unstealable", "legendary resistance", "3 charges"],
      [
        {
          when: "cancel.status-immunity",
          if: [{ block: "status.incoming", params: { status: "ANY" } }],
          do: [{ block: "effect.negate-with-charge", params: { cost: 1, ignoreSelf: true, slot: "default" } }],
        },
        {
          when: "cancel.battle-effect-immunity",
          if: [{ block: "tag.incoming", params: { tags: "ANY_CC" } }],
          do: [{ block: "effect.negate-with-charge", params: { cost: 1, ignoreSelf: true, slot: "default" } }],
        },
      ],
      {
        iconTint: "#FF2746",
        transferable: false,
        charges: {
          maxCharges: 3,
          startCharges: 3,
          rechargeWaves: 20,
          rechargeAmount: 0,
          drainOnSteal: true,
          resetScope: "never",
        },
      },
    ),
    heldItem(
      "kinetic-capacitor",
      "Kinetic Capacitor",
      "Starts at 0 charges (max 5). Gains +1 charge when hit by a damaging attack. Deals +10% damage per charge. At 5 charges, attacking discharges all charges to heal 35% max HP and raise Speed by +2.",
      "er_cell_battery",
      "ULTRA",
      "Ward & Charges",
      ["charges", "gain charge", "spend charge", "scale damage", "counter", "buildup"],
      [
        {
          when: "event.after-hit",
          if: [{ block: "move.damaging" }],
          do: [{ block: "effect.gain-charge", params: { target: "holder", amount: 1, max: 5, slot: "default" } }],
        },
        {
          when: "calc.damage-dealt",
          if: [{ block: "move.damaging" }],
          do: [
            {
              block: "effect.multiply-damage-per-charge",
              params: { percentPerCharge: 10, maxShiftPercent: 50, slot: "default" },
            },
          ],
        },
        {
          when: "event.after-my-hit",
          if: [
            { block: "move.damaging" },
            { block: "charge.compare", params: { who: "holder", cmp: "gte", compareTo: "max", n: 5, slot: "default" } },
          ],
          do: [
            { block: "effect.spend-charge", params: { target: "holder", amount: 5, all: true, slot: "default" } },
            { block: "effect.heal-percent", params: { target: "holder", percent: 35 } },
            { block: "effect.stat-stage", params: { target: "holder", stat: "SPD", stages: 2 } },
          ],
        },
      ],
      {
        iconTint: "#38D9A9",
        charges: {
          maxCharges: 5,
          startCharges: 0,
          rechargeWaves: 0,
          rechargeAmount: 0,
          drainOnSteal: false,
          resetScope: "battle",
        },
      },
    ),
    passiveItem(
      "aegis-ward-relic",
      "Aegis Ward Relic",
      "Permanent relic with 3 shared party charges (refills every 10 won waves) and +15% healing received. Spends 1 charge to block an incoming critical hit on any party Pokemon, and reduces party damage taken by 5% per remaining charge.",
      "shiny_charm",
      "MASTER",
      "Ward & Charges",
      ["passive relic", "charges", "party aura", "crit block", "damage reduction", "recharge"],
      [{ block: "passive.healing-multiplier", params: { percent: 15 } }],
      {
        maxStack: 1,
        iconTint: "#74C0FC",
        charges: {
          maxCharges: 3,
          startCharges: 3,
          rechargeWaves: 10,
          rechargeAmount: 0,
          drainOnSteal: false,
          resetScope: "never",
        },
        composition: [
          {
            key: "aegis-ward-crit-block",
            when: { block: "cancel.crit" },
            if: [],
            do: [{ block: "effect.block-crit-with-charge", params: { cost: 1, slot: "default" } }],
            chance: 100,
          },
          {
            key: "aegis-ward-shield",
            when: { block: "calc.damage-taken" },
            if: [
              {
                block: "charge.compare",
                params: { who: "holder", cmp: "gte", compareTo: "number", n: 1, slot: "default" },
              },
            ],
            do: [
              {
                block: "effect.multiply-damage-per-charge",
                params: { percentPerCharge: -5, maxShiftPercent: 15, slot: "default" },
              },
            ],
            chance: 100,
          },
        ],
      },
    ),
  ];
}
