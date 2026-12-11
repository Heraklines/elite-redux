/**
 * Mystery Encounter Studio v1 — Runtime Effects, Variables, Pickers, Battles & Rewards.
 */

import { globalScene } from "#app/global-scene";
import { speciesEggMoves } from "#data/balance/moves/egg-moves";
import { allMoves, modifierTypes } from "#data/data-lists";
import { Egg } from "#data/egg";
import { getErCustomTrainers, resolveErCustomTrainerParty } from "#data/elite-redux/er-custom-trainers";
import { getErStarterDataRootId } from "#data/elite-redux/er-redux-dex-redirect";
import { INTERNAL_MOVE_IDS } from "#data/elite-redux/internal-moves";
import { applyMoveAuraToSide } from "#data/elite-redux/move-studio/move-aura-hook";
import { CustomPokemonData } from "#data/pokemon/pokemon-data";
import { TerrainType } from "#data/terrain";
import { trainerConfigs } from "#data/trainers/trainer-config";
import type { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import type { BiomeId } from "#enums/biome-id";
import { EggTier } from "#enums/egg-type";
import { ModifierTier } from "#enums/modifier-tier";
import type { MoveId } from "#enums/move-id";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import type { Nature } from "#enums/nature";
import { PokeballType } from "#enums/pokeball";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { type BattleStat, Stat } from "#enums/stat";
import type { StatusEffect } from "#enums/status-effect";
import { TrainerType } from "#enums/trainer-type";
import { WeatherType } from "#enums/weather-type";
import { getBiomeKey } from "#field/arena";
import type { MysteryEncounterSpriteConfig } from "#field/mystery-encounter-intro";
import type { PlayerPokemon, Pokemon } from "#field/pokemon";
import {
  AddVoucherModifier,
  ExtraModifierModifier,
  HealShopCostModifier,
  MoneyInterestModifier,
  MoneyMultiplierModifier,
  TempCritBoosterModifier,
  TempExtraModifierModifier,
  TempStatStageBoosterModifier,
} from "#modifiers/modifier";
import type { CustomModifierSettings, PokemonHeldItemModifierType } from "#modifiers/modifier-type";
import { getModifierTypeFuncById, ModifierType } from "#modifiers/modifier-type";
import { PokemonMove } from "#moves/pokemon-move";
import { showEncounterDialogue, showEncounterText } from "#mystery-encounters/encounter-dialogue-utils";
import type { EnemyPartyConfig, EnemyPokemonConfig } from "#mystery-encounters/encounter-phase-utils";
import {
  generateModifierType,
  getRandomEncounterPokemon,
  initBattleWithEnemyConfig,
  selectPokemonForOption,
  setEncounterExp,
  setEncounterRewards,
  updatePlayerMoney,
} from "#mystery-encounters/encounter-phase-utils";
import {
  applyAbilityOverrideToPokemon,
  applyDamageToPokemon,
  applyHealToPokemon,
  getEncounterPokemonLevelForWave,
  getHighestLevelPlayerPokemon,
  getHighestStatTotalPlayerPokemon,
  getLowestLevelPlayerPokemon,
  getRandomPlayerPokemon,
  getRandomSpeciesByStarterCost,
  getSpriteKeysFromSpecies,
  koPlayerPokemon,
} from "#mystery-encounters/encounter-pokemon-utils";
import type { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { VoucherType } from "#system/voucher";
import type { HeldModifierConfig } from "#types/held-modifier-config";
import type { ModifierTypeFunc } from "#types/modifier-types";
import { getBiomeName, randSeedInt } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import type {
  BattleBlueprint,
  CustomEncounterBlueprint,
  DialogueBeat,
  EncounterEffect,
  EnemyMonBlueprint,
  GauntletWaveBlueprint,
  MonTarget,
  PreOptionPicker,
  RewardSurfaceConfig,
} from "./encounter-blueprint";
import { pokemonMatchesFilterGroup } from "./encounter-requirements-compiler";

export interface CustomEncounterRuntimeState {
  vars: Record<string, unknown>;
  pickedPokemon?: PlayerPokemon | undefined;
  secondaryPickedPokemon?: PlayerPokemon | undefined;
  pickedItemKey?: string | undefined;
  pickedMoveIndex?: number | undefined;
  activeBattle?: BattleBlueprint | undefined;
  stashedParty?: PlayerPokemon[] | undefined;
  wasRentalParty?: boolean | undefined;
  gauntletIndex?: number | undefined;
  subChoiceDepth: number;
  selectedOutcomeBattle: boolean;
}

const TIER_TO_MODIFIER_TIER: Record<string, ModifierTier> = {
  COMMON: ModifierTier.COMMON,
  GREAT: ModifierTier.GREAT,
  ULTRA: ModifierTier.ULTRA,
  ROGUE: ModifierTier.ROGUE,
  MASTER: ModifierTier.MASTER,
};

const STAT_KEY_MAP: Record<string, BattleStat> = {
  ATK: Stat.ATK,
  DEF: Stat.DEF,
  SPATK: Stat.SPATK,
  SPDEF: Stat.SPDEF,
  SPD: Stat.SPD,
  ACC: Stat.ACC,
};

export function ensureRuntimeState(encounter: MysteryEncounter): CustomEncounterRuntimeState {
  if (!encounter.misc || typeof encounter.misc !== "object") {
    encounter.misc = {};
  }
  const m = encounter.misc as Partial<CustomEncounterRuntimeState>;
  if (!m.vars) {
    m.vars = {};
  }
  if (typeof m.subChoiceDepth !== "number") {
    m.subChoiceDepth = 0;
  }
  if (typeof m.selectedOutcomeBattle !== "boolean") {
    m.selectedOutcomeBattle = false;
  }
  return m as CustomEncounterRuntimeState;
}

/** Resolves either a standard modifierTypes key OR an Item Studio slug (`custom:slug` or `ER_CUSTOM_*`). */
export function resolveModifierTypeFunc(rawKey: string | undefined): ModifierTypeFunc | null {
  if (!rawKey) {
    return null;
  }
  const registry = modifierTypes as unknown as Record<string, ModifierTypeFunc | undefined>;
  if (registry[rawKey]) {
    return registry[rawKey]!;
  }
  if (rawKey.startsWith("custom:")) {
    const customKey = `ER_CUSTOM_${rawKey
      .slice(7)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")}`;
    if (registry[customKey]) {
      return registry[customKey]!;
    }
  }
  const upperCustom = `ER_CUSTOM_${rawKey.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;
  if (registry[upperCustom]) {
    return registry[upperCustom]!;
  }
  try {
    const byId = getModifierTypeFuncById(rawKey);
    if (byId) {
      return byId;
    }
  } catch {
    // ignore unknown id
  }
  return null;
}

export function getWaveScaledMoney(multiplier = 1, minAmount = 0): number {
  const wave = globalScene.currentBattle?.waveIndex ?? 10;
  const base = globalScene.getWaveMoneyAmount
    ? globalScene.getWaveMoneyAmount(multiplier)
    : Math.round(wave * 150 * multiplier);
  return Math.max(minAmount, Math.round(base));
}

// ---------------------------------------------------------------------------
// 1. onInit Variable Rolling & Built-in Dialogue Tokens
// ---------------------------------------------------------------------------

export function rollEncounterVariables(bp: CustomEncounterBlueprint, encounter: MysteryEncounter): void {
  const state = ensureRuntimeState(encounter);
  const tokens = encounter.dialogueTokens;

  const wave = globalScene.currentBattle?.waveIndex ?? 1;
  const biomeId = globalScene.arena?.biomeId;
  const party = globalScene.getPlayerParty();
  const lead = party.find(p => p.isAllowedInBattle()) ?? party[0];

  tokens.wave = String(wave);
  tokens.biomeName = biomeId == null ? "Wilds" : getBiomeName(biomeId);
  tokens.leadMon = lead?.getNameToRender?.() ?? lead?.name ?? "your Pokémon";
  tokens.playerMoney = globalScene.money.toLocaleString();
  const flags = globalScene.mysteryEncounterSaveData?.runFlags;
  if (flags) {
    for (const [fk, fv] of Object.entries(flags)) {
      tokens[`flag_${fk}`] = String(fv);
    }
  }
  tokens.chosenMon = tokens.leadMon;
  tokens.chosenItem = "Item";
  tokens.chosenMove = "Move";

  for (const v of bp.variables ?? []) {
    switch (v.kind) {
      case "waveMoney": {
        const amt = getWaveScaledMoney(v.multiplier, v.minAmount ?? 0);
        state.vars[v.name] = amt;
        tokens[v.name] = `${amt.toLocaleString()}₽`;
        break;
      }
      case "rolledPokemon": {
        let speciesId: SpeciesId = SpeciesId.PIKACHU;
        if (v.source === "POOL" && v.speciesPool && v.speciesPool.length > 0) {
          speciesId = v.speciesPool[randSeedInt(v.speciesPool.length)] as SpeciesId;
        } else if (v.source === "STARTER_COST") {
          speciesId = getRandomSpeciesByStarterCost([v.minCost ?? 1, v.maxCost ?? 10]) ?? SpeciesId.PIKACHU;
        } else if (v.source === "BIOME") {
          try {
            const mon = getRandomEncounterPokemon({ level: getEncounterPokemonLevelForWave(0) });
            speciesId = mon?.species?.speciesId ?? SpeciesId.PIKACHU;
          } catch {
            speciesId = SpeciesId.PIKACHU;
          }
        } else if (v.source === "TYPE") {
          const types = v.pokemonType == null ? undefined : [v.pokemonType as PokemonType];
          speciesId = getRandomSpeciesByStarterCost([1, 10], undefined, types) ?? SpeciesId.PIKACHU;
        }
        const spObj = getPokemonSpecies(speciesId);
        const isShiny =
          typeof v.shinyChance === "number" && v.shinyChance > 0 && randSeedInt(1000) < v.shinyChance * 1000;
        state.vars[v.name] = { kind: "species", speciesId, isShiny };
        tokens[v.name] = spObj?.name ?? `Pokémon #${speciesId}`;
        break;
      }
      case "rolledItem": {
        let chosenKey = "SUPER_POTION";
        if (v.source === "POOL" && v.itemPool && v.itemPool.length > 0) {
          chosenKey = v.itemPool[randSeedInt(v.itemPool.length)];
        }
        const fn = resolveModifierTypeFunc(chosenKey);
        const generated = fn ? generateModifierType(fn) : null;
        state.vars[v.name] = { kind: "item", itemKey: chosenKey };
        tokens[v.name] = generated?.name ?? chosenKey.replace(/^ER_CUSTOM_/, "").replace(/_/g, " ");
        break;
      }
      case "rolledMove": {
        let moveId: MoveId = 33 as MoveId;
        if (v.source === "POOL" && v.movePool && v.movePool.length > 0) {
          moveId = v.movePool[randSeedInt(v.movePool.length)] as MoveId;
        } else if (v.source === "TYPE" && v.pokemonType != null) {
          const matches = allMoves.filter(
            m => m && m.type === v.pokemonType && m.id > 0 && !INTERNAL_MOVE_IDS.has(m.id),
          );
          if (matches.length > 0) {
            moveId = matches[randSeedInt(matches.length)].id;
          }
        }
        state.vars[v.name] = { kind: "move", moveId };
        tokens[v.name] = allMoves[moveId]?.name ?? `Move #${moveId}`;
        break;
      }
      case "partyMember": {
        let chosen: PlayerPokemon | undefined;
        const excludeFainted = v.excludeFainted ?? true;
        if (v.selector === "LEAD") {
          chosen = party.find(p => (excludeFainted ? !p.isFainted() : true)) ?? party[0];
        } else if (v.selector === "HIGHEST_LEVEL") {
          chosen = getHighestLevelPlayerPokemon(true, !excludeFainted);
        } else if (v.selector === "LOWEST_LEVEL") {
          chosen = getLowestLevelPlayerPokemon(true, !excludeFainted);
        } else if (v.selector === "HIGHEST_BST") {
          chosen = getHighestStatTotalPlayerPokemon(true, !excludeFainted);
        } else {
          chosen = getRandomPlayerPokemon(true, !excludeFainted);
        }
        state.vars[v.name] = { kind: "partyMember", pokemon: chosen };
        tokens[v.name] = chosen?.getNameToRender?.() ?? chosen?.name ?? tokens.leadMon;
        break;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 2. Stage Actors → MysteryEncounterSpriteConfig[]
// ---------------------------------------------------------------------------

function resolveSpeciesFromVarOrId(
  state: CustomEncounterRuntimeState,
  speciesId?: number,
  varRef?: string,
): { speciesId: SpeciesId; isShiny: boolean } {
  if (varRef) {
    const val = state.vars[varRef] as
      | { kind?: string; speciesId?: SpeciesId; isShiny?: boolean; pokemon?: PlayerPokemon }
      | undefined;
    if (val?.kind === "species" && val.speciesId != null) {
      return { speciesId: val.speciesId, isShiny: Boolean(val.isShiny) };
    }
    if (val?.kind === "partyMember" && val.pokemon) {
      return { speciesId: val.pokemon.species.speciesId, isShiny: Boolean(val.pokemon.shiny) };
    }
  }
  return { speciesId: (speciesId ?? SpeciesId.PIKACHU) as SpeciesId, isShiny: false };
}

export function resolveStageSpriteConfigs(
  bp: CustomEncounterBlueprint,
  encounter: MysteryEncounter,
): MysteryEncounterSpriteConfig[] {
  const state = ensureRuntimeState(encounter);
  const out: MysteryEncounterSpriteConfig[] = [];

  for (const actor of bp.stage.actors) {
    const base: Partial<MysteryEncounterSpriteConfig> = {
      x: actor.x ?? 0,
      y: actor.y ?? 0,
      scale: actor.scale ?? 1,
      hasShadow: actor.hasShadow ?? true,
      hidden: actor.hidden ?? false,
      disableAnimation: actor.disableAnimation ?? false,
      repeat: actor.repeat ?? true,
    };
    if (actor.alpha !== undefined) {
      base.alpha = actor.alpha;
    }
    if (actor.tint !== undefined) {
      base.tint = actor.tint;
    }
    if (actor.silhouette) {
      base.tint = 1;
    }

    if (actor.kind === "species") {
      const resolved = resolveSpeciesFromVarOrId(state, actor.speciesId, actor.varRef);
      const isShiny = actor.isShiny ?? resolved.isShiny;
      let spriteData: { spriteKey: string; fileRoot: string } | null = null;
      try {
        spriteData = getSpriteKeysFromSpecies(
          resolved.speciesId,
          false,
          actor.formIndex ?? 0,
          isShiny,
          actor.variant ?? 0,
        );
      } catch {
        spriteData = null;
      }
      out.push({
        ...base,
        spriteKey: spriteData?.spriteKey ?? String(resolved.speciesId),
        fileRoot: spriteData?.fileRoot ?? "pokemon",
        species: resolved.speciesId,
        formIndex: actor.formIndex ?? 0,
        isPokemon: true,
        isShiny,
        variant: actor.variant ?? 0,
      } as MysteryEncounterSpriteConfig);
    } else if (actor.kind === "trainer") {
      const cfg = trainerConfigs[actor.trainerType as TrainerType] ?? trainerConfigs[TrainerType.BACKPACKER];
      const spriteKey = cfg?.getSpriteKey(actor.female ?? false, false) ?? "backpacker_m";
      out.push({
        ...base,
        spriteKey,
        fileRoot: "trainer",
      } as MysteryEncounterSpriteConfig);
    } else if (actor.kind === "customTrainer") {
      const ct = getErCustomTrainers().find(t => t.key === actor.customTrainerKey);
      let spriteKey = "backpacker_m";
      if (ct) {
        if (ct.trainerSpriteKey) {
          spriteKey = `${ct.trainerSpriteKey}${ct.trainerSpriteGenders ? `_${ct.gender === "f" ? "f" : "m"}` : ""}`;
        } else {
          const cfg = trainerConfigs[ct.trainerType as TrainerType];
          spriteKey = cfg?.getSpriteKey(ct.gender === "f", false) ?? spriteKey;
        }
      }
      out.push({
        ...base,
        spriteKey,
        fileRoot: "trainer",
      } as MysteryEncounterSpriteConfig);
    } else if (actor.kind === "item") {
      let itemKey = actor.itemKey;
      if (!itemKey && actor.varRef) {
        const val = state.vars[actor.varRef] as { itemKey?: string } | undefined;
        itemKey = val?.itemKey;
      }
      const fn = resolveModifierTypeFunc(itemKey);
      const generated = fn ? generateModifierType(fn) : null;
      out.push({
        ...base,
        spriteKey: generated?.iconImage ?? itemKey ?? "pb",
        fileRoot: "items",
        isItem: true,
      } as MysteryEncounterSpriteConfig);
    } else if (actor.kind === "customSprite") {
      out.push({
        ...base,
        spriteKey: actor.spriteKey,
        fileRoot: actor.fileRoot ?? "mystery-encounters",
      } as MysteryEncounterSpriteConfig);
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// 3. Dialogue Playback
// ---------------------------------------------------------------------------

export async function playDialogueBeats(beats: DialogueBeat[] | undefined): Promise<void> {
  if (!beats || beats.length === 0) {
    return;
  }
  for (const beat of beats) {
    if (!beat.text) {
      continue;
    }
    if (beat.speaker?.trim()) {
      await showEncounterDialogue(beat.text, beat.speaker);
    } else {
      await showEncounterText(beat.text);
    }
  }
}

// ---------------------------------------------------------------------------
// 4. Pre-Option Picker (Cancellable)
// ---------------------------------------------------------------------------

export async function runPreOptionPicker(
  picker: PreOptionPicker | undefined,
  encounter: MysteryEncounter,
  isSecondary = false,
): Promise<boolean> {
  if (!picker || picker.kind === "NONE") {
    return true;
  }
  const state = ensureRuntimeState(encounter);

  if (picker.kind === "PAY_MONEY") {
    const rawVar = picker.varRef ? state.vars[picker.varRef] : undefined;
    const cost = typeof rawVar === "number" ? rawVar : (picker.amount ?? 0);
    if (globalScene.money < cost) {
      await showEncounterText("You don't have enough money!");
      return false;
    }
    if (cost > 0) {
      updatePlayerMoney(-cost, true, true);
      encounter.dialogueTokens.playerMoney = globalScene.money.toLocaleString();
    }
    return true;
  }

  if (picker.kind === "PICK_PARTY_MON") {
    const includeFainted = picker.includeFainted ?? false;
    const filterFn = (pokemon: PlayerPokemon): string | null => {
      if (!includeFainted && pokemon.isFainted()) {
        return "Fainted Pokémon cannot be chosen.";
      }
      if (picker.filter && !pokemonMatchesFilterGroup(pokemon, picker.filter)) {
        return "This Pokémon does not meet the requirement.";
      }
      return null;
    };
    const wrappedFilter = (pokemon: PlayerPokemon): string | null => {
      if (isSecondary && state.pickedPokemon && pokemon === state.pickedPokemon) {
        return "Choose a different Pokémon.";
      }
      return filterFn(pokemon);
    };
    return selectPokemonForOption(
      pokemon => {
        if (isSecondary) {
          state.secondaryPickedPokemon = pokemon;
          encounter.dialogueTokens.chosenMon2 = pokemon.getNameToRender?.() ?? pokemon.name;
        } else {
          state.pickedPokemon = pokemon;
          encounter.dialogueTokens.chosenMon = pokemon.getNameToRender?.() ?? pokemon.name;
        }
      },
      undefined,
      wrappedFilter,
    );
  }

  if (picker.kind === "PICK_HELD_ITEM") {
    const allowedSet =
      picker.itemKeys && picker.itemKeys.length > 0
        ? new Set(
            picker.itemKeys.map(k =>
              k.startsWith("custom:")
                ? `ER_CUSTOM_${k
                    .slice(7)
                    .toUpperCase()
                    .replace(/[^A-Z0-9]+/g, "_")}`
                : k,
            ),
          )
        : null;
    return selectPokemonForOption(
      pokemon => {
        state.pickedPokemon = pokemon;
        encounter.dialogueTokens.chosenMon = pokemon.getNameToRender?.() ?? pokemon.name;
        const held = pokemon.getHeldItems().filter(m => !allowedSet || allowedSet.has(m.type.id));
        if (held.length > 0) {
          state.pickedItemKey = held[0].type.id;
          encounter.dialogueTokens.chosenItem = held[0].type.name;
        }
      },
      undefined,
      pokemon => {
        const held = pokemon.getHeldItems().filter(m => !allowedSet || allowedSet.has(m.type.id));
        return held.length > 0 ? null : "No eligible held item.";
      },
    );
  }

  if (picker.kind === "PICK_MOVE") {
    return selectPokemonForOption(
      pokemon => {
        state.pickedPokemon = pokemon;
        encounter.dialogueTokens.chosenMon = pokemon.getNameToRender?.() ?? pokemon.name;
        if (pokemon.moveset.length > 0) {
          state.pickedMoveIndex = 0;
          encounter.dialogueTokens.chosenMove = pokemon.moveset[0].getName();
        }
      },
      undefined,
      pokemon => (pokemon.moveset.length > 0 ? null : "No moves available."),
    );
  }

  return true;
}

// ---------------------------------------------------------------------------
// 5. Deterministic Effects Executor
// ---------------------------------------------------------------------------

function resolveTargetMons(
  target: MonTarget,
  varRef: string | undefined,
  encounter: MysteryEncounter,
): PlayerPokemon[] {
  const state = ensureRuntimeState(encounter);
  const party = globalScene.getPlayerParty();
  if (party.length === 0) {
    return [];
  }

  switch (target) {
    case "ALL_PARTY":
      return [...party];
    case "PICKED":
      return state.pickedPokemon ? [state.pickedPokemon] : [party[0]];
    case "LEAD":
      return [party.find(p => !p.isFainted()) ?? party[0]];
    case "HIGHEST_LEVEL": {
      const m = getHighestLevelPlayerPokemon(true, false);
      return m ? [m] : [party[0]];
    }
    case "LOWEST_LEVEL": {
      const m = getLowestLevelPlayerPokemon(true, false);
      return m ? [m] : [party[0]];
    }
    case "RANDOM": {
      const m = getRandomPlayerPokemon(true, false);
      return m ? [m] : [party[0]];
    }
    case "VAR": {
      const entry = varRef ? (state.vars[varRef] as { pokemon?: PlayerPokemon } | undefined) : undefined;
      return entry?.pokemon ? [entry.pokemon] : [party[0]];
    }
  }
}

export async function executeEffects(
  effects: EncounterEffect[] | undefined,
  encounter: MysteryEncounter,
): Promise<void> {
  if (!effects || effects.length === 0) {
    return;
  }
  const state = ensureRuntimeState(encounter);

  for (const fx of effects) {
    switch (fx.kind) {
      case "giveMoney": {
        const raw = fx.varRef ? state.vars[fx.varRef] : undefined;
        const amt =
          typeof raw === "number" ? raw : fx.waveMultiplier ? getWaveScaledMoney(fx.waveMultiplier) : (fx.amount ?? 0);
        if (amt > 0) {
          updatePlayerMoney(amt, true, true);
          encounter.dialogueTokens.playerMoney = globalScene.money.toLocaleString();
        }
        break;
      }
      case "takeMoney": {
        const raw = fx.varRef ? state.vars[fx.varRef] : undefined;
        const amt =
          typeof raw === "number" ? raw : fx.waveMultiplier ? getWaveScaledMoney(fx.waveMultiplier) : (fx.amount ?? 0);
        const deduct = Math.min(globalScene.money, Math.max(0, amt));
        if (deduct > 0) {
          updatePlayerMoney(-deduct, true, true);
          encounter.dialogueTokens.playerMoney = globalScene.money.toLocaleString();
        }
        break;
      }
      case "healParty": {
        for (const p of globalScene.getPlayerParty()) {
          if (p.isFainted() && !fx.reviveFainted) {
            continue;
          }
          if (p.isFainted() && fx.reviveFainted) {
            p.hp = Math.max(1, Math.floor((p.getMaxHp() * fx.percent) / 100));
            p.resetStatus(true, false, false);
          } else {
            applyHealToPokemon(p, Math.max(1, Math.floor((p.getMaxHp() * fx.percent) / 100)));
            if (fx.cureStatus) {
              p.resetStatus(true, false, false);
            }
          }
        }
        break;
      }
      case "damageParty": {
        for (const p of globalScene.getPlayerParty()) {
          if (p.isFainted()) {
            continue;
          }
          const dmg = Math.max(1, Math.floor((p.getMaxHp() * fx.percent) / 100));
          if (!fx.canFaint && p.hp - dmg <= 0) {
            applyDamageToPokemon(p, Math.max(0, p.hp - 1));
          } else if (p.hp - dmg <= 0) {
            koPlayerPokemon(p);
          } else {
            applyDamageToPokemon(p, dmg);
          }
        }
        break;
      }
      case "healTarget": {
        for (const p of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          if (p.isFainted() && fx.revive) {
            p.hp = Math.max(1, Math.floor((p.getMaxHp() * fx.percent) / 100));
            p.resetStatus(true, false, false);
          } else if (!p.isFainted()) {
            applyHealToPokemon(p, Math.max(1, Math.floor((p.getMaxHp() * fx.percent) / 100)));
            if (fx.cureStatus) {
              p.resetStatus(true, false, false);
            }
          }
        }
        break;
      }
      case "damageTarget": {
        for (const p of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          if (p.isFainted()) {
            continue;
          }
          const dmg = Math.max(1, Math.floor((p.getMaxHp() * fx.percent) / 100));
          if (!fx.canFaint && p.hp - dmg <= 0) {
            applyDamageToPokemon(p, Math.max(0, p.hp - 1));
          } else if (p.hp - dmg <= 0) {
            koPlayerPokemon(p);
          } else {
            applyDamageToPokemon(p, dmg);
          }
        }
        break;
      }
      case "inflictStatus": {
        for (const p of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          if (!p.isFainted()) {
            p.trySetStatus(fx.status as StatusEffect);
          }
        }
        break;
      }
      case "cureStatus": {
        for (const p of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          p.resetStatus(true, false, false);
        }
        break;
      }
      case "grantExp": {
        const mons = resolveTargetMons(fx.target, fx.varRef, encounter);
        if (mons.length > 0) {
          setEncounterExp(
            mons.map(m => m.id),
            fx.baseExp,
          );
        }
        break;
      }
      case "grantLevels": {
        for (const p of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          const cap = globalScene.getMaxExpLevel(true);
          const next = Math.min(cap, p.level + Math.max(1, fx.levels));
          if (next > p.level) {
            p.level = next;
            p.calculateStats();
          }
        }
        break;
      }
      case "changeFriendship": {
        for (const p of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          p.addFriendship(fx.delta);
        }
        break;
      }
      case "changeNature": {
        for (const p of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          p.customPokemonData.nature = fx.nature as Nature;
          p.calculateStats();
        }
        break;
      }
      case "boostIVs": {
        for (const p of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          if (typeof fx.stat === "number" && fx.stat >= 0 && fx.stat < 6) {
            p.ivs[fx.stat] = Math.min(31, (p.ivs[fx.stat] ?? 0) + fx.amount);
          } else {
            for (let i = 0; i < 6; i++) {
              p.ivs[i] = Math.min(31, (p.ivs[i] ?? 0) + fx.amount);
            }
          }
          p.calculateStats();
        }
        break;
      }
      case "teachMove": {
        const varEntry = fx.moveVarRef ? (state.vars[fx.moveVarRef] as { moveId?: MoveId } | undefined) : undefined;
        const moveId = (varEntry?.moveId ?? fx.moveId) as MoveId | undefined;
        if (moveId != null) {
          for (const p of resolveTargetMons(fx.target, fx.varRef, encounter)) {
            if (!p.moveset.some(m => m.moveId === moveId)) {
              const maxMoves = p.getMaxMoveCount ? p.getMaxMoveCount() : 4;
              if (p.moveset.length < maxMoves) {
                p.setMove(p.moveset.length, moveId);
              } else {
                const slot = state.pickedMoveIndex ?? 0;
                p.setMove(Math.min(slot, p.moveset.length - 1), moveId);
              }
            }
          }
        }
        break;
      }
      case "grantAbility": {
        for (const p of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          if (fx.slot === "UNLOCK_ALL_INNATES") {
            p.customPokemonData.erInnateShrineUnlocked = true;
          } else if (fx.slot === "PRIMARY") {
            applyAbilityOverrideToPokemon(p, fx.abilityId as AbilityId);
          } else {
            const slotIdx = fx.slot === "INNATE_1" ? 1 : fx.slot === "INNATE_2" ? 2 : 3;
            if (slotIdx === 1) {
              p.customPokemonData.passive = fx.abilityId as AbilityId;
            }
            if (slotIdx === 2) {
              p.customPokemonData.passive2 = fx.abilityId as AbilityId;
            }
            if (slotIdx === 3) {
              p.customPokemonData.passive3 = fx.abilityId as AbilityId;
            }
            if (p.usesFormDerivedAbilities()) {
              p.customPokemonData.abilityOverridesForm = true;
            }
            const unlocked = p.customPokemonData.erRunUnlockedAbilitySlots ?? [];
            if (!unlocked.includes(slotIdx)) {
              p.customPokemonData.erRunUnlockedAbilitySlots = [...unlocked, slotIdx];
            }
          }
        }
        break;
      }
      case "giveHeldItem": {
        const varEntry = fx.itemVarRef ? (state.vars[fx.itemVarRef] as { itemKey?: string } | undefined) : undefined;
        const key = varEntry?.itemKey ?? fx.itemKey;
        const fn = resolveModifierTypeFunc(key);
        if (fn) {
          const count = Math.max(1, fx.count ?? 1);
          for (const p of resolveTargetMons(fx.target, fx.varRef, encounter)) {
            for (let i = 0; i < count; i++) {
              const modType = generateModifierType(fn);
              const mod = modType?.newModifier(p);
              if (mod) {
                globalScene.addModifier(mod, true, false, false, true);
              }
            }
          }
        }
        break;
      }
      case "removeHeldItem": {
        for (const p of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          const held = p.getHeldItems();
          const match = fx.itemKey
            ? held.find(m => m.type.id === fx.itemKey)
            : state.pickedItemKey
              ? (held.find(m => m.type.id === state.pickedItemKey) ?? held[0])
              : held[0];
          if (match) {
            globalScene.removeModifier(match);
          }
        }
        break;
      }
      case "transmuteHeldItem": {
        const varEntry = fx.itemVarRef ? (state.vars[fx.itemVarRef] as { itemKey?: string } | undefined) : undefined;
        const newKey = varEntry?.itemKey ?? fx.newItemKey;
        const fn = resolveModifierTypeFunc(newKey);
        for (const p of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          const held = p.getHeldItems();
          const targetMod = state.pickedItemKey
            ? (held.find(m => m.type.id === state.pickedItemKey) ?? held[0])
            : held[0];
          if (targetMod) {
            globalScene.removeModifier(targetMod);
          }
          if (fn) {
            const modType = generateModifierType(fn);
            const mod = modType?.newModifier(p);
            if (mod) {
              globalScene.addModifier(mod, true, false, false, true);
            }
          }
        }
        break;
      }
      case "givePersistentModifier": {
        const varEntry = fx.itemVarRef ? (state.vars[fx.itemVarRef] as { itemKey?: string } | undefined) : undefined;
        const key = varEntry?.itemKey ?? fx.modifierKey;
        const fn = resolveModifierTypeFunc(key);
        if (fn) {
          const count = Math.max(1, fx.count ?? 1);
          for (let i = 0; i < count; i++) {
            const modType = generateModifierType(fn);
            const mod = modType?.newModifier();
            if (mod) {
              globalScene.addModifier(mod, false, false, false, true);
            }
          }
        }
        break;
      }
      case "addPokemonToParty": {
        const resolved = resolveSpeciesFromVarOrId(state, fx.speciesId, fx.varRef);
        const species = getPokemonSpecies(resolved.speciesId);
        if (species) {
          const level = getEncounterPokemonLevelForWave(fx.levelOffset ?? 0);
          const isShiny = fx.shiny ?? resolved.isShiny;
          const newMon = globalScene.addPlayerPokemon(species, level, undefined, fx.formIndex ?? 0, undefined, isShiny);
          if (fx.abilityId != null) {
            applyAbilityOverrideToPokemon(newMon, fx.abilityId as AbilityId);
          }
          if (fx.moveIds && fx.moveIds.length > 0) {
            newMon.moveset = fx.moveIds.slice(0, 4).map(id => new PokemonMove(id as MoveId));
          }
          const party = globalScene.getPlayerParty();
          if (party.length < 6) {
            party.push(newMon);
            if (fx.heldItemKey) {
              const fn = resolveModifierTypeFunc(fx.heldItemKey);
              const mod = fn ? generateModifierType(fn)?.newModifier(newMon) : null;
              if (mod) {
                globalScene.addModifier(mod, true, false, false, true);
              }
            }
          }
        }
        break;
      }
      case "removePickedPokemon": {
        const party = globalScene.getPlayerParty();
        if (state.pickedPokemon && party.length > 1) {
          const idx = party.indexOf(state.pickedPokemon);
          if (idx >= 0) {
            globalScene.removePokemonFromPlayerParty(party[idx]);
          }
        }
        break;
      }
      case "queueEncounter": {
        const slugKey = fx.encounterSlug
          ? `ER_CUSTOM_${fx.encounterSlug.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`
          : null;
        const slugId = slugKey
          ? ((MysteryEncounterType as unknown as Record<string, number | undefined>)[slugKey] as
              | MysteryEncounterType
              | undefined)
          : undefined;
        const resolvedId = slugId ?? (fx.encounterId as MysteryEncounterType | undefined);
        if (resolvedId != null && Number.isFinite(resolvedId)) {
          globalScene.mysteryEncounterSaveData.queuedEncounters.push({
            type: resolvedId,
            spawnPercent: Math.max(1, Math.min(100, fx.spawnPercent)),
          });
        }
        break;
      }
      case "warpNextBiome": {
        const nextBiome = fx.biomeId as BiomeId;
        globalScene.newArena(nextBiome);
        const biomeKey = getBiomeKey(nextBiome);
        if (globalScene.arenaBg && biomeKey) {
          try {
            globalScene.arenaBg.setTexture(`${biomeKey}_bg`);
          } catch {
            // ignore if texture not yet loaded
          }
        }
        break;
      }
      case "showMessage": {
        if (fx.speaker?.trim()) {
          await showEncounterDialogue(fx.text, fx.speaker);
        } else {
          await showEncounterText(fx.text);
        }
        break;
      }
      case "setRunFlag": {
        if (globalScene.mysteryEncounterSaveData) {
          globalScene.mysteryEncounterSaveData.runFlags = globalScene.mysteryEncounterSaveData.runFlags ?? {};
          globalScene.mysteryEncounterSaveData.runFlags[fx.key] = fx.value;
          encounter.dialogueTokens[`flag_${fx.key}`] = String(fx.value);
        }
        break;
      }
      case "incRunCounter": {
        if (globalScene.mysteryEncounterSaveData) {
          globalScene.mysteryEncounterSaveData.runFlags = globalScene.mysteryEncounterSaveData.runFlags ?? {};
          const prev = Number(globalScene.mysteryEncounterSaveData.runFlags[fx.key] ?? 0);
          const next = (Number.isFinite(prev) ? prev : 0) + Number(fx.delta ?? 1);
          globalScene.mysteryEncounterSaveData.runFlags[fx.key] = next;
          encounter.dialogueTokens[`flag_${fx.key}`] = String(next);
        }
        break;
      }
      case "giveVoucher": {
        const vType =
          fx.voucherType === "PREMIUM"
            ? VoucherType.PREMIUM
            : fx.voucherType === "PLUS"
              ? VoucherType.PLUS
              : VoucherType.REGULAR;
        const amt = Math.max(1, Math.min(5, Math.round(Number(fx.amount ?? 1))));
        const mt = new ModifierType("ER_ENCOUNTER_VOUCHER", "Egg Voucher", () => "voucher", ModifierTier.ROGUE);
        new AddVoucherModifier(mt, vType, amt).apply();
        break;
      }
      case "giveEgg": {
        const eggTierMap: Record<string, EggTier> = {
          COMMON: EggTier.COMMON,
          RARE: EggTier.RARE,
          EPIC: EggTier.EPIC,
          LEGENDARY: EggTier.LEGENDARY,
          MANAPHY: EggTier.MANAPHY,
        };
        const tier = eggTierMap[fx.tier] ?? EggTier.COMMON;
        const count = Math.max(1, Math.min(3, Math.round(Number(fx.count ?? 1))));
        for (let i = 0; i < count; i++) {
          try {
            const egg = new Egg({ tier, pulled: false });
            egg.addEggToGameDataOnce();
          } catch {
            // Skip gracefully in headless tests without full gameData
          }
        }
        break;
      }
      case "givePokeballs": {
        const bt =
          (PokeballType as unknown as Record<string, PokeballType | undefined>)[fx.ballType] ?? PokeballType.ULTRA_BALL;
        const amt = Math.max(1, Math.min(25, Math.round(Number(fx.amount ?? 5))));
        if (globalScene.pokeballCounts) {
          globalScene.pokeballCounts[bt] = (globalScene.pokeballCounts[bt] || 0) + amt;
        }
        break;
      }
      case "changeTeraType": {
        for (const mon of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          mon.teraType = fx.teraType as PokemonType;
          mon.updateInfo?.();
        }
        break;
      }
      case "addBonusType": {
        const added = fx.pokemonType as PokemonType;
        for (const mon of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          if (mon.customPokemonData) {
            const types = mon.customPokemonData.types;
            while (types.length < 2) {
              types.push(PokemonType.UNKNOWN);
            }
            if (!types.slice(2).includes(added)) {
              types.push(added);
            }
          }
          if (mon.summonData) {
            mon.summonData.addedType = added;
          }
          mon.updateInfo?.();
        }
        break;
      }
      case "upgradeShiny": {
        for (const mon of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          mon.shiny = true;
          if (fx.variant !== undefined) {
            mon.variant = fx.variant;
          }
          mon.updateInfo?.();
        }
        break;
      }
      case "tempBattleBoost": {
        const waves = Math.max(1, Math.min(20, Math.round(Number(fx.waves ?? 5))));
        const stages = Math.max(1, Math.min(6, Math.round(Number(fx.stages ?? 1))));
        if (fx.stat === "CRIT") {
          const mt = generateModifierType(modifierTypes.DIRE_HIT);
          if (mt) {
            globalScene.addModifier?.(
              new TempCritBoosterModifier(mt, waves, Math.min(3, stages)),
              true,
              false,
              false,
              true,
            );
          }
        } else {
          const st = STAT_KEY_MAP[fx.stat] ?? Stat.ATK;
          const mt = generateModifierType(modifierTypes.TEMP_STAT_STAGE_BOOSTER, [st]);
          if (mt) {
            globalScene.addModifier?.(
              new TempStatStageBoosterModifier(mt, st, waves, waves, stages),
              true,
              false,
              false,
              true,
            );
          }
        }
        break;
      }
      case "applyRunAura": {
        if (Array.isArray(fx.rules) && fx.rules.length > 0) {
          const side = fx.target === "field" ? "field" : "player";
          applyMoveAuraToSide(side, {
            id: `enc_aura_${fx.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
            name: fx.name,
            target: side === "field" ? "field" : "user-side",
            duration: "rest-of-battle",
            trigger: "before-use",
            rules: fx.rules,
          });
        }
        break;
      }
      case "modifyShop": {
        const extra = Math.max(0, Math.min(3, Math.round(Number(fx.extraSlots ?? 0))));
        if (extra > 0) {
          if (fx.waves && fx.waves > 0) {
            const w = Math.max(1, Math.min(25, Math.round(Number(fx.waves))));
            const mt = generateModifierType(modifierTypes.SILVER_POKEBALL);
            if (mt) {
              globalScene.addModifier?.(new TempExtraModifierModifier(mt, w, w, extra), true, false, false, true);
            }
          } else {
            const mt = generateModifierType(modifierTypes.GOLDEN_POKEBALL);
            if (mt) {
              globalScene.addModifier?.(new ExtraModifierModifier(mt, extra), true, false, false, true);
            }
          }
        }
        if (fx.healDiscount) {
          const fn = resolveModifierTypeFunc("HEALING_CHARM");
          const mt = fn ? generateModifierType(fn, [0.8]) : null;
          if (mt) {
            globalScene.addModifier?.(new HealShopCostModifier(mt, 0.8), true, false, false, true);
          }
        }
        if (fx.moneyInterest) {
          const fn = resolveModifierTypeFunc("COIN_CASE");
          const mt = fn ? generateModifierType(fn) : null;
          if (mt) {
            globalScene.addModifier?.(new MoneyInterestModifier(mt, 1), true, false, false, true);
          }
        }
        if (fx.moneyMultiplier) {
          const mt = generateModifierType(modifierTypes.AMULET_COIN);
          if (mt) {
            globalScene.addModifier?.(new MoneyMultiplierModifier(mt, 1), true, false, false, true);
          }
        }
        break;
      }
      case "grantRandomEggMove": {
        const eggTable = speciesEggMoves as unknown as Record<number, MoveId[] | undefined>;
        for (const mon of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          const rootId =
            (mon.species as unknown as { getRootSpeciesId?: () => number }).getRootSpeciesId?.()
            ?? mon.species.speciesId;
          const pool = (eggTable[rootId] ?? eggTable[mon.species.speciesId] ?? []).filter(
            id => id && !mon.moveset.some(m => m.moveId === id),
          );
          if (pool.length > 0) {
            let pickIdx = 0;
            try {
              pickIdx = randSeedInt(pool.length);
            } catch {
              pickIdx = 0;
            }
            const pickedMove = pool[pickIdx];
            if (mon.moveset.length < 4) {
              mon.moveset.push(new PokemonMove(pickedMove));
            } else {
              mon.moveset[mon.moveset.length - 1] = new PokemonMove(pickedMove);
            }
            mon.updateInfo?.();
          }
        }
        break;
      }
      case "grantKeyItem": {
        const fn = resolveModifierTypeFunc(fx.itemKey);
        const mt = fn ? generateModifierType(fn) : null;
        if (mt) {
          const mod = mt.newModifier();
          if (mod) {
            globalScene.addModifier?.(mod, true, false, false, true);
          }
        }
        break;
      }
      case "tradePokemon": {
        const party = globalScene.getPlayerParty();
        const targetMon = state.pickedPokemon && party.includes(state.pickedPokemon) ? state.pickedPokemon : party[0];
        const idx = targetMon ? party.indexOf(targetMon) : -1;
        if (idx >= 0 && typeof globalScene.addPlayerPokemon === "function") {
          const resolved = resolveSpeciesFromVarOrId(state, fx.speciesId, fx.varRef);
          const species = getPokemonSpecies(resolved.speciesId);
          const lvl = Math.max(1, (targetMon.level ?? getEncounterPokemonLevelForWave(0)) + (fx.levelOffset ?? 0));
          const replacement = globalScene.addPlayerPokemon(species, lvl, 0, 0);
          if (replacement) {
            if (fx.shiny ?? resolved.isShiny) {
              replacement.shiny = true;
            }
            if (fx.moveIds && fx.moveIds.length > 0) {
              replacement.moveset = fx.moveIds.slice(0, 4).map(id => new PokemonMove(id as MoveId));
            }
            if (fx.boostIvs && fx.boostIvs > 0 && Array.isArray(replacement.ivs)) {
              replacement.ivs = replacement.ivs.map(iv => Math.min(31, iv + fx.boostIvs!));
            }
            party.splice(idx, 1, replacement);
            replacement.calculateStats?.();
            replacement.updateInfo?.();
          }
        }
        break;
      }
      case "grantStarterCandy": {
        const count = Math.max(1, Math.min(25, Math.round(Number(fx.amount ?? 2))));
        for (const mon of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          const rootId = getErStarterDataRootId(mon.species, mon.getFormKey());
          globalScene.gameData?.addStarterCandy?.(rootId, count);
        }
        break;
      }
      case "restorePP": {
        const pct = Math.max(1, Math.min(100, Math.round(Number(fx.percent ?? 100))));
        for (const mon of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          for (const mv of mon.moveset ?? []) {
            if (pct >= 100) {
              mv.ppUsed = 0;
            } else {
              const maxPp = mv.getMovePp?.() ?? 10;
              mv.ppUsed = Math.max(0, (mv.ppUsed ?? 0) - Math.max(1, Math.ceil((maxPp * pct) / 100)));
            }
          }
          mon.updateInfo?.();
        }
        break;
      }
      case "grantVitamin": {
        const VIT_MAP: Record<string, Stat> = {
          HP: Stat.HP,
          ATK: Stat.ATK,
          DEF: Stat.DEF,
          SPATK: Stat.SPATK,
          SPDEF: Stat.SPDEF,
          SPD: Stat.SPD,
        };
        const st = VIT_MAP[fx.stat] ?? Stat.ATK;
        const count = Math.max(1, Math.min(10, Math.round(Number(fx.count ?? 1))));
        for (const mon of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          const mt = generateModifierType(modifierTypes.BASE_STAT_BOOSTER, [st]);
          if (mt) {
            for (let c = 0; c < count; c++) {
              const mod = mt.newModifier(mon);
              if (mod) {
                globalScene.addModifier?.(mod, true, false, false, true);
              }
            }
          }
        }
        break;
      }
      case "replaceTypes": {
        for (const mon of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          if (!mon.customPokemonData) {
            mon.customPokemonData = new CustomPokemonData();
          }
          mon.customPokemonData.types = [
            fx.type1 as PokemonType,
            fx.type2 === undefined ? PokemonType.UNKNOWN : (fx.type2 as PokemonType),
          ];
          mon.updateInfo?.();
        }
        break;
      }
      case "shuffleParty": {
        const living = globalScene.getPlayerParty().filter(p => p && !p.isFainted());
        if (living.length >= 2) {
          if (fx.mode === "ABILITIES") {
            const origAbilities = living.map(p => p.getAbility?.()?.id ?? p.customPokemonData?.ability ?? 0);
            for (let i = 0; i < living.length; i++) {
              const nextAb = origAbilities[(i + 1) % living.length];
              if (nextAb > 0) {
                applyAbilityOverrideToPokemon(living[i], nextAb as AbilityId);
              }
            }
          } else {
            const origTypes = living.map(p => [
              ...(p.getTypes?.(false, false, true) ?? [p.species.type1, p.species.type2 ?? PokemonType.UNKNOWN]),
            ]);
            for (let i = 0; i < living.length; i++) {
              const nextT = origTypes[(i + 1) % living.length];
              if (!living[i].customPokemonData) {
                living[i].customPokemonData = new CustomPokemonData();
              }
              living[i].customPokemonData.types = [nextT[0] ?? PokemonType.NORMAL, nextT[1] ?? PokemonType.UNKNOWN];
              living[i].updateInfo?.();
            }
          }
        }
        break;
      }
      case "randomizeParty": {
        const party = globalScene.getPlayerParty();
        const boost = Math.max(0, Math.min(200, Math.round(Number(fx.minBstBoost ?? 40))));
        if (typeof globalScene.addPlayerPokemon === "function") {
          for (let i = 0; i < party.length; i++) {
            const orig = party[i];
            if (!orig || orig.isFainted()) {
              continue;
            }
            const origBst = orig.species?.baseTotal ?? 400;
            const targetCost = Math.min(9, Math.max(2, Math.round((origBst + boost) / 80)));
            let newSp = orig.species;
            try {
              const rolled = getRandomSpeciesByStarterCost(Math.max(1, targetCost - 1), Math.min(10, targetCost + 2));
              if (rolled) {
                newSp = rolled;
              }
            } catch {
              // fallback if RNG unseeded in test
            }
            const nextMon = globalScene.addPlayerPokemon(newSp, orig.level ?? getEncounterPokemonLevelForWave(0), 0, 0);
            if (nextMon) {
              if (orig.shiny) {
                nextMon.shiny = true;
                nextMon.variant = orig.variant;
              }
              party.splice(i, 1, nextMon);
              nextMon.calculateStats?.();
              nextMon.updateInfo?.();
            }
          }
        }
        break;
      }
      case "clonePartyMon": {
        const party = globalScene.getPlayerParty();
        const src = resolveTargetMons(fx.target, fx.varRef, encounter)[0];
        if (src && party.length < 6 && typeof globalScene.addPlayerPokemon === "function") {
          const cloneMon = globalScene.addPlayerPokemon(
            src.species,
            src.level ?? 10,
            src.abilityIndex ?? 0,
            src.formIndex ?? 0,
          );
          if (cloneMon) {
            cloneMon.shiny = src.shiny;
            cloneMon.variant = src.variant;
            cloneMon.teraType = src.teraType;
            if (Array.isArray(src.ivs)) {
              cloneMon.ivs = [...src.ivs];
            }
            if (Array.isArray(src.moveset) && src.moveset.length > 0) {
              cloneMon.moveset = src.moveset.map(m => new PokemonMove(m.moveId));
            }
            party.push(cloneMon);
            cloneMon.calculateStats?.();
            cloneMon.updateInfo?.();
          }
        }
        break;
      }
      case "fusePickedMons": {
        const party = globalScene.getPlayerParty();
        const first =
          state.pickedPokemon && party.includes(state.pickedPokemon) && !state.pickedPokemon.isFusion?.()
            ? state.pickedPokemon
            : party.find(p => p && !p.isFainted() && !p.isFusion?.());
        const second =
          state.secondaryPickedPokemon
          && party.includes(state.secondaryPickedPokemon)
          && state.secondaryPickedPokemon !== first
          && !state.secondaryPickedPokemon.isFusion?.()
            ? state.secondaryPickedPokemon
            : party.find(p => p && p !== first && !p.isFainted() && !p.isFusion?.());
        if (first && second && typeof first.fuse === "function") {
          first.fuse(second);
        }
        break;
      }
      case "unfuseMon": {
        for (const mon of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          if (mon.isFusion?.() && typeof mon.unfuse === "function") {
            await mon.unfuse();
          }
        }
        break;
      }
      case "forceFormChange": {
        for (const mon of resolveTargetMons(fx.target, fx.varRef, encounter)) {
          const forms = mon.species?.forms ?? [];
          if (forms.length > 1) {
            const nextIdx =
              fx.formIndex != null && fx.formIndex >= 0 && fx.formIndex < forms.length
                ? fx.formIndex
                : ((mon.formIndex ?? 0) + 1) % forms.length;
            mon.formIndex = nextIdx;
            mon.calculateStats?.();
            mon.updateInfo?.();
          }
        }
        break;
      }
      case "stageCue": {
        try {
          const visuals = (
            globalScene as unknown as {
              currentBattle?: {
                mysteryEncounter?: {
                  introVisuals?: {
                    getSpriteAtIndex?: (
                      i: number,
                    ) => Array<{ clearTint?: () => void; setVisible?: (v: boolean) => void; x?: number }>;
                  };
                };
              };
              tweens?: { add?: (cfg: Record<string, unknown>) => void };
              cameras?: { main?: { flash?: (d: number, r: number, g: number, b: number) => void } };
            }
          ).currentBattle?.mysteryEncounter?.introVisuals;
          const idx = fx.actorIndex ?? 0;
          const sprites = visuals?.getSpriteAtIndex?.(idx) ?? [];
          if (fx.action === "REVEAL") {
            for (const sp of sprites) {
              sp.clearTint?.();
              sp.setVisible?.(true);
            }
          } else if (fx.action === "SHOW") {
            for (const sp of sprites) {
              sp.setVisible?.(true);
            }
          } else if (fx.action === "HIDE") {
            for (const sp of sprites) {
              sp.setVisible?.(false);
            }
          } else if (fx.action === "SLIDE_OUT") {
            for (const sp of sprites) {
              if (globalScene.tweens?.add) {
                globalScene.tweens.add({ targets: sp, x: (sp.x ?? 0) + 180, alpha: 0, duration: 420 });
              } else {
                sp.setVisible?.(false);
              }
            }
          } else if (fx.action === "FLASH_TINT" && fx.tintHex && /^#[0-9a-f]{6}$/i.test(fx.tintHex)) {
            const hex = fx.tintHex;
            (
              globalScene as unknown as {
                cameras?: { main?: { flash?: (d: number, r: number, g: number, b: number) => void } };
              }
            ).cameras?.main?.flash?.(
              320,
              Number.parseInt(hex.slice(1, 3), 16),
              Number.parseInt(hex.slice(3, 5), 16),
              Number.parseInt(hex.slice(5, 7), 16),
            );
          }
        } catch {
          // ignore in headless/unit tests
        }
        break;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 6. Battle Builder + Battle Twists (1v1 Trial, Non-Lethal Spar, Custom Trainers)
// ---------------------------------------------------------------------------

function buildEnemyPokemonConfig(
  enemy: EnemyMonBlueprint,
  isBossBattle: boolean,
  state: CustomEncounterRuntimeState,
): EnemyPokemonConfig {
  const resolved = resolveSpeciesFromVarOrId(state, enemy.speciesId, enemy.varRef);
  const species = getPokemonSpecies(resolved.speciesId);
  const customData = new CustomPokemonData();
  if (enemy.abilityId != null) {
    customData.ability = enemy.abilityId as AbilityId;
    customData.abilityOverridesForm = true;
  }
  if (enemy.innateAbilityId != null) {
    customData.passive = enemy.innateAbilityId as AbilityId;
    customData.erRunUnlockedAbilitySlots = [1];
    customData.abilityOverridesForm = true;
  }

  const modifierConfigs: HeldModifierConfig[] = [];
  for (const key of enemy.heldItemKeys ?? []) {
    const fn = resolveModifierTypeFunc(key);
    const modType = fn ? generateModifierType(fn) : null;
    if (modType) {
      modifierConfigs.push({ modifier: modType as PokemonHeldItemModifierType });
    }
  }

  const tags: BattlerTagType[] = [];
  if (enemy.startWithSubstitute) {
    tags.push(BattlerTagType.SUBSTITUTE);
  }

  const hasBoosts =
    (enemy.omniBoost && enemy.omniBoost > 0) || (enemy.statBoosts && Object.keys(enemy.statBoosts).length > 0);
  const battleFx = hasBoosts
    ? (pokemon: Pokemon) => {
        if (enemy.omniBoost && enemy.omniBoost > 0) {
          const boost = Math.min(6, enemy.omniBoost);
          const omniStats: BattleStat[] = [Stat.ATK, Stat.DEF, Stat.SPATK, Stat.SPDEF, Stat.SPD];
          for (const st of omniStats) {
            pokemon.setStatStage(st, boost);
          }
        }
        if (enemy.statBoosts) {
          for (const [k, delta] of Object.entries(enemy.statBoosts)) {
            const st = STAT_KEY_MAP[k];
            if (st !== undefined && typeof delta === "number" && delta !== 0) {
              pokemon.setStatStage(st, Math.max(-6, Math.min(6, delta)));
            }
          }
        }
      }
    : undefined;

  const cfg: EnemyPokemonConfig = {
    species,
    isBoss: enemy.isBoss ?? isBossBattle,
    customPokemonData: customData,
  };
  if (enemy.nickname) {
    cfg.nickname = enemy.nickname;
  }
  if (enemy.bossSegments != null) {
    cfg.bossSegments = enemy.bossSegments;
  }
  if (enemy.formIndex != null) {
    cfg.formIndex = enemy.formIndex;
  }
  if (enemy.levelOffset != null) {
    cfg.level = getEncounterPokemonLevelForWave(enemy.levelOffset);
  }
  if (enemy.shiny ?? resolved.isShiny) {
    cfg.shiny = true;
  }
  if (enemy.variant != null) {
    cfg.variant = enemy.variant;
  }
  if (enemy.moveIds && enemy.moveIds.length > 0) {
    cfg.moveSet = enemy.moveIds as MoveId[];
  }
  if (enemy.nature != null) {
    cfg.nature = enemy.nature as Nature;
  }
  if (enemy.teraType != null) {
    cfg.tera = enemy.teraType as PokemonType;
  }
  if (enemy.status != null) {
    cfg.status = enemy.status as StatusEffect;
  }
  if (modifierConfigs.length > 0) {
    cfg.modifierConfigs = modifierConfigs;
  }
  if (tags.length > 0) {
    cfg.tags = tags;
  }
  if (battleFx) {
    cfg.mysteryEncounterBattleEffects = battleFx;
  }
  return cfg;
}

export function restoreStashedTrialParty(encounter: MysteryEncounter): void {
  const state = ensureRuntimeState(encounter);
  if (!state.stashedParty || state.stashedParty.length === 0) {
    return;
  }
  const party = globalScene.getPlayerParty();
  if (state.wasRentalParty) {
    party.splice(0, party.length, ...state.stashedParty);
    state.wasRentalParty = false;
  } else {
    for (const mon of state.stashedParty) {
      if (!party.includes(mon)) {
        party.push(mon);
      }
    }
  }
  state.stashedParty = undefined;
}

export async function launchEncounterBattle(battleCfg: BattleBlueprint, encounter: MysteryEncounter): Promise<void> {
  const state = ensureRuntimeState(encounter);
  state.activeBattle = battleCfg;
  state.selectedOutcomeBattle = true;

  const twists = battleCfg.twists;

  if (twists?.catchAllowed !== undefined) {
    encounter.catchAllowed = twists.catchAllowed;
  }
  if (twists?.fleeAllowed !== undefined) {
    encounter.fleeAllowed = twists.fleeAllowed;
  }
  if (twists?.skipToFightInput) {
    encounter.skipToFightInput = true;
  }
  if (twists?.preventGameStatsUpdates) {
    encounter.preventGameStatsUpdates = true;
  }

  state.gauntletIndex = 0;
  if (
    battleCfg.onWinKO
    || battleCfg.onWinCatch
    || twists?.oneVsOneTrial
    || (twists?.rentalParty?.length ?? 0) > 0
    || (battleCfg.gauntlet?.length ?? 0) > 0
  ) {
    encounter.continuousEncounter = true;
  }

  // Rental / Puzzle Team: stash real party and swap in temporary preset mons (restored on win/loss/flee!)
  if (twists?.rentalParty && twists.rentalParty.length > 0 && typeof globalScene.addPlayerPokemon === "function") {
    const party = globalScene.getPlayerParty();
    const rentalMons: PlayerPokemon[] = [];
    for (const spec of twists.rentalParty.slice(0, 6)) {
      const sp = getPokemonSpecies((spec.speciesId ?? SpeciesId.PIKACHU) as SpeciesId);
      const lvl = getEncounterPokemonLevelForWave(spec.levelOffset ?? 0);
      const pm = globalScene.addPlayerPokemon(sp, lvl, spec.abilityId ?? 0, spec.formIndex ?? 0);
      if (pm) {
        if (spec.moveIds && spec.moveIds.length > 0) {
          pm.moveset = spec.moveIds.slice(0, 4).map(id => new PokemonMove(id as MoveId));
        }
        if (spec.shiny) {
          pm.shiny = true;
        }
        if (spec.teraType != null) {
          pm.teraType = spec.teraType as PokemonType;
        }
        rentalMons.push(pm);
      }
    }
    if (rentalMons.length > 0) {
      state.stashedParty = [...party];
      state.wasRentalParty = true;
      party.splice(0, party.length, ...rentalMons);
    }
  } else if (twists?.oneVsOneTrial) {
    // 1v1 Trial Duel: stash all party members except the chosen (or lead) mon
    const party = globalScene.getPlayerParty();
    const champion =
      state.pickedPokemon && party.includes(state.pickedPokemon)
        ? state.pickedPokemon
        : (party.find(p => !p.isFainted()) ?? party[0]);
    if (champion && party.length > 1) {
      state.stashedParty = party.filter(p => p !== champion);
      party.splice(0, party.length, champion);
    }
  }

  const partyConfig: EnemyPartyConfig = {
    levelAdditiveModifier: battleCfg.levelAdditiveModifier ?? 0,
    doubleBattle: battleCfg.kind === "WILD_DOUBLE",
    disableSwitch: twists?.disableSwitch ?? false,
  };

  if (battleCfg.kind === "CUSTOM_TRAINER" && battleCfg.customTrainerKey) {
    const resolved = getErCustomTrainers().find(t => t.key === battleCfg.customTrainerKey);
    if (resolved) {
      const baseCfg = trainerConfigs[resolved.trainerType as TrainerType] ?? trainerConfigs[TrainerType.ACE_TRAINER];
      const cloned = baseCfg.clone();
      cloned.name = resolved.name;
      if (resolved.trainerSpriteKey) {
        const key = resolved.trainerSpriteKey;
        const gendered = resolved.trainerSpriteGenders;
        cloned.hasGenders = gendered;
        cloned.getSpriteKey = female => `${key}${gendered ? `_${female ? "f" : "m"}` : ""}`;
      }
      partyConfig.trainerConfig = cloned;
      partyConfig.female = resolved.gender === "f";
      const wave = globalScene.currentBattle?.waveIndex ?? 20;
      const seed = globalScene.seed ?? String(wave);
      const resolvedParty = resolveErCustomTrainerParty(seed, resolved);
      if (resolvedParty.length > 0) {
        partyConfig.pokemonConfigs = resolvedParty.map(slot => {
          const m = slot.member;
          const sp = getPokemonSpecies(m.speciesId as SpeciesId);
          const customData = new CustomPokemonData();
          if (m.insanity?.ability != null) {
            customData.ability = m.insanity.ability;
            customData.abilityOverridesForm = true;
          }
          const cfg: EnemyPokemonConfig = {
            species: sp,
            isBoss: false,
            customPokemonData: customData,
          };
          if (m.formIndex) {
            cfg.formIndex = m.formIndex;
          }
          if (m.level != null) {
            cfg.level = m.level;
          }
          if (m.moveIds && m.moveIds.length > 0) {
            cfg.moveSet = [...m.moveIds] as MoveId[];
          }
          if (m.shinyLook) {
            cfg.shiny = true;
          }
          if (m.heldItemKeys.length > 0) {
            const mods: HeldModifierConfig[] = [];
            for (const hk of m.heldItemKeys) {
              const fn = resolveModifierTypeFunc(hk.key);
              const mt = fn ? generateModifierType(fn) : null;
              if (mt) {
                mods.push({ modifier: mt as PokemonHeldItemModifierType });
              }
            }
            if (mods.length > 0) {
              cfg.modifierConfigs = mods;
            }
          }
          return cfg;
        });
      }
    } else {
      partyConfig.trainerType = TrainerType.ACE_TRAINER;
    }
  } else if (battleCfg.kind === "TRAINER") {
    partyConfig.trainerType = (battleCfg.trainerType ?? TrainerType.ACE_TRAINER) as TrainerType;
    if (battleCfg.trainerFemale !== undefined) {
      partyConfig.female = battleCfg.trainerFemale;
    }
    if (battleCfg.enemies && battleCfg.enemies.length > 0) {
      partyConfig.pokemonConfigs = battleCfg.enemies.map(e => buildEnemyPokemonConfig(e, false, state));
    }
  } else if (twists?.mirrorPlayerParty) {
    // Mirror Match: clone the player's own living party as shadow clones!
    const mirror = twists.mirrorPlayerParty;
    const sourceParty = (
      state.wasRentalParty && state.stashedParty ? state.stashedParty : globalScene.getPlayerParty()
    ).filter(p => p && !p.isFainted());
    const isBoss = battleCfg.kind === "BOSS";
    partyConfig.pokemonConfigs = sourceParty.slice(0, 6).map(pm => {
      const spec: EnemyMonBlueprint = {
        speciesId: pm.species.speciesId,
        nickname: `Shadow ${pm.getNameToRender?.() ?? pm.name}`,
        formIndex: pm.formIndex,
        isBoss,
        levelOffset: mirror.levelOffset ?? 0,
        shiny: mirror.shiny ?? pm.shiny,
        abilityId: pm.getAbility?.()?.id,
        moveIds: (pm.moveset ?? []).map(m => m.moveId),
        teraType: pm.teraType,
        omniBoost: mirror.omniBoost,
      };
      return buildEnemyPokemonConfig(spec, isBoss, state);
    });
  } else {
    const isBoss = battleCfg.kind === "BOSS";
    partyConfig.pokemonConfigs = (battleCfg.enemies ?? []).map(e => buildEnemyPokemonConfig(e, isBoss, state));
  }

  // Apply arena Battle Twists (Weather, Terrain, Hazards / Rooms)
  if (twists?.weather != null && twists.weather !== WeatherType.NONE) {
    globalScene.arena.trySetWeather(twists.weather as WeatherType);
  }
  if (twists?.terrain != null && twists.terrain !== TerrainType.NONE) {
    globalScene.arena.trySetTerrain(twists.terrain as TerrainType, true);
  }
  for (const tagEntry of twists?.arenaTags ?? []) {
    const tagType = (ArenaTagType as unknown as Record<string, ArenaTagType | undefined>)[tagEntry.tag];
    if (tagType !== undefined) {
      const side =
        tagEntry.side === "PLAYER"
          ? ArenaTagSide.PLAYER
          : tagEntry.side === "ENEMY"
            ? ArenaTagSide.ENEMY
            : ArenaTagSide.BOTH;
      globalScene.arena.addTag(tagType, tagEntry.turns ?? 5, undefined, 0, side, true);
    }
  }

  if (battleCfg.bgm) {
    try {
      globalScene.playBgm(battleCfg.bgm);
    } catch {
      // ignore missing bgm
    }
  }

  // Apply Cross-Studio V2 Battle Auras (Ability Studio / Held-Item rules active for the fight!)
  for (const aura of twists?.battleAuras ?? []) {
    if (!Array.isArray(aura.rules) || aura.rules.length === 0) {
      continue;
    }
    const side = aura.target === "player-side" ? "player" : aura.target === "enemy-side" ? "enemy" : "field";
    applyMoveAuraToSide(side, {
      id: `enc_battle_aura_${aura.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
      name: aura.name,
      description: aura.description,
      target: aura.target === "player-side" ? "user-side" : aura.target === "enemy-side" ? "enemy-side" : "field",
      duration: aura.duration ?? "rest-of-battle",
      trigger: "before-use",
      rules: aura.rules,
    });
  }

  // Apply Player Pre-Battle Handicaps or Boons
  if (twists?.playerStart) {
    const ps = twists.playerStart;
    const party = globalScene.getPlayerParty().filter(p => p && !p.isFainted());
    for (const pm of party) {
      if (ps.hpPercent !== undefined && ps.hpPercent > 0 && ps.hpPercent < 100) {
        const targetHp = Math.max(1, Math.floor((pm.getMaxHp() * ps.hpPercent) / 100));
        if (pm.hp > targetHp) {
          pm.hp = targetHp;
        }
      }
      if (ps.status !== undefined && ps.status > 0) {
        pm.trySetStatus?.(ps.status as StatusEffect, true);
      }
      if (ps.omniBoost && ps.omniBoost !== 0) {
        const boost = Math.max(-6, Math.min(6, ps.omniBoost));
        for (const st of [Stat.ATK, Stat.DEF, Stat.SPATK, Stat.SPDEF, Stat.SPD] as BattleStat[]) {
          pm.setStatStage?.(st, boost);
        }
      }
      if (ps.statBoosts) {
        for (const [k, delta] of Object.entries(ps.statBoosts)) {
          const st = STAT_KEY_MAP[k];
          if (st !== undefined && typeof delta === "number" && delta !== 0) {
            pm.setStatStage?.(st, Math.max(-6, Math.min(6, delta)));
          }
        }
      }
      if (ps.startWithSubstitute) {
        pm.addTag?.(BattlerTagType.SUBSTITUTE, 1);
      }
      pm.updateInfo?.();
    }
  }

  await initBattleWithEnemyConfig(partyConfig);
}

// ---------------------------------------------------------------------------
// 7. Reward Surface Builder (`setEncounterRewards`)
// ---------------------------------------------------------------------------

export function applyRewardSurface(rewards: RewardSurfaceConfig | undefined, encounter: MysteryEncounter): void {
  if (!rewards) {
    return;
  }
  const state = ensureRuntimeState(encounter);
  const funcs: ModifierTypeFunc[] = [];

  for (const key of rewards.guaranteedItemKeys ?? []) {
    const fn = resolveModifierTypeFunc(key);
    if (fn) {
      funcs.push(fn);
    }
  }
  for (const varRef of rewards.guaranteedItemVarRefs ?? []) {
    const entry = state.vars[varRef] as { itemKey?: string } | undefined;
    const fn = resolveModifierTypeFunc(entry?.itemKey);
    if (fn) {
      funcs.push(fn);
    }
  }

  const tiers: ModifierTier[] = (rewards.guaranteedTiers ?? [])
    .map(t => TIER_TO_MODIFIER_TIER[t])
    .filter((t): t is ModifierTier => t !== undefined);

  const settings: CustomModifierSettings = {
    fillRemaining: rewards.fillRemaining ?? (funcs.length === 0 && tiers.length === 0),
    allowLuckUpgrades: rewards.allowLuckUpgrades ?? true,
  };
  if (funcs.length > 0) {
    settings.guaranteedModifierTypeFuncs = funcs;
  }
  if (tiers.length > 0) {
    settings.guaranteedModifierTiers = tiers;
  }
  if (rewards.allowReroll === false) {
    settings.rerollMultiplier = -1;
  } else if (rewards.rerollMultiplier !== undefined) {
    settings.rerollMultiplier = rewards.rerollMultiplier;
  }

  setEncounterRewards(settings);
}

/** Launches the next follow-up wave inside a Multi-Round Gauntlet encounter without leaving the encounter. */
export async function launchGauntletNextWave(
  battleCfg: BattleBlueprint,
  wave: GauntletWaveBlueprint,
  encounter: MysteryEncounter,
): Promise<void> {
  const state = ensureRuntimeState(encounter);
  if (wave.introDialogue && wave.introDialogue.length > 0) {
    await playDialogueBeats(wave.introDialogue);
  }
  if (wave.healBetweenRoundsPercent && wave.healBetweenRoundsPercent > 0) {
    const pct = Math.min(100, Math.max(1, wave.healBetweenRoundsPercent));
    for (const p of globalScene.getPlayerParty()) {
      if (p && !p.isFainted()) {
        p.heal?.(Math.max(1, Math.floor((p.getMaxHp() * pct) / 100)));
        if (wave.cureStatusBetweenRounds) {
          p.resetStatus?.(true, false, false);
        }
        p.updateInfo?.();
      }
    }
  }

  const waveKind = wave.kind ?? battleCfg.kind ?? "BOSS";
  const partyConfig: EnemyPartyConfig = {
    doubleBattle: waveKind === "WILD_DOUBLE",
    levelAdditiveModifier: battleCfg.levelAdditiveModifier ?? 0,
  };
  if (waveKind === "CUSTOM_TRAINER" && wave.customTrainerKey) {
    partyConfig.trainerType = TrainerType.ACE_TRAINER;
  } else if (waveKind === "TRAINER") {
    partyConfig.trainerType = (wave.trainerType ?? TrainerType.ACE_TRAINER) as TrainerType;
    if (wave.trainerFemale !== undefined) {
      partyConfig.female = wave.trainerFemale;
    }
  }
  const isBoss = waveKind === "BOSS";
  partyConfig.pokemonConfigs = (wave.enemies ?? []).map(e => buildEnemyPokemonConfig(e, isBoss, state));

  if (wave.weather != null && wave.weather !== WeatherType.NONE) {
    globalScene.arena?.trySetWeather?.(wave.weather as WeatherType);
  }
  if (wave.terrain != null && wave.terrain !== TerrainType.NONE) {
    globalScene.arena?.trySetTerrain?.(wave.terrain as TerrainType, true);
  }
  for (const tagEntry of wave.arenaTags ?? []) {
    const tagType = (ArenaTagType as unknown as Record<string, ArenaTagType | undefined>)[tagEntry.tag];
    if (tagType !== undefined) {
      const side =
        tagEntry.side === "PLAYER"
          ? ArenaTagSide.PLAYER
          : tagEntry.side === "ENEMY"
            ? ArenaTagSide.ENEMY
            : ArenaTagSide.BOTH;
      globalScene.arena?.addTag?.(tagType, tagEntry.turns ?? 5, undefined, 0, side, true);
    }
  }
  if (wave.bgm) {
    try {
      globalScene.playBgm?.(wave.bgm);
    } catch {
      // ignore missing bgm
    }
  }
  for (const aura of wave.battleAuras ?? []) {
    if (!Array.isArray(aura.rules) || aura.rules.length === 0) {
      continue;
    }
    const side = aura.target === "player-side" ? "player" : aura.target === "enemy-side" ? "enemy" : "field";
    applyMoveAuraToSide(side, {
      id: `enc_gauntlet_aura_${aura.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
      name: aura.name,
      description: aura.description,
      target: side === "field" ? "field" : "user-side",
      duration: aura.duration ?? "rest-of-battle",
      trigger: "before-use",
      rules: aura.rules,
    });
  }

  await initBattleWithEnemyConfig(partyConfig);
}
