/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { AbAttr } from "#abilities/ab-attrs";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { pokemonEvolutions } from "#balance/pokemon-evolutions";
import { erIsHeldItemDisabled } from "#data/battler-tags";
import { allAbilities, modifierTypes } from "#data/data-lists";
import { registerCustomItemIconDataUrl } from "#data/elite-redux/er-item-icon";
import { ModifierTier } from "#enums/modifier-tier";
import type { MoveId } from "#enums/move-id";
import { Nature } from "#enums/nature";
import { PokeballType } from "#enums/pokeball";
import { PokemonType } from "#enums/pokemon-type";
import { type PermanentStat, Stat, type TempBattleStat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import type { Pokemon } from "#field/pokemon";
import {
  AddVoucherModifier,
  BaseStatModifier,
  ConsumableModifier,
  ConsumablePokemonModifier,
  CriticalCatchChanceBoosterModifier,
  DoubleBattleChanceBoosterModifier,
  ExpBalanceModifier,
  ExpBoosterModifier,
  ExpShareModifier,
  ExtraModifierModifier,
  GigantamaxAccessModifier,
  HealingBoosterModifier,
  HealShopCostModifier,
  IvScannerModifier,
  LockModifierTiersModifier,
  MapModifier,
  MegaEvolutionAccessModifier,
  type Modifier,
  MoneyInterestModifier,
  MoneyMultiplierModifier,
  PersistentModifier,
  PokemonBaseStatFlatModifier,
  PokemonHeldItemModifier,
  PreserveBerryModifier,
  ShinyRateBoosterModifier,
  TempCritBoosterModifier,
  TempStatStageBoosterModifier,
  TerastallizeAccessModifier,
} from "#modifiers/modifier";
import { modifierPool } from "#modifiers/modifier-pools";
import {
  ModifierType,
  PokemonHeldItemModifierType,
  PokemonModifierType,
  WeightedModifierType,
} from "#modifiers/modifier-type";
import { PokemonMove } from "#moves/pokemon-move";
import { VoucherType } from "#system/voucher";
import type { AbAttrMap, AbAttrParamMap, AbAttrString } from "#types/ability-types";
import { compileAbilityStudioBlueprint } from "../ability-studio/compile-ability-blueprint";
import type { CompositionRuleV2 } from "../ability-studio/vocabulary/composition-types";
import { compileComposition } from "../ability-studio/vocabulary/evaluate/compile-composition";
import { abilityIdOf, moveIdOf, speciesIdOf } from "../ability-studio/vocabulary/evaluate/conditions";
import customItemsJson from "../er-custom-items.json";
import { clearErAilments } from "../er-status-cure";
import {
  type ActiveChargeOwner,
  registerCustomHeldItemAttrProvider,
  registerCustomHeldItemDispatcher,
  registerCustomItemSwitchResetHook,
  registerCustomItemWaveAdvanceHook,
  runWithActiveChargeOwner,
  runWithActiveHeldItemConsumer,
} from "./custom-item-hook";
import type {
  CustomItemBlueprint,
  CustomItemCatalog,
  CustomItemStackMode,
  CustomItemTier,
  ItemEffectRef,
} from "./item-blueprint";
import { normalizeLegacyInstantEffect } from "./item-effects";

const TIER_MAP: Record<CustomItemTier, ModifierTier> = {
  COMMON: ModifierTier.COMMON,
  GREAT: ModifierTier.GREAT,
  ULTRA: ModifierTier.ULTRA,
  ROGUE: ModifierTier.ROGUE,
  MASTER: ModifierTier.MASTER,
};

interface CompiledBattleItemEntry {
  blueprint: CustomItemBlueprint;
  attrs: AbAttr[];
}

const CUSTOM_HELD_ITEMS = new Map<string, CompiledBattleItemEntry>();
const CUSTOM_CONSUMABLE_ITEMS = new Map<string, CustomItemBlueprint>();
const CUSTOM_PASSIVE_ITEMS = new Map<string, CompiledBattleItemEntry>();
const EMPTY_ATTRS: readonly AbAttr[] = Object.freeze([]);
const ITEM_ATTR_LOOKUP_LATCH = new WeakSet<Pokemon>();

const NUMERIC_HOLDER_KEYS = [
  "power",
  "damage",
  "statVal",
  "accuracy",
  "chance",
  "critStage",
  "critMult",
  "priority",
  "weight",
  "multiplier",
  "numStages",
  "effectValue",
  "burnDamage",
  "duration",
  "hitCount",
] as const;

const INTEGER_HOLDER_KEYS = new Set<string>([
  "damage",
  "statVal",
  "critStage",
  "priority",
  "numStages",
  "hitCount",
  "duration",
]);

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

function compileItemBattleAttrs(bp: CustomItemBlueprint): AbAttr[] {
  if (bp.studioBlueprint) {
    const sb = bp.studioBlueprint;
    const hasAny =
      (sb.composition?.length ?? 0) > 0
      || (sb.rules?.length ?? 0) > 0
      || (sb.componentRules?.length ?? 0) > 0
      || (sb.modifiers?.length ?? 0) > 0
      || (sb.includes?.length ?? 0) > 0;
    if (hasAny) {
      return compileAbilityStudioBlueprint(sb, id => allAbilities[id]);
    }
  }
  if (Array.isArray(bp.composition) && bp.composition.length > 0) {
    return compileComposition(bp.composition as CompositionRuleV2[]);
  }
  return [];
}

function matchesSpeciesFilter(pokemon: Pokemon, bp: CustomItemBlueprint): boolean {
  const f = bp.speciesFilter;
  if (!f) {
    return true;
  }
  if (f.notFullyEvolved) {
    const speciesId = pokemon.getSpeciesForm?.(true)?.speciesId ?? pokemon.species.speciesId;
    if (pokemonEvolutions[speciesId]?.length === 0) {
      return false;
    }
  }
  if (Array.isArray(f.species) && f.species.length > 0) {
    const monId = pokemon.getSpeciesForm?.(true)?.speciesId ?? pokemon.species.speciesId;
    const monName = (pokemon.species?.name || "").toLowerCase();
    const matched = f.species.some(raw => {
      const cleaned = String(raw || "")
        .trim()
        .replace(/^SPECIES_/i, "");
      if (!cleaned) {
        return false;
      }
      if (monName && cleaned.toLowerCase() === monName) {
        return true;
      }
      try {
        return speciesIdOf(cleaned) === monId;
      } catch {
        return false;
      }
    });
    if (!matched) {
      return false;
    }
  }
  if (Array.isArray(f.types) && f.types.length > 0) {
    const monTypes = pokemon.getTypes(true).map(t => PokemonType[t]);
    if (!f.types.some(t => monTypes.includes(String(t).toUpperCase()))) {
      return false;
    }
  }
  return true;
}

function applyAttrWithStackMode(
  attr: AbAttr,
  params: Record<string, unknown>,
  stackCount: number,
  stackMode: CustomItemStackMode,
): void {
  const stacks = Math.max(1, Math.floor(stackCount || 1));
  if (stacks <= 1 || stackMode === "none") {
    attr.apply(params as any);
    return;
  }
  if (stackMode === "multiplicative") {
    for (let i = 0; i < stacks; i++) {
      attr.apply(params as any);
    }
    return;
  }
  // Additive scaling: snapshot numeric holders, run once, and scale every numeric delta by stackCount.
  const snapshots: Array<{ key: string; holder: { value: number }; before: number }> = [];
  for (const key of NUMERIC_HOLDER_KEYS) {
    const raw = params[key];
    if (raw && typeof raw === "object" && "value" in raw && typeof (raw as { value: unknown }).value === "number") {
      snapshots.push({ key, holder: raw as { value: number }, before: (raw as { value: number }).value });
    }
  }
  attr.apply(params as any);
  for (const snap of snapshots) {
    const delta = snap.holder.value - snap.before;
    if (delta !== 0) {
      const scaled = snap.before + delta * stacks;
      snap.holder.value = INTEGER_HOLDER_KEYS.has(snap.key) ? Math.round(scaled) : scaled;
    }
  }
}

/**
 * Staff-authored Held Battle Item running V2 Ability Studio composition / blueprint rules.
 */
function defaultStartCharges(bp?: CustomItemBlueprint): number {
  const ch = bp?.charges;
  if (!ch || !Number.isFinite(ch.maxCharges) || ch.maxCharges <= 0) {
    return 0;
  }
  const max = Math.max(1, Math.min(99, Math.round(ch.maxCharges)));
  const start = ch.startCharges === undefined ? max : Math.round(ch.startCharges);
  return Math.max(0, Math.min(max, start));
}

function advanceModifierWaveCharges(
  mod: { charges: number; waveProgress: number; readonly itemKey: string },
  bp: CustomItemBlueprint | undefined,
  isPlayer: boolean,
): boolean {
  const ch = bp?.charges;
  if (!ch || ch.maxCharges <= 0) {
    return false;
  }
  const max = Math.max(1, Math.min(99, Math.round(ch.maxCharges)));
  const scope = ch.resetScope ?? "never";
  if (scope === "battle" || scope === "wave") {
    const target = defaultStartCharges(bp);
    const changed = mod.charges !== target || mod.waveProgress !== 0;
    mod.charges = target;
    mod.waveProgress = 0;
    return changed;
  }
  const interval = Math.max(0, Math.round(ch.rechargeWaves ?? 0));
  if (interval <= 0 || !isPlayer || mod.charges >= max) {
    return false;
  }
  mod.waveProgress += 1;
  if (mod.waveProgress >= interval) {
    mod.waveProgress = 0;
    const amt = Math.round(ch.rechargeAmount ?? 0);
    mod.charges = amt > 0 ? Math.min(max, mod.charges + amt) : max;
    return true;
  }
  return false;
}

export class CustomHeldItemModifier extends PokemonHeldItemModifier {
  public readonly itemKey: string;
  public charges: number;
  public waveProgress: number;

  constructor(
    type: ModifierType,
    pokemonId: number,
    itemKey: string,
    stackCount?: number,
    charges?: number,
    waveProgress?: number,
  ) {
    super(type, pokemonId, stackCount);
    this.itemKey = itemKey;
    const bp = CUSTOM_HELD_ITEMS.get(itemKey)?.blueprint;
    this.charges =
      typeof charges === "number" && Number.isFinite(charges)
        ? Math.max(0, Math.round(charges))
        : defaultStartCharges(bp);
    this.waveProgress =
      typeof waveProgress === "number" && Number.isFinite(waveProgress) ? Math.max(0, Math.round(waveProgress)) : 0;
  }

  override getArgs(): unknown[] {
    const bp = CUSTOM_HELD_ITEMS.get(this.itemKey)?.blueprint;
    if (bp?.charges) {
      return [...super.getArgs(), this.itemKey, this.charges, this.waveProgress];
    }
    return [...super.getArgs(), this.itemKey];
  }

  override matchType(modifier: Modifier): boolean {
    return modifier instanceof CustomHeldItemModifier && modifier.itemKey === this.itemKey;
  }

  override clone(): CustomHeldItemModifier {
    return new CustomHeldItemModifier(
      this.type,
      this.pokemonId,
      this.itemKey,
      this.stackCount,
      this.charges,
      this.waveProgress,
    );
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

  public shouldDrainOnSteal(): boolean {
    return CUSTOM_HELD_ITEMS.get(this.itemKey)?.blueprint.charges?.drainOnSteal === true;
  }

  public drainCharges(): void {
    this.charges = 0;
    this.waveProgress = 0;
  }

  public resetCharges(): void {
    const bp = CUSTOM_HELD_ITEMS.get(this.itemKey)?.blueprint;
    this.charges = defaultStartCharges(bp);
    this.waveProgress = 0;
  }

  public asChargeOwner(bp: CustomItemBlueprint, isPlayer: boolean): ActiveChargeOwner | undefined {
    const ch = bp.charges;
    if (!ch || ch.maxCharges <= 0) {
      return;
    }
    const max = Math.max(1, Math.min(99, Math.round(ch.maxCharges)));
    return {
      label: bp.name,
      getCharges: () => this.charges,
      getMaxCharges: () => max,
      setCharges: next => {
        const clamped = Math.max(0, Math.min(max, Math.round(next)));
        if (clamped !== this.charges) {
          this.charges = clamped;
          if (clamped >= max) {
            this.waveProgress = 0;
          }
          try {
            globalScene.updateModifiers?.(isPlayer);
          } catch {
            // UI refresh must never disrupt battle resolution.
          }
        }
      },
    };
  }

  override getIcon(forSummary?: boolean): Phaser.GameObjects.Container {
    const container = super.getIcon(forSummary);
    const bp = CUSTOM_HELD_ITEMS.get(this.itemKey)?.blueprint;
    if (bp?.charges && !forSummary && globalScene?.add?.bitmapText) {
      const chargeText = globalScene.add.bitmapText(10, 15, "item-count", `${this.charges}`, 11);
      chargeText.letterSpacing = -0.5;
      chargeText.setOrigin(0, 0);
      chargeText.setTint(this.charges > 0 ? 0x90f8a0 : 0xf89890);
      container.add(chargeText);
    }
    return container;
  }
}

/**
 * Staff-authored Run-Wide / Party Passive Relic.
 * On acquisition (`apply`), installs its run-wide `passiveEffects` onto the run using real
 * PokÃ©Rogue persistent modifiers; while active in `globalScene.modifiers`, its `composition`
 * rules also fire as a Party-Wide Battle Aura for every player PokÃ©mon in battle!
 */
export class CustomPassiveItemModifier extends PersistentModifier {
  public readonly itemKey: string;
  public charges: number;
  public waveProgress: number;

  constructor(type: ModifierType, itemKey: string, stackCount?: number, charges?: number, waveProgress?: number) {
    super(type, stackCount);
    this.itemKey = itemKey;
    const bp = CUSTOM_PASSIVE_ITEMS.get(itemKey)?.blueprint;
    this.charges =
      typeof charges === "number" && Number.isFinite(charges)
        ? Math.max(0, Math.round(charges))
        : defaultStartCharges(bp);
    this.waveProgress =
      typeof waveProgress === "number" && Number.isFinite(waveProgress) ? Math.max(0, Math.round(waveProgress)) : 0;
  }

  override getArgs(): unknown[] {
    const bp = CUSTOM_PASSIVE_ITEMS.get(this.itemKey)?.blueprint;
    if (bp?.charges) {
      return [...super.getArgs(), this.itemKey, this.charges, this.waveProgress];
    }
    return [...super.getArgs(), this.itemKey];
  }

  override match(modifier: Modifier): boolean {
    return modifier instanceof CustomPassiveItemModifier && modifier.itemKey === this.itemKey;
  }

  override clone(): CustomPassiveItemModifier {
    return new CustomPassiveItemModifier(this.type, this.itemKey, this.stackCount, this.charges, this.waveProgress);
  }

  override getMaxStackCount(): number {
    return CUSTOM_PASSIVE_ITEMS.get(this.itemKey)?.blueprint.maxStack ?? 1;
  }

  public asChargeOwner(bp: CustomItemBlueprint): ActiveChargeOwner | undefined {
    const ch = bp.charges;
    if (!ch || ch.maxCharges <= 0) {
      return;
    }
    const max = Math.max(1, Math.min(99, Math.round(ch.maxCharges)));
    return {
      label: bp.name,
      getCharges: () => this.charges,
      getMaxCharges: () => max,
      setCharges: next => {
        const clamped = Math.max(0, Math.min(max, Math.round(next)));
        if (clamped !== this.charges) {
          this.charges = clamped;
          if (clamped >= max) {
            this.waveProgress = 0;
          }
          try {
            globalScene.updateModifiers?.(true);
          } catch {
            // UI refresh must never disrupt battle resolution.
          }
        }
      },
    };
  }

  override apply(): boolean {
    const entry = CUSTOM_PASSIVE_ITEMS.get(this.itemKey);
    if (!entry) {
      return false;
    }
    for (const ref of entry.blueprint.passiveEffects ?? []) {
      applyPassiveEffectRef(ref, this.type);
    }
    return true;
  }
}

/** Advance wave-based charge recharge & battle/wave charge resets for all active custom items. */
export function advanceAllCustomItemCharges(): void {
  if (!globalScene) {
    return;
  }
  let playerChanged = false;
  for (const mod of globalScene.modifiers ?? []) {
    if (mod instanceof CustomHeldItemModifier) {
      const bp = CUSTOM_HELD_ITEMS.get(mod.itemKey)?.blueprint;
      if (advanceModifierWaveCharges(mod, bp, true)) {
        playerChanged = true;
      }
    } else if (mod instanceof CustomPassiveItemModifier) {
      const bp = CUSTOM_PASSIVE_ITEMS.get(mod.itemKey)?.blueprint;
      if (advanceModifierWaveCharges(mod, bp, true)) {
        playerChanged = true;
      }
    }
  }
  if (playerChanged) {
    try {
      globalScene.updateModifiers?.(true);
    } catch {
      // ignore UI errors in headless test environments
    }
  }
}

/** Reset custom held items whose charge `resetScope === "switch"` when `pokemon` leaves the field. */
export function handleCustomItemPokemonSwitchOut(pokemon: Pokemon): void {
  if (!globalScene?.modifiers || !pokemon) {
    return;
  }
  let changed = false;
  for (const mod of globalScene.modifiers) {
    if (mod instanceof CustomHeldItemModifier && mod.pokemonId === pokemon.id) {
      const bp = CUSTOM_HELD_ITEMS.get(mod.itemKey)?.blueprint;
      if (bp?.charges?.resetScope === "switch") {
        mod.resetCharges();
        changed = true;
      }
    }
  }
  if (changed) {
    try {
      globalScene.updateModifiers?.(pokemon.isPlayer());
    } catch {
      // ignore
    }
  }
}
function addCompanionModifier(mod: PersistentModifier): void {
  if (globalScene && typeof globalScene.addModifier === "function") {
    globalScene.addModifier(mod, true, false, false, true);
  }
}

function applyPassiveEffectRef(ref: ItemEffectRef, sourceType: ModifierType): boolean {
  const p = ref.params ?? {};
  switch (ref.block) {
    case "passive.exp-multiplier": {
      const pct = Math.max(5, Math.min(200, Number(p.percent ?? 25)));
      addCompanionModifier(new ExpBoosterModifier(sourceType, pct, 1));
      return true;
    }
    case "passive.money-multiplier": {
      const pct = Math.max(5, Math.min(200, Number(p.percent ?? 20)));
      const stacks = Math.max(1, Math.round(pct / 20));
      addCompanionModifier(new MoneyMultiplierModifier(sourceType, stacks));
      return true;
    }
    case "passive.healing-multiplier": {
      const pct = Math.max(5, Math.min(100, Number(p.percent ?? 10)));
      addCompanionModifier(new HealingBoosterModifier(sourceType, 1 + pct / 100, 1));
      return true;
    }
    case "passive.shiny-rate": {
      const rolls = Math.max(1, Math.min(4, Number(p.bonusRolls ?? 1)));
      addCompanionModifier(new ShinyRateBoosterModifier(sourceType, rolls));
      return true;
    }
    case "passive.critical-catch": {
      const stages = Math.max(1, Math.min(4, Number(p.bonusStages ?? 1)));
      addCompanionModifier(new CriticalCatchChanceBoosterModifier(sourceType, stages));
      return true;
    }
    case "passive.preserve-berry": {
      const stacks = Math.max(1, Math.min(3, Number(p.stacks ?? 1)));
      addCompanionModifier(new PreserveBerryModifier(sourceType, stacks));
      return true;
    }
    case "passive.extra-shop-slot": {
      const slots = Math.max(1, Math.min(3, Number(p.slots ?? 1)));
      addCompanionModifier(new ExtraModifierModifier(sourceType, slots));
      return true;
    }
    case "passive.shop-discount": {
      const pct = Math.max(5, Math.min(75, Number(p.percent ?? 20)));
      const mult = Math.max(0.25, 1 - pct / 100);
      addCompanionModifier(new HealShopCostModifier(sourceType, mult, 1));
      return true;
    }
    case "passive.interest-rate": {
      const stacks = Math.max(1, Math.min(5, Number(p.stacks ?? 1)));
      addCompanionModifier(new MoneyInterestModifier(sourceType, stacks));
      return true;
    }
    case "passive.unlock-mechanic": {
      const mech = String(p.mechanic ?? "mega");
      switch (mech) {
        case "mega":
          addCompanionModifier(new MegaEvolutionAccessModifier(sourceType));
          return true;
        case "tera":
          addCompanionModifier(new TerastallizeAccessModifier(sourceType, 1));
          return true;
        case "dynamax":
          addCompanionModifier(new GigantamaxAccessModifier(sourceType));
          return true;
        case "map":
          addCompanionModifier(new MapModifier(sourceType));
          return true;
        case "iv-scanner":
          addCompanionModifier(new IvScannerModifier(sourceType, 1));
          return true;
        case "lock-capsule":
          addCompanionModifier(new LockModifierTiersModifier(sourceType));
          return true;
        case "exp-share":
          addCompanionModifier(new ExpShareModifier(sourceType, 1));
          return true;
        case "exp-balance":
          addCompanionModifier(new ExpBalanceModifier(sourceType));
          return true;
        default:
          return false;
      }
    }
    default:
      return false;
  }
}

/**
 * Returns all active AbAttrs from custom held items on `pokemon` (and party-wide custom passive
 * items when `pokemon.isPlayer()`). O(1) empty array when no custom items are registered.
 */
export function getCustomHeldItemAttrsForPokemon(pokemon: Pokemon): readonly AbAttr[] {
  if (
    (CUSTOM_HELD_ITEMS.size === 0 && CUSTOM_PASSIVE_ITEMS.size === 0)
    || !pokemon
    || !globalScene?.modifiers
    || ITEM_ATTR_LOOKUP_LATCH.has(pokemon)
  ) {
    return EMPTY_ATTRS;
  }
  ITEM_ATTR_LOOKUP_LATCH.add(pokemon);
  try {
    const collected: AbAttr[] = [];
    for (const mod of globalScene.modifiers) {
      if (mod instanceof CustomHeldItemModifier && mod.pokemonId === pokemon.id) {
        if (erIsHeldItemDisabled(pokemon, mod.type?.id)) {
          continue;
        }
        const entry = CUSTOM_HELD_ITEMS.get(mod.itemKey);
        if (entry && entry.attrs.length > 0 && matchesSpeciesFilter(pokemon, entry.blueprint)) {
          collected.push(...entry.attrs);
        }
      } else if (mod instanceof CustomPassiveItemModifier && pokemon.isPlayer()) {
        const entry = CUSTOM_PASSIVE_ITEMS.get(mod.itemKey);
        if (entry && entry.attrs.length > 0 && matchesSpeciesFilter(pokemon, entry.blueprint)) {
          collected.push(...entry.attrs);
        }
      }
    }
    return collected.length > 0 ? collected : EMPTY_ATTRS;
  } finally {
    ITEM_ATTR_LOOKUP_LATCH.delete(pokemon);
  }
}

function consumeHeldModifier(pokemon: Pokemon, mod: CustomHeldItemModifier, itemName: string): void {
  if (mod.stackCount > 1) {
    mod.stackCount -= 1;
  } else {
    globalScene.removeModifier(mod, !pokemon.isPlayer());
  }
  globalScene.queueMessage?.(`${getPokemonNameWithAffix(pokemon)}'s ${itemName} was consumed!`);
}

/**
 * Execute compiled V2 composition / blueprint rules for every CustomHeldItemModifier held by
 * `params.pokemon` AND every party-wide CustomPassiveItemModifier when `params.pokemon.isPlayer()`.
 * Called from `applyAbAttrsInternal` — O(1) no-op when no custom battle items are registered.
 */
export function applyCustomHeldItemAttrs<T extends AbAttrString>(
  attrType: T,
  params: AbAttrParamMap[T],
  attrFilter?: (attr: AbAttrMap[T]) => boolean,
  messages?: string[],
): void {
  if ((CUSTOM_HELD_ITEMS.size === 0 && CUSTOM_PASSIVE_ITEMS.size === 0) || !params.pokemon || !globalScene?.modifiers) {
    return;
  }
  const pokemon = params.pokemon;
  const simulated = params.simulated === true;
  const held = globalScene.modifiers.filter(
    (m): m is CustomHeldItemModifier => m instanceof CustomHeldItemModifier && m.pokemonId === pokemon.id,
  );
  const passives = pokemon.isPlayer()
    ? globalScene.modifiers.filter((m): m is CustomPassiveItemModifier => m instanceof CustomPassiveItemModifier)
    : [];

  if (held.length === 0 && passives.length === 0) {
    return;
  }

  let oppBlocksConsumable: boolean | null = null;
  const isConsumableBlocked = (): boolean => {
    if (oppBlocksConsumable === null) {
      oppBlocksConsumable =
        pokemon.getOpponents?.().some(opp => opp.hasAbilityWithAttr("PreventItemUseAbAttr")) ?? false;
    }
    return oppBlocksConsumable;
  };

  for (const mod of held) {
    if (erIsHeldItemDisabled(pokemon, mod.type?.id)) {
      continue;
    }
    const entry = CUSTOM_HELD_ITEMS.get(mod.itemKey);
    if (!entry || !matchesSpeciesFilter(pokemon, entry.blueprint)) {
      continue;
    }
    if (entry.blueprint.consumable && isConsumableBlocked()) {
      continue;
    }
    const stackMode: CustomItemStackMode = entry.blueprint.stackMode ?? "none";
    let fired = false;
    let consumeRequested = false;

    const chargeOwner = mod.asChargeOwner(entry.blueprint, pokemon.isPlayer());
    runWithActiveChargeOwner(chargeOwner, () =>
      runWithActiveHeldItemConsumer(
        () => {
          consumeRequested = true;
        },
        () => {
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
            applyAttrWithStackMode(attr, params as unknown as Record<string, unknown>, mod.stackCount, stackMode);
            fired = true;
          }
        },
      ),
    );

    if (!simulated && (consumeRequested || (fired && entry.blueprint.consumable)) && !isConsumableBlocked()) {
      consumeHeldModifier(pokemon, mod, entry.blueprint.name);
    }
  }

  // Party-wide battle aura from CustomPassiveItemModifier
  for (const mod of passives) {
    const entry = CUSTOM_PASSIVE_ITEMS.get(mod.itemKey);
    if (!entry || entry.attrs.length === 0 || !matchesSpeciesFilter(pokemon, entry.blueprint)) {
      continue;
    }
    const stackMode: CustomItemStackMode = entry.blueprint.stackMode ?? "none";
    const chargeOwner = mod.asChargeOwner(entry.blueprint);
    runWithActiveChargeOwner(chargeOwner, () => {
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
        applyAttrWithStackMode(attr, params as unknown as Record<string, unknown>, mod.stackCount, stackMode);
      }
    });
  }
}

