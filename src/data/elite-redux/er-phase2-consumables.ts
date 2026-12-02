import { globalScene } from "#app/global-scene";
import { pokemonEvolutions, pokemonPrevolutions } from "#data/balance/pokemon-evolutions";
import { pokemonFormChanges, type SpeciesFormChange } from "#data/pokemon-forms";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { AbilityId } from "#enums/ability-id";
import { SpeciesFormKey } from "#enums/species-form-key";
import type { PlayerPokemon } from "#field/pokemon";
import { ConsumablePokemonModifier } from "#modifiers/modifier";
import type { ModifierType } from "#modifiers/modifier-type";

/** Curated pool of top-tier abilities offered by the Ultimate Ability Capsule. */
export const ER_ULTIMATE_CAPSULE_ABILITIES: readonly AbilityId[] = [
  AbilityId.HUGE_POWER,
  AbilityId.PURE_POWER,
  AbilityId.MAGIC_GUARD,
  AbilityId.REGENERATOR,
  AbilityId.PRANKSTER,
  AbilityId.SPEED_BOOST,
  AbilityId.UNAWARE,
  AbilityId.MULTISCALE,
  AbilityId.PROTEAN,
  AbilityId.ADAPTABILITY,
  AbilityId.TOUGH_CLAWS,
  AbilityId.SHEER_FORCE,
  AbilityId.TECHNICIAN,
  AbilityId.SERENE_GRACE,
  AbilityId.STURDY,
  AbilityId.LEVITATE,
];

/**
 * Collects distinct abilities and innates from earlier evolutionary stages of
 * `pokemon` (excluding its current active ability).
 */
export function getProdigalPreEvoAbilities(pokemon: PlayerPokemon): AbilityId[] {
  const currentAbility = pokemon.getAbility().id;
  const seen = new Set<AbilityId>([AbilityId.NONE, currentAbility]);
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

/** Returns all Mega form changes valid from `pokemon`'s current form (`preFormKey`). */
export function findMegaFormChanges(pokemon: PlayerPokemon): SpeciesFormChange[] {
  const changes = pokemonFormChanges[pokemon.species.speciesId];
  if (!changes) {
    return [];
  }
  const currentFormKey = pokemon.getFormKey();
  return changes.filter(
    fc =>
      fc.preFormKey === currentFormKey
      && (fc.formKey === SpeciesFormKey.MEGA
        || fc.formKey === SpeciesFormKey.MEGA_X
        || fc.formKey === SpeciesFormKey.MEGA_Y),
  );
}

/** Finds a Mega form change valid from `pokemon`'s current form, optionally targeting a specific formKey (e.g. MEGA_Y). */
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

/** Finds a Primal form change valid from `pokemon`'s current form (Cascoon, Victini, Snorlax, Groudon, Kyogre, etc.). */
export function findPrimalFormChange(pokemon: PlayerPokemon): SpeciesFormChange | null {
  const changes = pokemonFormChanges[pokemon.species.speciesId];
  if (!changes) {
    return null;
  }
  const currentFormKey = pokemon.getFormKey();
  return changes.find(fc => fc.preFormKey === currentFormKey && fc.formKey === SpeciesFormKey.PRIMAL) ?? null;
}

/** Finds any direct evolution for `pokemon`, ignoring level/item/time requirements. */
export function findUnconditionalEvolution(pokemon: PlayerPokemon) {
  const evos = pokemonEvolutions[pokemon.species.speciesId];
  if (!evos || evos.length === 0) {
    return null;
  }
  return evos[0];
}

/** Finds an alternate/branching evolution (2nd+ branch if present, else first evolution). */
export function findCrossEvolution(pokemon: PlayerPokemon) {
  const evos = pokemonEvolutions[pokemon.species.speciesId];
  if (!evos || evos.length === 0) {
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
  override apply(playerPokemon: PlayerPokemon): boolean {
    const fc = findPrimalFormChange(playerPokemon);
    if (!fc) {
      return false;
    }
    queueDirectFormChange(playerPokemon, fc);
    return true;
  }
}

export class ErProdigalAbilityCapsuleModifier extends ConsumablePokemonModifier {
  override apply(playerPokemon: PlayerPokemon): boolean {
    const candidates = getProdigalPreEvoAbilities(playerPokemon);
    if (candidates.length === 0) {
      return false;
    }
    const chosen = candidates[0];
    playerPokemon.customPokemonData.ability = chosen;
    globalScene.phaseManager.queueMessage(
      `${playerPokemon.getNameToRender()} recalled an ability from its earlier form!`,
    );
    return true;
  }
}

export class ErUltimateAbilityCapsuleModifier extends ConsumablePokemonModifier {
  override apply(playerPokemon: PlayerPokemon): boolean {
    const custom = playerPokemon.customPokemonData as unknown as {
      ability?: AbilityId;
      erUltimateCapsuleUsed?: boolean;
    };
    if (custom.erUltimateCapsuleUsed) {
      return false;
    }
    const current = playerPokemon.getAbility().id;
    const pool = ER_ULTIMATE_CAPSULE_ABILITIES.filter(a => a !== current);
    const chosen = pool[Math.floor(Math.random() * pool.length)] ?? ER_ULTIMATE_CAPSULE_ABILITIES[0];
    custom.ability = chosen;
    custom.erUltimateCapsuleUsed = true;
    globalScene.phaseManager.queueMessage(
      `${playerPokemon.getNameToRender()}'s ability was transformed by the Ultimate Ability Capsule!`,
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
