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
import type { SpeciesId } from "#enums/species-id";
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
import { registerModifierDataTypeFactory } from "#system/modifier-data";
import { VoucherType } from "#system/voucher";
import type { AbAttrMap, AbAttrParamMap, AbAttrString } from "#types/ability-types";
import { toDmgValue } from "#utils/common";
import { compileAbilityStudioBlueprint } from "../ability-studio/compile-ability-blueprint";
import type { CompositionRuleV2 } from "../ability-studio/vocabulary/composition-types";
import { compileComposition } from "../ability-studio/vocabulary/evaluate/compile-composition";
import { abilityIdOf, moveIdOf, speciesIdOf } from "../ability-studio/vocabulary/evaluate/conditions";
import type { ParamValues } from "../ability-studio/vocabulary/params";
import customItemsJson from "../er-custom-items.json";
import { clearErAilments } from "../er-status-cure";
import {
  type ActiveChargeOwner,
  type CustomShopCostSite,
  registerCustomHeldItemAttrProvider,
  registerCustomHeldItemDispatcher,
  registerCustomItemBiomeResetHook,
  registerCustomItemSwitchResetHook,
  registerCustomItemWaveAdvanceHook,
  registerCustomPassiveRunHooks,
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
import { normalizeLegacyInstantEffect, validateCustomItemBlueprint } from "./item-effects";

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

function compileItemBattleAttrs(bp: CustomItemBlueprint, itemKey?: string): { attrs: AbAttr[]; skippedRules: number } {
  if (bp.studioBlueprint) {
    const sb = bp.studioBlueprint;
    const hasAny =
      (sb.composition?.length ?? 0) > 0
      || (sb.rules?.length ?? 0) > 0
      || (sb.componentRules?.length ?? 0) > 0
      || (sb.modifiers?.length ?? 0) > 0
      || (sb.includes?.length ?? 0) > 0;
    if (hasAny) {
      const compiled = compileAbilityStudioBlueprint(sb, id => allAbilities[id]) as unknown as
        | AbAttr[]
        | { attrs?: AbAttr[] };
      const attrs = Array.isArray(compiled) ? compiled : Array.isArray(compiled?.attrs) ? compiled.attrs : [];
      return { attrs, skippedRules: 0 };
    }
  }
  if (Array.isArray(bp.composition) && bp.composition.length > 0) {
    const attrs: AbAttr[] = [];
    let skippedRules = 0;
    for (const rule of bp.composition as CompositionRuleV2[]) {
      try {
        attrs.push(...compileComposition([rule]));
      } catch (err) {
        skippedRules++;
        console.warn(`[initCustomItems] Skipping rule "${rule?.key ?? "unknown"}" on item "${itemKey ?? bp.id}":`, err);
      }
    }
    return { attrs, skippedRules };
  }
  return { attrs: [], skippedRules: 0 };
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

  /**
   * Argument order matches the save format (`ModifierData.toModifier` appends `stackCount` after
   * `getArgs()`): `(type, pokemonId, itemKey, stackCount)` for charge-less items and
   * `(type, pokemonId, itemKey, charges, waveProgress, stackCount)` for charged items.
   */
  constructor(
    type: ModifierType,
    pokemonId: number,
    itemKey: string,
    chargesOrStackCount?: number,
    waveProgress?: number,
    stackCount?: number,
  ) {
    const stackOnly = waveProgress === undefined && stackCount === undefined;
    super(type, pokemonId, stackOnly ? chargesOrStackCount : stackCount);
    this.itemKey = itemKey;
    const charges = stackOnly ? undefined : chargesOrStackCount;
    const bp = CUSTOM_HELD_ITEMS.get(itemKey)?.blueprint;
    this.isTransferable = bp?.transferable !== false;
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
      this.charges,
      this.waveProgress,
      this.stackCount,
    );
  }

  override apply(): boolean {
    return true;
  }

  override getMaxHeldItemCount(): number {
    return CUSTOM_HELD_ITEMS.get(this.itemKey)?.blueprint.maxStack ?? 1;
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
 * When it joins the player's modifiers (acquired or stacked), it installs its companion run-wide
 * `passiveEffects` (real PokeRogue persistent modifiers such as Exp. Charm or Amulet Coin) once per
 * new stack; query-based passives (shop discounts, meta relic effects) are read live from the
 * modifier list by the run hooks. While active, its `composition` rules also fire as a Party-Wide
 * Battle Aura for every player Pokemon in battle.
 */
export class CustomPassiveItemModifier extends PersistentModifier {
  public readonly itemKey: string;
  public charges: number;
  public waveProgress: number;
  /** Stacks whose companion modifiers are already installed (saved, so a reload never re-installs them). */
  public installedStacks: number;

  /**
   * Argument order matches the save format (`ModifierData.toModifier` appends `stackCount` after
   * `getArgs()`): `(type, itemKey, charges, waveProgress, installedStacks, stackCount)`. Older saves
   * stored `(type, itemKey, stackCount)` or `(type, itemKey, charges, waveProgress, stackCount)`.
   */
  constructor(
    type: ModifierType,
    itemKey: string,
    chargesOrStackCount?: number,
    waveProgress?: number,
    installedOrStackCount?: number,
    stackCount?: number,
  ) {
    const stackOnly = waveProgress === undefined && installedOrStackCount === undefined && stackCount === undefined;
    const legacyCharged = !stackOnly && stackCount === undefined;
    super(type, stackOnly ? chargesOrStackCount : legacyCharged ? installedOrStackCount : stackCount);
    this.itemKey = itemKey;
    const charges = stackOnly ? undefined : chargesOrStackCount;
    const installed = stackOnly || legacyCharged ? 0 : installedOrStackCount;
    const bp = CUSTOM_PASSIVE_ITEMS.get(itemKey)?.blueprint;
    this.charges =
      typeof charges === "number" && Number.isFinite(charges)
        ? Math.max(0, Math.round(charges))
        : defaultStartCharges(bp);
    this.waveProgress =
      typeof waveProgress === "number" && Number.isFinite(waveProgress) ? Math.max(0, Math.round(waveProgress)) : 0;
    this.installedStacks =
      typeof installed === "number" && Number.isFinite(installed) ? Math.max(0, Math.round(installed)) : 0;
  }

  override getArgs(): unknown[] {
    return [...super.getArgs(), this.itemKey, this.charges, this.waveProgress, this.installedStacks];
  }

  override match(modifier: Modifier): boolean {
    return modifier instanceof CustomPassiveItemModifier && modifier.itemKey === this.itemKey;
  }

  override clone(): CustomPassiveItemModifier {
    return new CustomPassiveItemModifier(
      this.type,
      this.itemKey,
      this.charges,
      this.waveProgress,
      this.installedStacks,
      this.stackCount,
    );
  }

  override add(modifiers: PersistentModifier[], virtual: boolean): boolean {
    const existing = modifiers.find(m => this.match(m)) as CustomPassiveItemModifier | undefined;
    const added = super.add(modifiers, virtual);
    if (added && !virtual) {
      (existing ?? this).installCompanions();
    }
    return added;
  }

  /** Install companion run-wide modifiers for every stack that does not have them yet. */
  public installCompanions(): void {
    while (this.installedStacks < this.stackCount) {
      this.installedStacks++;
      this.apply();
    }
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

/**
 * Refill custom held items and Passive Relics whose charge `resetScope === "biome"` (once-per-biome
 * relics such as Second Wind and Anchor). Called from `BattleScene.newArena` on every biome entry,
 * for both the player's and the enemy's modifiers.
 */
export function resetBiomeScopedCustomItemCharges(): void {
  if (!globalScene) {
    return;
  }
  for (const isPlayer of [true, false]) {
    const mods = isPlayer ? globalScene.modifiers : globalScene.findModifiers(() => true, false);
    let changed = false;
    for (const mod of mods ?? []) {
      if (mod instanceof CustomHeldItemModifier) {
        if (CUSTOM_HELD_ITEMS.get(mod.itemKey)?.blueprint.charges?.resetScope === "biome") {
          mod.resetCharges();
          changed = true;
        }
      } else if (mod instanceof CustomPassiveItemModifier) {
        const bp = CUSTOM_PASSIVE_ITEMS.get(mod.itemKey)?.blueprint;
        if (bp?.charges?.resetScope === "biome") {
          mod.charges = defaultStartCharges(bp);
          mod.waveProgress = 0;
          changed = true;
        }
      }
    }
    if (changed) {
      try {
        globalScene.updateModifiers?.(isPlayer);
      } catch {
        // ignore UI errors in headless test environments
      }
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
    // Query-based passives: read live from the modifier list by the run hooks below (no companion).
    case "passive.shop-discount":
    case "passive.wave-interval-heal":
    case "passive.egg-hatch-speed":
    case "passive.mystery-encounter-rate":
    case "passive.trainer-extra-drop":
    case "passive.catch-candy":
    case "passive.copy-held-item":
    case "passive.scout-enemies":
    case "passive.extra-map-routes":
    case "passive.notoriety-slowdown":
    case "passive.trainer-money-gamble":
      return true;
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

// =============================================================================
// Query-based Passive Relic effects (`passive.*`): read live from the player's
// CustomPassiveItemModifiers at the same game hook sites the bespoke ER relics
// use (er-relics.ts), so a custom relic stacks with the bespoke one and the
// bespoke one is never applied twice.
// =============================================================================

interface ActivePassiveRef {
  readonly mod: CustomPassiveItemModifier;
  readonly blueprint: CustomItemBlueprint;
  readonly params: ParamValues;
  /** Stable per-effect key (item key + effect index) for per-wave rolls and once-per-wave guards. */
  readonly key: string;
}

/** Per-wave roll results (Scrap Magnet / Gambler's Coin style), cached so rerolls and reloads re-read them. */
const PASSIVE_WAVE_ROLLS = new Map<string, { wave: number; won: boolean }>();
/** waveIndex on which each fresh-wave passive last fired (guards against re-firing within a wave). */
const PASSIVE_LAST_FIRED_WAVE = new Map<string, number>();
/** Root species the player has caught this run (catch-milestone passives). */
const PASSIVE_CATCH_SEEN = new Set<number>();
/** Seed of the run the three stores above belong to; every new run gets a fresh seed. */
let passiveStateSeed: string | undefined;

/** Drops the run-scoped passive state when a different run is active (a reload keeps its seed). */
function syncPassiveRunState(): void {
  const seed = globalScene?.seed;
  if (seed !== passiveStateSeed) {
    passiveStateSeed = seed;
    PASSIVE_WAVE_ROLLS.clear();
    PASSIVE_LAST_FIRED_WAVE.clear();
    PASSIVE_CATCH_SEEN.clear();
  }
}

function activePassiveRefs(block: string): ActivePassiveRef[] {
  const out: ActivePassiveRef[] = [];
  if (CUSTOM_PASSIVE_ITEMS.size === 0 || !globalScene?.modifiers) {
    return out;
  }
  for (const mod of globalScene.modifiers) {
    if (!(mod instanceof CustomPassiveItemModifier)) {
      continue;
    }
    const blueprint = CUSTOM_PASSIVE_ITEMS.get(mod.itemKey)?.blueprint;
    if (!blueprint) {
      continue;
    }
    (blueprint.passiveEffects ?? []).forEach((ref, index) => {
      if (ref.block === block) {
        out.push({ mod, blueprint, params: ref.params ?? {}, key: `${block}:${mod.itemKey}:${index}` });
      }
    });
  }
  return out;
}

function passiveNumber(params: ParamValues, id: string, def: number, min: number, max: number): number {
  const n = Number(params[id] ?? def);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def;
}

function rollOncePerWave(key: string, chancePct: number): boolean {
  syncPassiveRunState();
  const wave = globalScene?.currentBattle?.waveIndex ?? -1;
  const cached = PASSIVE_WAVE_ROLLS.get(key);
  if (cached && cached.wave === wave) {
    return cached.won;
  }
  const won = globalScene.randBattleSeedInt(100) < chancePct;
  PASSIVE_WAVE_ROLLS.set(key, { wave, won });
  return won;
}

/** True (and records the wave) when a fresh-wave passive is due on the current wave. */
function claimWaveInterval(key: string, everyNWaves: number): boolean {
  syncPassiveRunState();
  const wave = globalScene?.currentBattle?.waveIndex ?? -1;
  if (wave < 1 || wave % everyNWaves !== 0 || PASSIVE_LAST_FIRED_WAVE.get(key) === wave) {
    return false;
  }
  PASSIVE_LAST_FIRED_WAVE.set(key, wave);
  return true;
}

function queueRunMessage(text: string): void {
  // Deferred so the note plays after the encounter setup instead of mid-sequence (er-relics convention).
  globalScene.phaseManager.queueMessage(text, null, true, null, true);
}

function typeLabel(type: PokemonType): string {
  const raw = PokemonType[type];
  return raw ? raw.charAt(0) + raw.slice(1).toLowerCase() : "Unknown";
}

/** Vanilla held items expose `isTransferable` as a field; custom held items override it as a method. */
function isTransferableHeldItem(mod: PokemonHeldItemModifier): boolean {
  const flag: unknown = mod.isTransferable;
  return typeof flag === "function" ? Boolean(flag.call(mod)) : flag !== false;
}

export function customShopCostMultiplier(site: CustomShopCostSite): number {
  let mult = 1;
  for (const ref of activePassiveRefs("passive.shop-discount")) {
    const target = String(ref.params.target ?? "all");
    const applies =
      target === "all"
      || (target === "healing" && site === "healing-shop")
      || (target === "rerolls" && site === "rerolls");
    if (applies) {
      const pct = passiveNumber(ref.params, "percent", 20, 5, 75);
      mult *= Math.max(0.25, 1 - pct / 100) ** ref.mod.getStackCount();
    }
  }
  return Math.max(0.1, mult);
}

export function customEggHatchBonus(): number {
  return activePassiveRefs("passive.egg-hatch-speed").reduce(
    (sum, ref) => sum + passiveNumber(ref.params, "extraWaves", 1, 1, 5) * ref.mod.getStackCount(),
    0,
  );
}

export function customMysteryEncounterTargetBonus(): number {
  return activePassiveRefs("passive.mystery-encounter-rate").reduce(
    (sum, ref) => sum + passiveNumber(ref.params, "targetBonus", 20, 5, 60) * ref.mod.getStackCount(),
    0,
  );
}

export function customTrainerExtraRewards(): number {
  let extra = 0;
  for (const ref of activePassiveRefs("passive.trainer-extra-drop")) {
    if (rollOncePerWave(ref.key, passiveNumber(ref.params, "chance", 25, 5, 100))) {
      extra += Math.round(passiveNumber(ref.params, "extraRewards", 1, 1, 3)) * ref.mod.getStackCount();
    }
  }
  return extra;
}

export function customRecordCatch(rootSpeciesId: number): void {
  syncPassiveRunState();
  if (PASSIVE_CATCH_SEEN.has(rootSpeciesId)) {
    return;
  }
  PASSIVE_CATCH_SEEN.add(rootSpeciesId);
  for (const ref of activePassiveRefs("passive.catch-candy")) {
    const every = Math.round(passiveNumber(ref.params, "everyNCatches", 3, 1, 10));
    if (PASSIVE_CATCH_SEEN.size % every !== 0) {
      continue;
    }
    const candy = Math.round(passiveNumber(ref.params, "candy", 3, 1, 20)) * ref.mod.getStackCount();
    if (globalScene.gameData.addStarterCandy(rootSpeciesId as SpeciesId, candy)) {
      globalScene.phaseManager.queueMessage(
        `The ${ref.blueprint.name} rewarded you with candy for catching ${PASSIVE_CATCH_SEEN.size} different species!`,
      );
    }
  }
}

export function customScoutEnemies(): void {
  let count = 0;
  let source = "";
  for (const ref of activePassiveRefs("passive.scout-enemies")) {
    const n = Math.round(passiveNumber(ref.params, "enemies", 1, 1, 6));
    if (n > count) {
      count = n;
      source = ref.blueprint.name;
    }
  }
  if (count <= 0) {
    return;
  }
  for (const enemy of (globalScene.getEnemyParty?.() ?? []).slice(0, count)) {
    const types = enemy.getTypes(false, false, true).map(typeLabel).join(" / ");
    queueRunMessage(`${source} report: ${getPokemonNameWithAffix(enemy)} ahead, a ${types} type!`);
  }
}

function healPartyByPercent(percent: number): void {
  if (percent >= 100) {
    globalScene.phaseManager.unshiftNew("PartyHealPhase", false);
    return;
  }
  for (const mon of globalScene.getPlayerParty()) {
    if (mon.isFainted() || mon.isFullHp()) {
      continue;
    }
    if (mon.heal(toDmgValue((mon.getMaxHp() * percent) / 100)) > 0) {
      mon.updateInfo();
    }
  }
}

/** Copy one transferable held item from the slot before/after `recipientSlot` (1-based) onto it. */
function copyNeighbourHeldItem(recipientSlot: number, itemName: string): boolean {
  const party = globalScene.getPlayerParty();
  const recipient = party[recipientSlot - 1];
  if (!recipient || recipient.isFainted()) {
    return false;
  }
  for (const sourceIndex of [recipientSlot - 2, recipientSlot]) {
    const source = sourceIndex >= 0 ? party[sourceIndex] : undefined;
    if (!source) {
      continue;
    }
    const heldItems = globalScene.findModifiers(
      m =>
        m instanceof PokemonHeldItemModifier
        && (m as PokemonHeldItemModifier).pokemonId === source.id
        && isTransferableHeldItem(m as PokemonHeldItemModifier),
      true,
    ) as PokemonHeldItemModifier[];
    for (const item of heldItems) {
      const existing = globalScene.findModifier(
        m =>
          m instanceof PokemonHeldItemModifier
          && (m as PokemonHeldItemModifier).matchType(item)
          && (m as PokemonHeldItemModifier).pokemonId === recipient.id,
        true,
      ) as PokemonHeldItemModifier | undefined;
      const clone = item.clone() as PokemonHeldItemModifier;
      clone.pokemonId = recipient.id;
      clone.stackCount = 1;
      const cap = clone.getMaxStackCount();
      if (cap < 1 || (existing && existing.getStackCount() >= cap)) {
        continue;
      }
      if (globalScene.addModifier(clone, false, false)) {
        queueRunMessage(`The ${itemName} issued ${getPokemonNameWithAffix(recipient)} a copy of ${item.type.name}!`);
        return true;
      }
    }
  }
  return false;
}

export function customWaveStartTick(): void {
  for (const ref of activePassiveRefs("passive.wave-interval-heal")) {
    if (claimWaveInterval(ref.key, Math.round(passiveNumber(ref.params, "everyNWaves", 7, 2, 50)))) {
      healPartyByPercent(passiveNumber(ref.params, "percent", 100, 5, 100));
      queueRunMessage(`The ${ref.blueprint.name} mends your team.`);
    }
  }
  for (const ref of activePassiveRefs("passive.copy-held-item")) {
    if (claimWaveInterval(ref.key, Math.round(passiveNumber(ref.params, "everyNWaves", 10, 2, 50)))) {
      copyNeighbourHeldItem(Math.round(passiveNumber(ref.params, "recipientSlot", 5, 1, 6)), ref.blueprint.name);
    }
  }
}

export function customExtraMapRoutes(): number {
  return activePassiveRefs("passive.extra-map-routes").reduce(
    (sum, ref) => sum + Math.round(passiveNumber(ref.params, "routes", 1, 1, 3)) * ref.mod.getStackCount(),
    0,
  );
}

export function customNotorietyOverstayScale(): number {
  let scale = 1;
  for (const ref of activePassiveRefs("passive.notoriety-slowdown")) {
    scale *= (1 - passiveNumber(ref.params, "slowPercent", 50, 10, 90) / 100) ** ref.mod.getStackCount();
  }
  return Math.max(0.1, scale);
}

export function customNotorietyLootMultiplier(overstay: number): number {
  if (overstay <= 0) {
    return 1;
  }
  let mult = 1;
  for (const ref of activePassiveRefs("passive.notoriety-slowdown")) {
    mult *= 1 + passiveNumber(ref.params, "lootBonusPercent", 50, 0, 200) / 100;
  }
  return mult;
}

export function customTrainerMoneyMultiplier(): number {
  let mult = 1;
  for (const ref of activePassiveRefs("passive.trainer-money-gamble")) {
    const won = rollOncePerWave(ref.key, passiveNumber(ref.params, "winChance", 55, 5, 95));
    mult *= won ? passiveNumber(ref.params, "winMultiplier", 2, 1.5, 5) : 0;
  }
  return mult;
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
    const sideModifiers = pokemon.isPlayer()
      ? globalScene.modifiers
      : globalScene.findModifiers(m => m instanceof CustomHeldItemModifier, false);
    for (const mod of sideModifiers) {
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
 * Called from `applyAbAttrsInternal` - O(1) no-op when no custom battle items are registered.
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
  // Enemy held items live in the scene's enemy modifier list; party-wide Passive Relics are player-only.
  const held = (
    pokemon.isPlayer()
      ? globalScene.modifiers
      : globalScene.findModifiers(m => m instanceof CustomHeldItemModifier, false)
  ).filter((m): m is CustomHeldItemModifier => m instanceof CustomHeldItemModifier && m.pokemonId === pokemon.id);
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
      if (!evos || evos.length === 0) {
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

/** Legacy modifier-pool keys saved by earlier Item Studio versions -> real Phaser frame/texture keys. */
const LEGACY_MODIFIER_ICON_ALIASES: Record<string, string> = {
  pokeball: "pb",
  great_ball: "gb",
  ultra_ball: "ub",
  rogue_ball: "rb",
  master_ball: "mb",
  golden_pokeball: "pb_gold",
  berry: "sitrus_berry",
  temp_stat_stage_booster: "x_attack",
  evolution_item: "fire_stone",
  rare_evolution_item: "dawn_stone",
  base_stat_booster: "protein",
  species_stat_booster: "protein",
  rare_species_stat_booster: "calcium",
  attack_type_booster: "charcoal",
  tera_shard: "bug_tera_shard",
  form_change_item: "abomasite",
  rare_form_change_item: "abomasite",
  memory_mushroom: "big_mushroom",
  mint: "mint_atk",
  iv_scanner: "scanner",
  damage_calculator: "scanner",
  voucher: "coupon",
  voucher_plus: "pair_of_tickets",
  voucher_premium: "mystic_ticket",
  er_upgraded_map: "map",
  er_ability_capsule: "ability_capsule",
  er_greater_ability_capsule: "ability_capsule",
  er_greater_move_randomizer: "move_randomizer",
  er_greater_ability_randomizer: "ability_randomizer",
  er_metronome_item: "er_metronome",
  er_omni_gem: "omni_gem",
  er_power_herb: "power_herb",
  er_dex_nav: "dex_nav",
  er_learners_shroom: "learners_shroom",
  er_loaded_dice: "loaded_dice",
  er_chili_sample: "charcoal",
  er_copper_rod: "quick_claw",
  er_rusty_claw: "quick_claw",
  er_spiked_knuckles: "quick_claw",
  er_lucky_heart: "healing_charm",
};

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
  const raw = (bp.icon || "leftovers").trim().toLowerCase();
  return LEGACY_MODIFIER_ICON_ALIASES[raw] ?? raw;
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
  mt.setTier(TIER_MAP[bp.tier]);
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
  skippedRules: number;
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
    skippedRules: 0,
  };
  registerCustomHeldItemDispatcher(applyCustomHeldItemAttrs);
  registerCustomHeldItemAttrProvider(getCustomHeldItemAttrsForPokemon);
  registerCustomItemWaveAdvanceHook(advanceAllCustomItemCharges);
  registerCustomItemSwitchResetHook(handleCustomItemPokemonSwitchOut);
  registerCustomItemBiomeResetHook(resetBiomeScopedCustomItemCharges);
  registerCustomPassiveRunHooks({
    shopCostMultiplier: customShopCostMultiplier,
    eggHatchBonus: customEggHatchBonus,
    mysteryEncounterTargetBonus: customMysteryEncounterTargetBonus,
    trainerExtraRewards: customTrainerExtraRewards,
    recordCatch: customRecordCatch,
    scoutEnemies: customScoutEnemies,
    waveStartTick: customWaveStartTick,
    extraMapRoutes: customExtraMapRoutes,
    notorietyOverstayScale: customNotorietyOverstayScale,
    notorietyLootMultiplier: customNotorietyLootMultiplier,
    trainerMoneyMultiplier: customTrainerMoneyMultiplier,
  });
  if (!catalog || typeof catalog !== "object") {
    return result;
  }

  const registry = modifierTypes as unknown as Record<string, () => ModifierType>;

  const seenModKeys = new Set<string>();
  for (const [key, bp] of Object.entries(catalog)) {
    // `ModifierTier.COMMON` is 0, so test membership rather than truthiness; hasOwn keeps "toString" out.
    if (!bp || typeof bp !== "object" || !bp.name || !Object.hasOwn(TIER_MAP, bp.tier)) {
      result.skippedInvalid++;
      continue;
    }
    const modKey = `ER_CUSTOM_${key.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;
    let attrs: AbAttr[] = [];
    let skippedForItem = 0;
    try {
      if (seenModKeys.has(modKey)) {
        throw new Error(`duplicate item id ${modKey}`);
      }
      const problems = validateCustomItemBlueprint(bp).map(i => `${i.path}: ${i.message}`);
      if (problems.length > 0) {
        throw new Error(problems.join("; "));
      }
      if (bp.kind === "held" || bp.kind === "passive") {
        const compiled = compileItemBattleAttrs(bp, key);
        attrs = compiled.attrs;
        skippedForItem = compiled.skippedRules;
        const hasOtherEffects =
          (bp.passiveEffects?.length ?? 0) > 0 || (bp.instantEffects?.length ?? 0) > 0 || Boolean(bp.studioBlueprint);
        if (skippedForItem > 0 && attrs.length === 0 && !hasOtherEffects) {
          throw new Error("all composition rules failed to compile");
        }
      }
    } catch (err) {
      // One bad editor item must not stop the game from starting.
      console.error(`[custom-items] skipped "${key}": ${err instanceof Error ? err.message : String(err)}`);
      result.skippedInvalid++;
      continue;
    }
    seenModKeys.add(modKey);
    result.skippedRules += skippedForItem;
    if (bp.kind === "held") {
      CUSTOM_HELD_ITEMS.set(key, { blueprint: bp, attrs });
      result.heldRegistered++;
    } else if (bp.kind === "passive") {
      CUSTOM_PASSIVE_ITEMS.set(key, { blueprint: bp, attrs });
      result.passiveRegistered++;
    } else {
      CUSTOM_CONSUMABLE_ITEMS.set(key, bp);
      result.consumableRegistered++;
    }

    registry[modKey] = () => makeModifierTypeForBlueprint(key, bp);
    // Saves resolve types through ModifierData's registry (not `modifierTypes`): without this the
    // custom item and its companion modifiers are dropped on Continue.
    registerModifierDataTypeFactory(modKey, registry[modKey]);
    const tier = TIER_MAP[bp.tier];
    if (!modifierPool[tier]) {
      modifierPool[tier] = [];
    }
    // Remove any stale pool entries for this modKey (e.g. re-init in tests or tier change).
    for (const poolTier of Object.values(TIER_MAP)) {
      const bucket = modifierPool[poolTier];
      if (!bucket) {
        continue;
      }
      for (let i = bucket.length - 1; i >= 0; i--) {
        if (bucket[i]?.modifierType?.id === modKey) {
          bucket.splice(i, 1);
        }
      }
    }
    const weight = Math.max(0, Math.min(1000, Number(bp.weight ?? 8)));
    if (weight > 0) {
      const weighted = new WeightedModifierType(registry[modKey], weight);
      weighted.setTier(tier);
      modifierPool[tier].push(weighted);
    }
    result.registered++;
  }

  return result;
}