export interface ConsumableSelectionContext {
  selectedMoveIndex?: number;
  selectedMoveName?: string;
  selectedStat?: string;
  selectedNature?: string;
  selectedAbility?: string;
  selectedType?: string;
  choiceIndex?: number;
}

const STAT_INDEX_MAP: Readonly<Record<string, PermanentStat>> = {
  HP: Stat.HP,
  ATK: Stat.ATK,
  DEF: Stat.DEF,
  SPATK: Stat.SPATK,
  SPDEF: Stat.SPDEF,
  SPD: Stat.SPD,
};

const TEMP_STAT_MAP: Readonly<Record<string, TempBattleStat>> = {
  ATK: Stat.ATK,
  DEF: Stat.DEF,
  SPATK: Stat.SPATK,
  SPDEF: Stat.SPDEF,
  SPD: Stat.SPD,
  ACC: Stat.ACC,
};

function resolveScopeTargets(pokemon: Pokemon | null, scope: string | undefined): Pokemon[] {
  if (scope === "party" && globalScene && typeof globalScene.getPlayerParty === "function") {
    return globalScene.getPlayerParty();
  }
  return pokemon ? [pokemon] : [];
}

function resolvePermanentStat(paramStat: string, ctx: ConsumableSelectionContext): PermanentStat | "ALL" {
  const raw = (paramStat === "chosen-stat" ? ctx.selectedStat || "ATK" : paramStat).toUpperCase();
  if (raw === "ALL") {
    return "ALL";
  }
  return STAT_INDEX_MAP[raw] ?? Stat.ATK;
}

