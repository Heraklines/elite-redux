import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { pokemonEvolutions, pokemonPrevolutions } from "#data/balance/pokemon-evolutions";
import { allAbilities } from "#data/data-lists";
import { pokemonFormChanges, type SpeciesFormChange } from "#data/pokemon-forms";
import type { Ability } from "#abilities/ability";
import { AbilityId } from "#enums/ability-id";
import { SpeciesFormKey } from "#enums/species-form-key";
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon } from "#field/pokemon";
import { ConsumablePokemonModifier } from "#modifiers/modifier";
import type { ModifierType } from "#modifiers/modifier-type";
import type { OptionSelectItem } from "#ui/abstract-option-select-ui-handler";
import { randSeedInt } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import i18next from "i18next";

/** Elite Redux custom abilities in the capsule pool (no AbilityId enum entries). */
const ER_PREDATOR = 5101 as AbilityId;
const ER_HYPER_AGGRESSIVE = 5096 as AbilityId;
const ER_FATAL_PRECISION = 5078 as AbilityId;

/**
 * Ultimate Ability Capsule pool (27): the old 16 plus the most-carried strong general abilities.
 * Signature abilities like Prismatic Fur and
 * Extermination Vector stay out. Watch list: Hyper Aggressive and Fatal Precision.
 */
export const ER_ULTIMATE_CAPSULE_ABILITIES: readonly AbilityId[] = [
  AbilityId.LEVITATE,
  ER_PREDATOR,
  AbilityId.INTIMIDATE,
  AbilityId.OVERCOAT,
  ER_HYPER_AGGRESSIVE,
  AbilityId.OPPORTUNIST,
  AbilityId.REGENERATOR,
  AbilityId.PRANKSTER,
  AbilityId.UNAWARE,
  AbilityId.SPEED_BOOST,
  AbilityId.TECHNICIAN,
  AbilityId.MAGIC_GUARD,
  AbilityId.STAMINA,
  ER_FATAL_PRECISION,
  AbilityId.THICK_FAT,
  AbilityId.SERENE_GRACE,
  AbilityId.TOUGH_CLAWS,
  AbilityId.SKILL_LINK,
  AbilityId.PROTEAN,
  AbilityId.STRONG_JAW,
  AbilityId.ADAPTABILITY,
  AbilityId.GUTS,
  AbilityId.MULTISCALE,
  AbilityId.HUGE_POWER,
  AbilityId.PURE_POWER,
  AbilityId.SHEER_FORCE,
  AbilityId.STURDY,
];

/**
 * Collects distinct abilities and innates from earlier evolutionary stages of
 * `pokemon` that it doesn't already have.
 */
export function getProdigalPreEvoAbilities(pokemon: PlayerPokemon): AbilityId[] {
  if (erProdigalPickPending.has(pokemon)) {
    return [];
  }
  // The real innates (3, or up to 6 on a built fusion); wave-only extras (Avalanche, an ally's gift) don't count.
  const innates = pokemon
    .getPassiveAbilities()
    .slice(0, pokemon.getBaseInnateSlotCount())
    .flatMap(ab => (ab ? [ab.id] : []));
  const seen = new Set<AbilityId>([
    AbilityId.NONE,
    pokemon.getAbility().id,
    ...innates,
    pokemon.customPokemonData.erProdigalAbility as AbilityId,
  ]);
  const results: AbilityId[] = [];

  let cursor = pokemon.species.speciesId;
  const visited = new Set<number>([cursor]);
  while (Object.hasOwn(pokemonPrevolutions, cursor)) {
    const prevId = pokemonPrevolutions[cursor];
    if (visited.has(prevId)) {
      break;
    }
    visited.add(prevId);
    cursor = prevId;
    const prevSpecies = getPokemonSpecies(prevId);
    const form = prevSpecies.forms[0] ?? prevSpecies;
    const candidates = [
      form.ability1,
      form.ability2,
      form.abilityHidden,
      ...prevSpecies.getPassiveAbilities(0),
    ];
    for (const ab of candidates) {
      if (ab !== AbilityId.NONE && !seen.has(ab)) {
        seen.add(ab);
        results.push(ab);
      }
    }
  }
  return results;
}

/**
 * A mon already in a Mega or Primal form can't use a chunk or orb again. Without this,
 * in-Mega stance changes such as Aegislash Redux `mega` -> `mega-blade` would match.
 */
function isAlreadyMegaOrPrimal(pokemon: PlayerPokemon): boolean {
  const key = pokemon.getFormKey();
  return key.startsWith(SpeciesFormKey.MEGA) || key.startsWith(SpeciesFormKey.PRIMAL);
}

