/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { AbAttr } from "#abilities/ab-attrs";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { modifierTypes } from "#data/data-lists";
import { ModifierTier } from "#enums/modifier-tier";
import { Nature } from "#enums/nature";
import { PokeballType } from "#enums/pokeball";
import { PokemonType } from "#enums/pokemon-type";
import type { Pokemon } from "#field/pokemon";
import {
  ConsumableModifier,
  ConsumablePokemonModifier,
  type Modifier,
  PokemonHeldItemModifier,
} from "#modifiers/modifier";
import { modifierPool } from "#modifiers/modifier-pools";
import {
  ModifierType,
  PokemonHeldItemModifierType,
  PokemonModifierType,
  WeightedModifierType,
} from "#modifiers/modifier-type";
import type { AbAttrMap, AbAttrParamMap, AbAttrString } from "#types/ability-types";
import type { CompositionRuleV2 } from "../ability-studio/vocabulary/composition-types";
import { compileComposition } from "../ability-studio/vocabulary/evaluate/compile-composition";
import customItemsJson from "../er-custom-items.json";
import { registerCustomHeldItemDispatcher } from "./custom-item-hook";
import type { CustomItemBlueprint, CustomItemCatalog, CustomItemInstantEffect, CustomItemTier } from "./item-blueprint";

const TIER_MAP: Record<CustomItemTier, ModifierTier> = {
  COMMON: ModifierTier.COMMON,
  GREAT: ModifierTier.GREAT,
  ULTRA: ModifierTier.ULTRA,
  ROGUE: ModifierTier.ROGUE,
  MASTER: ModifierTier.MASTER,
};

interface CompiledHeldItemEntry {
  blueprint: CustomItemBlueprint;
  attrs: AbAttr[];
}

const CUSTOM_HELD_ITEMS = new Map<string, CompiledHeldItemEntry>();
const CUSTOM_CONSUMABLE_ITEMS = new Map<string, CustomItemBlueprint>();

function parseTint(hex: string | undefined): number | null {
  if (!hex) {
    return null;
  }
  const cleaned = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return null;
  }
  return Number.parseInt(cleaned, 16);
}

function matchesSpeciesFilter(pokemon: Pokemon, bp: CustomItemBlueprint): boolean {
  const f = bp.speciesFilter;
  if (!f) {
    return true;
  }
  if (f.notFullyEvolved && pokemon.species.speciesId !== undefined) {
    // Check if the pokemon can still evolve
    const canEvo =
      typeof pokemon.isAllowedInBattle === "function"
      && (pokemon.species as unknown as { evolutions?: unknown[] }).evolutions?.length > 0;
    if (!canEvo) {
      return false;
    }
  }
  if (Array.isArray(f.types) && f.types.length > 0) {
    const monTypes = pokemon.getTypes(true).map(t => PokemonType[t]);
    if (!f.types.some(t => monTypes.includes(t.toUpperCase()))) {
      return false;
    }
  }
  return true;
}

/**
 * Staff-authored Held Battle Item running V2 Ability Studio composition rules.
 */
export class CustomHeldItemModifier extends PokemonHeldItemModifier {
  public readonly itemKey: string;

  constructor(type: ModifierType, pokemonId: number, itemKey: string, stackCount?: number) {
    super(type, pokemonId, stackCount);
    this.itemKey = itemKey;
  }

  override getArgs(): unknown[] {
    return [...super.getArgs(), this.itemKey];
  }

  override matchType(modifier: Modifier): boolean {
    return modifier instanceof CustomHeldItemModifier && modifier.itemKey === this.itemKey;
  }

  override clone(): CustomHeldItemModifier {
    return new CustomHeldItemModifier(this.type, this.pokemonId, this.itemKey, this.stackCount);
  }

  override apply(): boolean {
    return true;
  }

  override getMaxHeldItemCount(): number {
    return CUSTOM_HELD_ITEMS.get(this.itemKey)?.blueprint.maxStack ?? 1;
  }

  override isTransferable(): boolean {
    return CUSTOM_HELD_ITEMS.get(this.itemKey)?.blueprint.transferable !== false;
  }
}

/**
 * Execute compiled V2 composition rules for every CustomHeldItemModifier held by `params.pokemon`.
 * Called from `applyAbAttrsInternal` — O(1) no-op when no custom held items are registered.
 */