function pinnedType(
  sourceType: ModifierType | undefined,
  fallbackId: string,
  label: string,
  icon: string,
): ModifierType {
  if (sourceType && typeof sourceType.id === "string" && sourceType.id.trim().length > 0) {
    return sourceType;
  }
  const mt = new ModifierType(
    () => label,
    icon,
    () => null,
  );
  mt.id = fallbackId;
  return mt;
}

/**
 * Executes a single V2 parameterized consumable effect block (`item.*`) cleanly.
 */
export function applyItemEffectRef(
  pokemon: Pokemon | null,
  ref: ItemEffectRef,
  ctx: ConsumableSelectionContext = {},
  sourceType?: ModifierType,
): boolean {
  const p = ref.params ?? {};
  const scope = String(p.scope ?? "target");
  const targets = resolveScopeTargets(pokemon, scope);
  let applied = false;

  switch (ref.block) {
    case "item.heal-hp-percent": {
      const pct = Math.max(1, Math.min(100, Number(p.percent ?? 50)));
      const flatBonus = Math.max(0, Number(p.flatBonus ?? 0));
      for (const mon of targets) {
        if (!mon || mon.isFainted() || mon.hp >= mon.getMaxHp()) {
          continue;
        }
        const amount = Math.max(1, Math.floor((mon.getMaxHp() * pct) / 100) + flatBonus);
        mon.heal(amount);
        applied = true;
      }
      return applied;
    }
    case "item.heal-hp-flat": {
      const amount = Math.max(1, Number(p.amount ?? 60));
      for (const mon of targets) {
        if (!mon || mon.isFainted() || mon.hp >= mon.getMaxHp()) {
          continue;
        }
        mon.heal(amount);
        applied = true;
      }
      return applied;
    }
    case "item.revive-percent": {
      const pct = Math.max(1, Math.min(100, Number(p.percent ?? 50)));
      const cureStatus = p.cureStatus !== false;
      for (const mon of targets) {
        if (!mon || !mon.isFainted()) {
          continue;
        }
        mon.hp = Math.max(1, Math.floor((mon.getMaxHp() * pct) / 100));
        if (cureStatus) {
          mon.resetStatus(true, false, true);
        }
        applied = true;
      }
      return applied;
    }
    case "item.cure-status": {
      const wanted = String(p.status ?? "ANY").toUpperCase();
      const wantedEffect = wanted === "ANY" ? null : StatusEffect[wanted as keyof typeof StatusEffect];
      const alsoEr = p.alsoErAilments !== false;
      for (const mon of targets) {
        if (!mon) {
          continue;
        }
        if (mon.status && (wantedEffect === null || mon.status.effect === wantedEffect)) {
          mon.resetStatus(true, false, true);
          applied = true;
        }
        if (alsoEr) {
          clearErAilments(mon);
        }
      }
      return applied;
    }
    case "item.pp-restore": {
      const amount = Math.max(1, Number(p.amount ?? 10));
      const which = String(p.which ?? "chosen-move");
      const full = p.full === true;
      for (const mon of targets) {
        if (!mon || mon.moveset?.length === 0) {
          continue;
        }
        if (which === "all-moves") {
          for (const m of mon.moveset) {
            if (m.ppUsed > 0) {
              m.ppUsed = full ? 0 : Math.max(0, m.ppUsed - amount);
              applied = true;
            }
          }
        } else if (
          which === "chosen-move"
          && typeof ctx.selectedMoveIndex === "number"
          && mon.moveset[ctx.selectedMoveIndex]
        ) {
          const m = mon.moveset[ctx.selectedMoveIndex];
          if (m.ppUsed > 0) {
            m.ppUsed = full ? 0 : Math.max(0, m.ppUsed - amount);
            applied = true;
          }
        } else {
          const depleted = mon.moveset.filter(m => m.ppUsed > 0);
          if (depleted.length > 0) {
            const lowest = depleted.reduce((best, cur) =>
              cur.getMovePp() - cur.ppUsed < best.getMovePp() - best.ppUsed ? cur : best,
            );
            lowest.ppUsed = full ? 0 : Math.max(0, lowest.ppUsed - amount);
            applied = true;
          }
        }
      }
      return applied;
    }
    case "item.pp-up": {
      const amount = Math.max(1, Math.min(3, Number(p.amount ?? 1)));
      const which = String(p.which ?? "chosen-move");
      if (!pokemon || pokemon.moveset?.length === 0) {
        return false;
      }
      if (which === "all-moves") {
        for (const m of pokemon.moveset) {
          if (m.ppUp < 3) {
            m.ppUp = Math.min(3, m.ppUp + amount);
            applied = true;
          }
        }
      } else {
        const idx = Math.max(0, Math.min(pokemon.moveset.length - 1, ctx.selectedMoveIndex ?? 0));
        const m = pokemon.moveset[idx];
        if (m && m.ppUp < 3) {
          m.ppUp = Math.min(3, m.ppUp + amount);
          applied = true;
        }
      }
      return applied;
    }
    case "item.level-up": {
      const levels = Math.max(1, Math.min(20, Number(p.levels ?? 1)));
      const respectCap = p.respectLevelCap === true;
      const cap =
        respectCap && typeof globalScene?.getMaxExpLevel === "function"
          ? globalScene.getMaxExpLevel()
          : Number.POSITIVE_INFINITY;
      for (const mon of targets) {
        if (!mon) {
          continue;
        }
        const nextLevel = Math.min(cap, mon.level + levels);
        if (nextLevel > mon.level) {
          mon.level = nextLevel;
          mon.calculateStats();
          applied = true;
        }
      }
      return applied;
    }
    case "item.boost-iv": {
      if (!pokemon) {
        return false;
      }
      const stat = resolvePermanentStat(String(p.stat ?? "chosen-stat"), ctx);
      const amount = Math.max(1, Math.min(31, Number(p.amount ?? 5)));
      const setToMax = p.setToMax === true;
      if (stat === "ALL") {
        pokemon.ivs = pokemon.ivs.map(iv => (setToMax ? 31 : Math.min(31, iv + amount)));
      } else {
        const next = setToMax ? 31 : Math.min(31, (pokemon.ivs[stat] ?? 0) + amount);
        pokemon.ivs[stat] = next;
      }
      pokemon.calculateStats();
      return true;
    }
    case "item.boost-base-stat": {
      // Safe per-Pokemon permanent stat booster (never mutates shared species.baseStats!).
      if (!pokemon) {
        return false;
      }
      const stat = resolvePermanentStat(String(p.stat ?? "chosen-stat"), ctx);
      const stacks = Math.max(1, Math.min(10, Number(p.amount ?? 1)));
      const mt = pinnedType(sourceType, "ER_CUSTOM_STAT_BOOST", "Stat Boost", "protein");
      if (stat === "ALL") {
        addCompanionModifier(new PokemonBaseStatFlatModifier(mt, pokemon.id, stacks));
      } else {
        addCompanionModifier(new BaseStatModifier(mt, pokemon.id, stat, stacks));
      }
      pokemon.calculateStats();
      return true;
    }
    case "item.set-nature": {
      if (!pokemon) {
        return false;
      }
      const raw = String(p.nature ?? "chosen-nature").toUpperCase();
      let nextNature: Nature | undefined;
      if (raw === "RANDOM") {
        const allNatures = Object.values(Nature).filter(v => typeof v === "number") as Nature[];
        nextNature = allNatures[Math.floor(Math.random() * allNatures.length)] ?? Nature.HARDY;
      } else if (raw === "CHOSEN-NATURE") {
        const picked = (ctx.selectedNature || "ADAMANT").toUpperCase();
        nextNature = Nature[picked as keyof typeof Nature];
      } else {
        nextNature = Nature[raw as keyof typeof Nature];
      }
      if (typeof nextNature !== "number") {
        return false;
      }
      if (typeof (pokemon as unknown as { setCustomNature?: (n: Nature) => void }).setCustomNature === "function") {
        (pokemon as unknown as { setCustomNature: (n: Nature) => void }).setCustomNature(nextNature);
      } else {
        pokemon.nature = nextNature;
      }
      pokemon.calculateStats();
      return true;
    }
    case "item.boost-friendship": {
      const amount = Math.max(1, Math.min(255, Number(p.amount ?? 40)));
      for (const mon of targets) {
        if (!mon) {
          continue;
        }
        if (typeof (mon as unknown as { addFriendship?: (n: number) => void }).addFriendship === "function") {
          (mon as unknown as { addFriendship: (n: number) => void }).addFriendship(amount);
        } else {
          mon.friendship = Math.min(255, (mon.friendship ?? 0) + amount);
        }
        applied = true;
      }
      return applied;
    }
    case "item.evolve-or-form": {
      if (!pokemon) {
        return false;
      }
      const speciesId = pokemon.getSpeciesForm?.(true)?.speciesId ?? pokemon.species.speciesId;
      const evos = pokemonEvolutions[speciesId];
      if (evos?.length === 0) {
        return false;
      }
      const keyFilter = String(p.itemKey ?? "")
        .trim()
        .toUpperCase();
      const match =
        (keyFilter
          ? evos.find(e =>
              String((e as unknown as { item?: unknown }).item ?? "")
                .toUpperCase()
                .includes(keyFilter),
            )
          : undefined) ?? (p.allowAnyEligible === false ? undefined : evos[0]);
      if (!match) {
        return false;
      }
      if (globalScene?.phaseManager?.unshiftNew) {
        globalScene.phaseManager.unshiftNew("EvolutionPhase", pokemon, match, pokemon.level);
        return true;
      }
      return false;
    }
    case "item.make-shiny": {
      if (!pokemon) {
        return false;
      }
      const tier = String(p.tier ?? "next");
      if (tier === "common") {
        pokemon.shiny = true;
        pokemon.variant = 0;
      } else if (tier === "rare") {
        pokemon.shiny = true;
        pokemon.variant = 1;
      } else if (tier === "epic") {
        pokemon.shiny = true;
        pokemon.variant = 2;
      } else if (pokemon.shiny) {
        pokemon.variant = Math.min(2, (pokemon.variant ?? 0) + 1);
      } else {
        pokemon.shiny = true;
        pokemon.variant = 0;
      }
      pokemon.updateInfo?.();
      return true;
    }
    case "item.teach-move": {
      if (!pokemon) {
        return false;
      }
      const moveName = String(
        p.moveSource === "specific" ? p.moveId || "" : ctx.selectedMoveName || p.moveId || "",
      ).trim();
      if (!moveName) {
        return false;
      }
      let moveId: number;
      try {
        moveId = moveIdOf(moveName);
      } catch {
        return false;
      }
      if (pokemon.moveset.some(m => m.moveId === moveId)) {
        return false;
      }
      const maxSlots = typeof pokemon.getMaxMoveSlots === "function" ? pokemon.getMaxMoveSlots() : 4;
      const newMove = new PokemonMove(moveId as MoveId, 0, 0);
      if (pokemon.moveset.length < maxSlots) {
        pokemon.moveset.push(newMove);
      } else {
        const replaceIdx = Math.max(
          0,
          Math.min(pokemon.moveset.length - 1, ctx.selectedMoveIndex ?? pokemon.moveset.length - 1),
        );
        pokemon.moveset[replaceIdx] = newMove;
      }
      return true;
    }
    case "item.forget-move": {
      if (!pokemon || pokemon.moveset.length <= 1) {
        return false;
      }
      const idx =
        p.moveSource === "last-slot"
          ? pokemon.moveset.length - 1
          : Math.max(0, Math.min(pokemon.moveset.length - 1, ctx.selectedMoveIndex ?? pokemon.moveset.length - 1));
      pokemon.moveset.splice(idx, 1);
      return true;
    }
    case "item.add-move-slot": {
      if (!pokemon) {
        return false;
      }
      const add = Math.max(1, Math.min(2, Number(p.amount ?? 1)));
      const holder = pokemon as unknown as { extraMoveSlots?: number };
      const cur = holder.extraMoveSlots ?? 0;
      if (cur >= 2) {
        return false;
      }
      holder.extraMoveSlots = Math.min(2, cur + add);
      return true;
    }
    case "item.change-ability": {
      if (!pokemon) {
        return false;
      }
      const src = String(p.abilitySource ?? "chosen-ability");
      let nextId: number | undefined;
      if (src === "random") {
        const pool = allAbilities.filter(a => a && a.id > 0);
        nextId = pool[Math.floor(Math.random() * pool.length)]?.id;
      } else {
        const name = String(
          src === "specific" ? p.abilityName || "" : ctx.selectedAbility || p.abilityName || "",
        ).trim();
        if (!name) {
          return false;
        }
        try {
          nextId = abilityIdOf(name);
        } catch {
          return false;
        }
      }
      if (nextId === undefined || !allAbilities[nextId]) {
        return false;
      }
      pokemon.setTempAbility(allAbilities[nextId], false);
      return true;
    }
    case "item.unlock-innate": {
      if (!pokemon) {
        return false;
      }
      const name = String(ctx.selectedAbility || p.abilityName || "").trim();
      if (name) {
        try {
          const abId = abilityIdOf(name);
          if (allAbilities[abId]) {
            pokemon.setTempAbility(allAbilities[abId], true);
            return true;
          }
        } catch {
          return false;
        }
      }
      (pokemon as unknown as { passive?: boolean }).passive = true;
      return true;
    }
    case "item.change-tera-type": {
      if (!pokemon) {
        return false;
      }
      const raw = String(p.teraType ?? "chosen-type").toUpperCase();
      let nextType: PokemonType | undefined;
      if (raw === "RANDOM") {
        const valid = Object.values(PokemonType).filter(
          v => typeof v === "number" && v >= 0 && v <= 18,
        ) as PokemonType[];
        nextType = valid[Math.floor(Math.random() * valid.length)];
      } else if (raw === "CHOSEN-TYPE") {
        const picked = (ctx.selectedType || "NORMAL").toUpperCase();
        nextType = PokemonType[picked as keyof typeof PokemonType];
      } else {
        nextType = PokemonType[raw as keyof typeof PokemonType];
      }
      if (typeof nextType !== "number") {
        return false;
      }
      pokemon.teraType = nextType;
      return true;
    }
    case "item.temp-stat-boost": {
      const rawStat = (
        String(p.stat ?? "ATK") === "chosen-stat" ? ctx.selectedStat || "ATK" : String(p.stat ?? "ATK")
      ).toUpperCase();
      const tempStat = TEMP_STAT_MAP[rawStat] ?? Stat.ATK;
      const stages = Math.max(1, Math.min(6, Number(p.stages ?? 1)));
      const waves = Math.max(1, Math.min(20, Number(p.waves ?? 5)));
      const mt = pinnedType(sourceType, "ER_CUSTOM_TEMP_STAT_BOOST", "X Boost", "x_attack");
      addCompanionModifier(new TempStatStageBoosterModifier(mt, tempStat, waves, waves, stages));
      return true;
    }
    case "item.temp-crit-boost": {
      const stages = Math.max(1, Math.min(3, Number(p.stages ?? 1)));
      const waves = Math.max(1, Math.min(20, Number(p.waves ?? 5)));
      const mt = pinnedType(sourceType, "ER_CUSTOM_TEMP_CRIT_BOOST", "Dire Hit", "dire_hit");
      addCompanionModifier(new TempCritBoosterModifier(mt, waves, stages));
      return true;
    }
    case "item.temp-double-battle": {
      const waves = Math.max(1, Math.min(30, Number(p.waves ?? 10)));
      const mt = pinnedType(sourceType, "ER_CUSTOM_TEMP_DOUBLE_BATTLE", "Lure", "lure");
      addCompanionModifier(new DoubleBattleChanceBoosterModifier(mt, waves, 1));
      return true;
    }
    case "item.add-money": {
      const base = Math.max(1, Number(p.amount ?? 2500));
      const wave = Number(globalScene?.currentBattle?.waveIndex ?? 1);
      const total = p.scaleByWave === true ? Math.round(base * (1 + Math.max(0, wave - 1) * 0.05)) : base;
      globalScene.addMoney(total);
      return true;
    }
    case "item.add-pokeballs": {
      const rawBall = String(p.ballType ?? "ULTRA_BALL").toUpperCase();
      const ballType = PokeballType[rawBall as keyof typeof PokeballType] ?? PokeballType.POKEBALL;
      const amt = Math.max(1, Number(p.amount ?? 5));
      globalScene.pokeballCounts[ballType] = (globalScene.pokeballCounts[ballType] || 0) + amt;
      return true;
    }
    case "item.add-voucher": {
      const rawTier = String(p.voucherType ?? "REGULAR").toUpperCase();
      const vType = VoucherType[rawTier as keyof typeof VoucherType] ?? VoucherType.REGULAR;
      const amt = Math.max(1, Math.min(10, Number(p.amount ?? 1)));
      const mt = pinnedType(sourceType, "ER_CUSTOM_VOUCHER", "Egg Voucher", "voucher");
      const mod = new AddVoucherModifier(mt, vType, amt);
      return mod.apply();
    }
    default:
      return false;
  }
}