/** Dedupe form changes by target `formKey` while preserving registration order. */
function dedupeByFormKey(changes: SpeciesFormChange[]): SpeciesFormChange[] {
  const seen = new Set<string>();
  const out: SpeciesFormChange[] = [];
  for (const fc of changes) {
    if (!seen.has(fc.formKey)) {
      seen.add(fc.formKey);
      out.push(fc);
    }
  }
  return out;
}

/**
 * Returns every Mega form change valid from `pokemon`'s current form (`preFormKey`),
 * matching all keys starting with `mega` (vanilla `mega`, `mega-x`, `mega-y` as well as
 * ER keys such as `mega-z`, `mega-male`, `mega-female`, `mega-blade`, `mega-storm`, `mega-decay`).
 */
export function findMegaFormChanges(pokemon: PlayerPokemon): SpeciesFormChange[] {
  const changes = pokemonFormChanges[pokemon.species.speciesId];
  if (!changes || isAlreadyMegaOrPrimal(pokemon)) {
    return [];
  }
  const currentFormKey = pokemon.getFormKey();
  return dedupeByFormKey(
    changes.filter(fc => fc.preFormKey === currentFormKey && fc.formKey.startsWith(SpeciesFormKey.MEGA)),
  );
}

/** Finds a Mega form change valid from `pokemon`'s current form, optionally targeting a specific `formKey`. */
export function findMegaFormChange(pokemon: PlayerPokemon, targetFormKey?: string): SpeciesFormChange | null {
  const candidates = findMegaFormChanges(pokemon);
  if (candidates.length === 0) {
    return null;
  }
  if (targetFormKey !== undefined) {
    return candidates.find(fc => fc.formKey === targetFormKey) ?? null;
  }
  return candidates[0];
}

/** Returns every Primal form change valid from `pokemon`'s current form (`preFormKey`). */
export function findPrimalFormChanges(pokemon: PlayerPokemon): SpeciesFormChange[] {
  const changes = pokemonFormChanges[pokemon.species.speciesId];
  if (!changes || isAlreadyMegaOrPrimal(pokemon)) {
    return [];
  }
  const currentFormKey = pokemon.getFormKey();
  return dedupeByFormKey(
    changes.filter(fc => fc.preFormKey === currentFormKey && fc.formKey.startsWith(SpeciesFormKey.PRIMAL)),
  );
}

/** Finds a Primal form change valid from `pokemon`'s current form, optionally targeting a specific `formKey`. */
export function findPrimalFormChange(pokemon: PlayerPokemon, targetFormKey?: string): SpeciesFormChange | null {
  const candidates = findPrimalFormChanges(pokemon);
  if (candidates.length === 0) {
    return null;
  }
  if (targetFormKey !== undefined) {
    return candidates.find(fc => fc.formKey === targetFormKey) ?? null;
  }
  return candidates[0];
}