export function applyCustomHeldItemAttrs<T extends AbAttrString>(
  attrType: T,
  params: AbAttrParamMap[T],
  attrFilter?: (attr: AbAttrMap[T]) => boolean,
  messages?: string[],
): void {
  if (CUSTOM_HELD_ITEMS.size === 0 || !params.pokemon || !globalScene?.modifiers) {
    return;
  }
  const pokemon = params.pokemon;
  const held = globalScene.modifiers.filter(
    (m): m is CustomHeldItemModifier => m instanceof CustomHeldItemModifier && m.pokemonId === pokemon.id,
  );
  if (held.length === 0) {
    return;
  }
  const simulated = params.simulated === true;

  for (const mod of held) {
    const entry = CUSTOM_HELD_ITEMS.get(mod.itemKey);
    if (!entry || !matchesSpeciesFilter(pokemon, entry.blueprint)) {
      continue;
    }
    let fired = false;
    for (const attr of entry.attrs) {
      if (!attr.is(attrType)) {
        continue;
      }
      if (attrFilter && !attrFilter(attr as unknown as AbAttrMap[T])) {
        continue;
      }
      const cond = attr.getCondition();
      if ((cond && !cond(pokemon)) || !attr.canApply(params as any)) {
        continue;
      }
      const msg = attr.getTriggerMessage(params as any, entry.blueprint.name);
      if (msg) {
        if (!simulated) {
          globalScene.phaseManager.queueMessage(msg);
        }
        messages?.push(msg);
      }
      attr.apply(params as any);
      fired = true;
    }
    if (fired && entry.blueprint.consumable && !simulated) {
      if (mod.stackCount > 1) {
        mod.stackCount -= 1;
      } else {
        globalScene.removeModifier(mod);
      }
      globalScene.queueMessage(`${getPokemonNameWithAffix(pokemon)}'s ${entry.blueprint.name} was consumed!`);
    }
  }
}

function applyInstantEffect(pokemon: Pokemon | null, effect: CustomItemInstantEffect | undefined): boolean {
  if (!effect) {
    return false;
  }
  switch (effect.kind) {
    case "heal-hp-percent": {
      if (!pokemon || pokemon.isFainted()) {
        return false;
      }
      const pct = Math.max(1, Math.min(100, Number(effect.percent ?? 50)));
      const amount = Math.max(1, Math.floor((pokemon.getMaxHp() * pct) / 100));
      pokemon.heal(amount);
      return true;
    }
    case "revive-percent": {
      if (!pokemon || !pokemon.isFainted()) {
        return false;
      }
      const pct = Math.max(1, Math.min(100, Number(effect.percent ?? 50)));
      pokemon.hp = Math.max(1, Math.floor((pokemon.getMaxHp() * pct) / 100));
      pokemon.resetStatus(true, false, true);
      return true;
    }
    case "cure-status": {
      if (!pokemon || !pokemon.status) {
        return false;
      }
      pokemon.resetStatus(true, false, true);
      return true;
    }
    case "level-up": {
      if (!pokemon) {
        return false;
      }
      const levels = Math.max(1, Math.min(20, Number(effect.levels ?? 1)));
      pokemon.level += levels;
      pokemon.calculateStats();
      return true;
    }
    case "set-nature": {
      if (!pokemon) {
        return false;
      }
      const allNatures = Object.values(Nature).filter(v => typeof v === "number") as Nature[];
      pokemon.nature = allNatures[Math.floor(Math.random() * allNatures.length)] ?? Nature.HARDY;
      pokemon.calculateStats();
      return true;
    }
    case "pp-restore": {
      if (!pokemon) {
        return false;
      }
      const amt = Math.max(1, Number(effect.amount ?? 10));
      for (const m of pokemon.moveset) {
        m.ppUsed = Math.max(0, m.ppUsed - amt);
      }
      return true;
    }
    case "pp-up": {
      if (!pokemon || pokemon.moveset.length === 0) {
        return false;
      }
      const amt = Math.max(1, Math.min(3, Number(effect.amount ?? 1)));
      pokemon.moveset[0].ppUp = Math.min(3, pokemon.moveset[0].ppUp + amt);
      return true;
    }
    case "boost-iv": {
      if (!pokemon) {
        return false;
      }
      const amt = Math.max(1, Math.min(31, Number(effect.amount ?? 5)));
      pokemon.ivs = pokemon.ivs.map(iv => Math.min(31, iv + amt));
      pokemon.calculateStats();
      return true;
    }
    case "boost-base-stat": {
      if (!pokemon) {
        return false;
      }
      const amt = Math.max(1, Math.min(50, Number(effect.amount ?? 5)));
      pokemon.species.baseStats = pokemon.species.baseStats.map(s => Math.min(255, s + amt));
      pokemon.calculateStats();
      return true;
    }
    case "add-money": {
      const amt = Math.max(1, Number(effect.amount ?? 2500));
      globalScene.addMoney(amt);
      return true;
    }
    case "add-pokeballs": {
      const amt = Math.max(1, Number(effect.amount ?? 5));
      globalScene.pokeballCounts[PokeballType.POKEBALL] =
        (globalScene.pokeballCounts[PokeballType.POKEBALL] || 0) + amt;
      return true;
    }
    default:
      return true;
  }
}

export class CustomConsumableItemModifier extends ConsumablePokemonModifier {
  public readonly itemKey: string;
  public readonly choiceIndex: number;