function collectConsumableEffects(bp: CustomItemBlueprint, choiceIndex: number): ItemEffectRef[] {
  const refs: ItemEffectRef[] = [];
  if (bp.ui?.listPicker === "custom-list" && bp.ui.customOptions?.[choiceIndex]) {
    const opt = bp.ui.customOptions[choiceIndex];
    if (Array.isArray(opt.effects) && opt.effects.length > 0) {
      refs.push(...opt.effects);
    } else if (opt.effect) {
      const norm = normalizeLegacyInstantEffect(opt.effect);
      if (norm) {
        refs.push(norm);
      }
    }
  }
  if (Array.isArray(bp.effects) && bp.effects.length > 0) {
    refs.push(...bp.effects);
  } else {
    if (bp.effect && refs.length === 0) {
      const norm = normalizeLegacyInstantEffect(bp.effect);
      if (norm) {
        refs.push(norm);
      }
    }
    for (const extra of bp.chainedEffects ?? []) {
      const norm = normalizeLegacyInstantEffect(extra);
      if (norm) {
        refs.push(norm);
      }
    }
  }
  return refs;
}

export class CustomConsumableItemModifier extends ConsumablePokemonModifier {
  public readonly itemKey: string;
  public readonly choiceIndex: number;
  public readonly selectionContext: ConsumableSelectionContext;