/** Formats a player-facing display name for a candidate form change (e.g. "Mega Charizard Y"). */
export function getFormChangeDisplayName(pokemon: PlayerPokemon, fc: SpeciesFormChange): string {
  const formIndex = pokemon.species.forms.findIndex(f => f.formKey === fc.formKey);
  if (formIndex >= 0) {
    const form = pokemon.species.forms[formIndex];
    const localized = pokemon.species.getName(formIndex);
    if (localized && localized !== pokemon.species.name) {
      return localized;
    }
    if (form.formName) {
      if (form.formName.toLowerCase().includes(pokemon.species.name.toLowerCase())) {
        return form.formName;
      }
      return `${form.formName} ${pokemon.species.name}`;
    }
  }
  const suffix = fc.formKey
    .split("-")
    .map(part => (part ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");
  return `${suffix} ${pokemon.species.name}`;
}

/** Builds option-select menu entries for a multi-form Mega/Primal choice, including a trailing Cancel option. */
export function buildFormChangePickerOptions(
  pokemon: PlayerPokemon,
  candidates: SpeciesFormChange[],
  onSelect: (fc: SpeciesFormChange) => void,
  onCancel: () => void,
): OptionSelectItem[] {
  const options: OptionSelectItem[] = candidates.map(fc => ({
    semanticId: fc.formKey,
    label: getFormChangeDisplayName(pokemon, fc),
    handler: () => {
      onSelect(fc);
      return true;
    },
  }));
  options.push({
    semanticId: "cancel",
    label: i18next.t("menu:cancel"),
    handler: () => {
      onCancel();
      return true;
    },
  });
  return options;
}

/** Opens the game's native `UiMode.OPTION_SELECT` menu so the player can pick which Mega/Primal form to enter. */
export function openFormChangePicker(
  pokemon: PlayerPokemon,
  candidates: SpeciesFormChange[],
  onSelect: (fc: SpeciesFormChange) => void,
  onCancel: () => void,
): void {
  const options = buildFormChangePickerOptions(pokemon, candidates, onSelect, onCancel);
  globalScene.ui.setModeWithoutClear(UiMode.OPTION_SELECT, { options, maxOptions: 6 }, null, true);
}

/** Finds any direct evolution for `pokemon`, ignoring level/item/time requirements. */
export function findUnconditionalEvolution(pokemon: PlayerPokemon) {
  // Same form rule as a normal evolution, so a Partner form can't be forced into the plain next stage.
  const evos = (pokemonEvolutions[pokemon.species.speciesId] ?? []).filter(e => e.matchesForm(pokemon.getFormKey()));
  if (evos.length === 0) {
    return null;
  }
  return evos[0];
}

/** Finds an alternate/branching evolution (2nd+ branch if present, else first evolution). */
export function findCrossEvolution(pokemon: PlayerPokemon) {
  // Same form rule as a normal evolution, so a Partner form can't be forced into the plain next stage.
  const evos = (pokemonEvolutions[pokemon.species.speciesId] ?? []).filter(e => e.matchesForm(pokemon.getFormKey()));
  if (evos.length === 0) {
    return null;
  }
  return evos.length > 1 ? evos[1] : evos[0];
}

export class ErStoneOfEvolutionModifier extends ConsumablePokemonModifier {
  override apply(playerPokemon: PlayerPokemon): boolean {
    const evo = findUnconditionalEvolution(playerPokemon);
    if (!evo) {
      return false;
    }
    globalScene.phaseManager.unshiftNew("EvolutionPhase", playerPokemon, evo, playerPokemon.level - 1, true);
    return true;
  }
}

function queueDirectFormChange(playerPokemon: PlayerPokemon, fc: SpeciesFormChange): void {
  const phase = fc.quiet
    ? globalScene.phaseManager.create("QuietFormChangePhase", playerPokemon, fc)
    : globalScene.phaseManager.create("FormChangePhase", playerPokemon, fc, false);
  globalScene.phaseManager.unshiftPhase(phase);
}

export class ErMegaStoneChunkModifier extends ConsumablePokemonModifier {
  private readonly targetFormKey: string | undefined;

  constructor(type: ModifierType, pokemonId: number, targetFormKey?: string) {
    super(type, pokemonId);
    this.targetFormKey = targetFormKey;
  }

  override apply(playerPokemon: PlayerPokemon): boolean {
    const fc = findMegaFormChange(playerPokemon, this.targetFormKey);
    if (!fc) {
      return false;
    }
    queueDirectFormChange(playerPokemon, fc);
    return true;
  }
}

export class ErPrimalOrbModifier extends ConsumablePokemonModifier {
  private readonly targetFormKey: string | undefined;

  constructor(type: ModifierType, pokemonId: number, targetFormKey?: string) {
    super(type, pokemonId);
    this.targetFormKey = targetFormKey;
  }

  override apply(playerPokemon: PlayerPokemon): boolean {
    const fc = findPrimalFormChange(playerPokemon, this.targetFormKey);
    if (!fc) {
      return false;
    }
    queueDirectFormChange(playerPokemon, fc);
    return true;
  }
}

/** Mons whose Prodigal pick is still open, so a second capsule on the same reward screen shows "no effect". */
export const erProdigalPickPending = new WeakSet<PlayerPokemon>();

/** Give the Pokemon `abilityId` as an extra always-on ability; a later capsule swaps it for another. */
export function applyErProdigalAbility(pokemon: PlayerPokemon, abilityId: AbilityId): void {
  pokemon.customPokemonData.erProdigalAbility = abilityId;
  const abilityName = allAbilities[abilityId]?.name ?? "an ability";
  globalScene.phaseManager.queueMessage(`${getPokemonNameWithAffix(pokemon)} recalled ${abilityName} from its earlier form!`);
}

export class ErProdigalAbilityCapsuleModifier extends ConsumablePokemonModifier {
  /** The ability already picked on the reward screen; without one the pick opens after the reward screen. */
  private readonly chosenAbility: AbilityId | undefined;

  constructor(type: ModifierType, pokemonId: number, chosenAbility?: AbilityId) {
    super(type, pokemonId);
    this.chosenAbility = chosenAbility;
  }

  override apply(playerPokemon: PlayerPokemon): boolean {
    const candidates = getProdigalPreEvoAbilities(playerPokemon);
    if (candidates.length === 0) {
      return false;
    }
    if (this.chosenAbility != null && candidates.includes(this.chosenAbility)) {
      applyErProdigalAbility(playerPokemon, this.chosenAbility);
      return true;
    }
    // shortcut: co-op takes the first choice, because the picker is not relayed to the partner yet.
    if (globalScene.gameMode.isCoop) {
      applyErProdigalAbility(playerPokemon, candidates[0]);
      return true;
    }
    erProdigalPickPending.add(playerPokemon);
    globalScene.phaseManager.unshiftNew(
      "ErUltimateAbilityCapsulePhase",
      globalScene.getPlayerParty().indexOf(playerPokemon),
      "prodigal",
    );
    return true;
  }
}

/** The abilities the Ultimate Ability Capsule offers this Pokemon (the pool minus every ability it already has). */
export function getErUltimateCapsuleChoices(pokemon: PlayerPokemon): AbilityId[] {
  const owned = new Set([pokemon.getAbility().id, ...pokemon.getPassiveAbilities().map(a => a?.id)]);
  return ER_ULTIMATE_CAPSULE_ABILITIES.filter(a => !owned.has(a));
}

/**
 * The slots the Ultimate Ability Capsule may replace: never one a Bargain sin locked, and on a fused mon only
 * the primary ability and Innate 2, the two that are stored on the mon itself and survive a splice or unsplice.
 */
export function getErUltimateCapsuleSlots(pokemon: PlayerPokemon): { slot: number; ability: Ability }[] {
  const locked = pokemon.customPokemonData.erLockedAbilitySlots;
  return pokemon
    .getAbilitySlots()
    .filter(s => !locked.includes(s.slot) && (!pokemon.isFusion() || s.slot === 0 || s.slot === 2));
}

/**
 * Put the capsule's ability in a slot (0 = primary ability, 1+ = innate) and mark the capsule used.
 * A replaced innate is unlocked for the run, so the capsule never lands on a candy-locked slot that does nothing.
 */
export function applyErUltimateAbility(pokemon: PlayerPokemon, abilityId: AbilityId, slot = 0): void {
  const custom = pokemon.customPokemonData;
  custom.erUltimateCapsuleUsed = true;
  custom.erUltimateCapsuleSlot = slot;
  const abilityName = allAbilities[abilityId]?.name ?? "a new ability";
  if (slot === 0) {
    // Through the slot setter, so a Mega or other form with its own abilities also takes the pick.
    pokemon.setAbilityOverrideForSlot(0, abilityId);
    globalScene.phaseManager.queueMessage(`${getPokemonNameWithAffix(pokemon)}'s ability became ${abilityName}!`);
    return;
  }
  pokemon.setAbilityOverrideForSlot(slot, abilityId);
  if (slot <= 3 && !custom.erRunUnlockedAbilitySlots.includes(slot)) {
    custom.erRunUnlockedAbilitySlots = [...custom.erRunUnlockedAbilitySlots, slot];
  }
  pokemon.updateInfo();
  globalScene.phaseManager.queueMessage(`${getPokemonNameWithAffix(pokemon)} gained the innate ${abilityName}!`);
}

export class ErUltimateAbilityCapsuleModifier extends ConsumablePokemonModifier {
  /** The ability and slot already picked on the reward screen; without them the pick opens after the reward screen. */
  private readonly chosen: { readonly abilityId: AbilityId; readonly slot: number } | undefined;

  constructor(type: ModifierType, pokemonId: number, chosen?: { abilityId: AbilityId; slot: number }) {
    super(type, pokemonId);
    this.chosen = chosen;
  }

  override apply(playerPokemon: PlayerPokemon): boolean {
    const custom = playerPokemon.customPokemonData;
    if (custom.erUltimateCapsuleUsed) {
      return false;
    }
    const choices = getErUltimateCapsuleChoices(playerPokemon);
    const slots = getErUltimateCapsuleSlots(playerPokemon);
    if (choices.length === 0 || slots.length === 0) {
      return false;
    }
    const chosen = this.chosen;
    if (chosen != null && choices.includes(chosen.abilityId) && slots.some(s => s.slot === chosen.slot)) {
      applyErUltimateAbility(playerPokemon, chosen.abilityId, chosen.slot);
      return true;
    }
    // shortcut: co-op keeps the old seeded random pick on the first open slot, because the picker is not relayed to the partner yet.
    if (globalScene.gameMode.isCoop) {
      applyErUltimateAbility(playerPokemon, choices[randSeedInt(choices.length)], slots[0].slot);
      return true;
    }
    // Spent now, not at the pick, so a reroll on this reward screen can't offer this mon a second capsule.
    custom.erUltimateCapsuleUsed = true;
    globalScene.phaseManager.unshiftNew(
      "ErUltimateAbilityCapsulePhase",
      globalScene.getPlayerParty().indexOf(playerPokemon),
    );
    return true;
  }
}

export class ErEvoSplicerModifier extends ConsumablePokemonModifier {
  override apply(playerPokemon: PlayerPokemon): boolean {
    const evo = findCrossEvolution(playerPokemon);
    if (!evo) {
      return false;
    }
    globalScene.phaseManager.unshiftNew("EvolutionPhase", playerPokemon, evo, playerPokemon.level - 1, true);
    return true;
  }
}