  constructor(type: ModifierType, pokemonId: number, itemKey: string, choiceIndex = 0) {
    super(type, pokemonId);
    this.itemKey = itemKey;
    this.choiceIndex = choiceIndex;
  }

  override apply(args: unknown[]): boolean {
    const pokemon = args[0] as Pokemon | undefined;
    const bp = CUSTOM_CONSUMABLE_ITEMS.get(this.itemKey);
    if (!bp) {
      return false;
    }
    const effect =
      bp.ui?.listPicker === "custom-list" && bp.ui.customOptions?.[this.choiceIndex]
        ? bp.ui.customOptions[this.choiceIndex].effect
        : bp.effect;
    const ok = applyInstantEffect(pokemon ?? null, effect);
    for (const extra of bp.chainedEffects || []) {
      applyInstantEffect(pokemon ?? null, extra);
    }
    return ok;
  }
}

export class CustomInstantItemModifier extends ConsumableModifier {
  public readonly itemKey: string;

  constructor(type: ModifierType, itemKey: string) {
    super(type);
    this.itemKey = itemKey;
  }

  override apply(): boolean {
    const bp = CUSTOM_CONSUMABLE_ITEMS.get(this.itemKey);
    return bp ? applyInstantEffect(null, bp.effect) : false;
  }
}

function makeModifierTypeForBlueprint(key: string, bp: CustomItemBlueprint): ModifierType {
  const tint = parseTint(bp.iconTint);
  const iconKey = bp.icon || "leftovers";
  let mt: ModifierType;
  if (bp.kind === "held") {
    mt = new PokemonHeldItemModifierType(
      () => bp.name,
      iconKey,
      (type, args) => new CustomHeldItemModifier(type, (args[0] as { id: number }).id, key),
    );
  } else if (bp.ui?.partyPicker === false) {
    mt = new ModifierType(
      () => bp.name,
      iconKey,
      type => new CustomInstantItemModifier(type, key),
    );
  } else {
    const filter = bp.ui?.partyFilter || "any";
    mt = new PokemonModifierType(
      () => bp.name,
      iconKey,
      (type, args) => new CustomConsumableItemModifier(type, (args[0] as { id: number }).id, key),
      pokemon => {
        if (filter === "fainted") {
          return pokemon.isFainted() ? null : "Must be fainted";
        }
        if (filter === "injured") {
          return !pokemon.isFainted() && pokemon.hp < pokemon.getMaxHp() ? null : "Full HP";
        }
        if (filter === "statused") {
          return pokemon.status ? null : "No status condition";
        }
        if (filter === "has-moves") {
          return pokemon.moveset.length > 0 ? null : "No moves";
        }
        return null;
      },
    );
  }
  mt.id = `ER_CUSTOM_${key.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;
  mt.getDescription = () => bp.description;
  if (tint !== null) {
    (mt as unknown as { iconTint?: number }).iconTint = tint;
  }
  return mt;
}

export interface InitCustomItemsResult {
  registered: number;
  heldRegistered: number;
  consumableRegistered: number;
  skippedInvalid: number;
}

/**
 * Register all staff-authored custom items from `er-custom-items.json` into
 * `modifierTypes` and the player reward `modifierPool`.
 */
export function initCustomItems(
  catalog: CustomItemCatalog = customItemsJson as CustomItemCatalog,
): InitCustomItemsResult {
  const result: InitCustomItemsResult = {
    registered: 0,
    heldRegistered: 0,
    consumableRegistered: 0,
    skippedInvalid: 0,
  };
  registerCustomHeldItemDispatcher(applyCustomHeldItemAttrs);
  if (!catalog || typeof catalog !== "object") {
    return result;
  }

  const registry = modifierTypes as unknown as Record<string, () => ModifierType>;

  for (const [key, bp] of Object.entries(catalog)) {
    if (!bp || typeof bp !== "object" || !bp.name || !TIER_MAP[bp.tier]) {
      result.skippedInvalid++;
      continue;
    }
    const modKey = `ER_CUSTOM_${key.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;
    if (bp.kind === "held") {
      const attrs = compileComposition((bp.composition || []) as CompositionRuleV2[]);
      CUSTOM_HELD_ITEMS.set(key, { blueprint: bp, attrs });
      result.heldRegistered++;
    } else {
      CUSTOM_CONSUMABLE_ITEMS.set(key, bp);
      result.consumableRegistered++;
    }

    registry[modKey] = () => makeModifierTypeForBlueprint(key, bp);
    const tier = TIER_MAP[bp.tier];
    if (!modifierPool[tier]) {
      modifierPool[tier] = [];
    }
    const weight = Math.max(0, Math.min(1000, Number(bp.weight ?? 8)));
    if (weight > 0) {
      modifierPool[tier].push(new WeightedModifierType(registry[modKey], weight));
    }
    result.registered++;
  }

  return result;
}