  constructor(
    type: ModifierType,
    pokemonId: number,
    itemKey: string,
    choiceIndex = 0,
    selectionContext: ConsumableSelectionContext = {},
  ) {
    super(type, pokemonId);
    this.itemKey = itemKey;
    this.choiceIndex = choiceIndex;
    this.selectionContext = selectionContext;
  }

  override apply(args: unknown[]): boolean {
    const pokemon = args[0] as Pokemon | undefined;
    const bp = CUSTOM_CONSUMABLE_ITEMS.get(this.itemKey);
    if (!bp) {
      return false;
    }
    const effects = collectConsumableEffects(bp, this.choiceIndex);
    if (effects.length === 0) {
      return false;
    }
    let anyApplied = false;
    for (const ref of effects) {
      if (applyItemEffectRef(pokemon ?? null, ref, this.selectionContext, this.type)) {
        anyApplied = true;
      }
    }
    return anyApplied;
  }
}

export class CustomInstantItemModifier extends ConsumableModifier {
  public readonly itemKey: string;
  public readonly choiceIndex: number;
  public readonly selectionContext: ConsumableSelectionContext;

  constructor(type: ModifierType, itemKey: string, choiceIndex = 0, selectionContext: ConsumableSelectionContext = {}) {
    super(type);
    this.itemKey = itemKey;
    this.choiceIndex = choiceIndex;
    this.selectionContext = selectionContext;
  }

  override apply(): boolean {
    const bp = CUSTOM_CONSUMABLE_ITEMS.get(this.itemKey);
    if (!bp) {
      return false;
    }
    const effects = collectConsumableEffects(bp, this.choiceIndex);
    if (effects.length === 0) {
      return false;
    }
    let anyApplied = false;
    for (const ref of effects) {
      if (applyItemEffectRef(null, ref, this.selectionContext, this.type)) {
        anyApplied = true;
      }
    }
    return anyApplied;
  }
}

/** Resolve the Phaser texture/frame key for a custom item, registering any inline data-URL fallback. */
export function resolveCustomItemIconKey(key: string, bp: CustomItemBlueprint): string {
  const url = (bp.customIconUrl || "").trim();
  const urlMatch = url.match(/(?:^|\/)([a-z0-9_-]{2,64})\.(?:png|webp)$/i);
  if (urlMatch) {
    return urlMatch[1].toLowerCase();
  }
  if (bp.customIconDataUrl && bp.customIconDataUrl.startsWith("data:image/")) {
    const inlineKey = `er_custom_inline_${key.toLowerCase().replace(/[^a-z0-9_]+/g, "_")}`;
    registerCustomItemIconDataUrl(inlineKey, bp.customIconDataUrl);
    return inlineKey;
  }
  return (bp.icon || "leftovers").trim().toLowerCase();
}

function makeModifierTypeForBlueprint(key: string, bp: CustomItemBlueprint): ModifierType {
  const tint = parseTint(bp.iconTint);
  const iconKey = resolveCustomItemIconKey(key, bp);
  let mt: ModifierType;
  if (bp.kind === "held") {
    mt = new PokemonHeldItemModifierType(
      "",
      iconKey,
      (type, args) => new CustomHeldItemModifier(type, (args[0] as { id: number }).id, key),
    );
  } else if (bp.kind === "passive") {
    mt = new ModifierType("", iconKey, type => new CustomPassiveItemModifier(type, key, 1));
  } else if (bp.ui?.partyPicker === false) {
    mt = new ModifierType("", iconKey, type => new CustomInstantItemModifier(type, key));
  } else {
    const filter = bp.ui?.partyFilter || "any";
    mt = new PokemonModifierType(
      "",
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
        if (filter === "can-evolve") {
          const sid = pokemon.getSpeciesForm?.(true)?.speciesId ?? pokemon.species.speciesId;
          return pokemonEvolutions[sid]?.length > 0 ? null : "Cannot evolve";
        }
        if (filter === "has-moves") {
          return pokemon.moveset.length > 0 ? null : "No moves";
        }
        return null;
      },
    );
  }
  mt.id = `ER_CUSTOM_${key.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;
  Object.defineProperty(mt, "name", { get: () => bp.name, configurable: true });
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
  passiveRegistered: number;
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
    passiveRegistered: 0,
    skippedInvalid: 0,
  };
  registerCustomHeldItemDispatcher(applyCustomHeldItemAttrs);
  registerCustomHeldItemAttrProvider(getCustomHeldItemAttrsForPokemon);
  registerCustomItemWaveAdvanceHook(advanceAllCustomItemCharges);
  registerCustomItemSwitchResetHook(handleCustomItemPokemonSwitchOut);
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
      const attrs = compileItemBattleAttrs(bp);
      CUSTOM_HELD_ITEMS.set(key, { blueprint: bp, attrs });
      result.heldRegistered++;
    } else if (bp.kind === "passive") {
      const attrs = compileItemBattleAttrs(bp);
      CUSTOM_PASSIVE_ITEMS.set(key, { blueprint: bp, attrs });
      result.passiveRegistered++;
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
