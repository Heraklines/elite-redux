import type { Pokemon } from "#app/field/pokemon";
import { globalScene } from "#app/global-scene";
import { BooleanHolder, randSeedShuffle } from "#app/utils/common";
import { hasErEndlessRift } from "#data/elite-redux/er-endless-continuation";
import { getMoodyModeState } from "#data/elite-redux/moody/moody-state";
import { ArenaTagType } from "#enums/arena-tag-type";
import type { PokemonType } from "#enums/pokemon-type";
import { Stat } from "#enums/stat";
import { withPokemonActiveAbilitySourceCache } from "#field/active-ability-source-cache";
import type { Move } from "#moves/move";

// TODO: Add tests for these
/** Interface representing an object associated with a specific Pokemon */
interface HasPokemon {
  getPokemon(): Pokemon;
}

/**
 * Sort an array of {@linkcode Pokemon} or related objects by speed, taking Trick Room into account.
 * Consecutive actions made by the same Pokemon will remain in their original order pre-sort.
 * @param pokemonList - The list of Pokemon or objects containing Pokemon to shuffle
 * @returns The sorted array of {@linkcode Pokemon}.
 * @remarks
 * Unlike {@linkcode Array.sort}, this does _not_ mutate `pokemonList` in place.
 */
export function sortInSpeedOrder<T extends Pokemon | HasPokemon>(pokemonList: readonly T[]): T[] {
  const grouped = groupPokemon(pokemonList);
  shufflePokemonList(grouped);
  sortBySpeed(grouped);
  return grouped.flat();
}

/**
 * Helper function to randomly shuffle an array of Pokemon.
 * @param pokemonList - The array of Pokemon or objects containing Pokemon to shuffle
 */
function shufflePokemonList<T extends Pokemon | HasPokemon>(pokemonList: T[][]): void {
  // This is seeded with the current turn to prevent an inconsistency where it
  // was varying based on how long since you last reloaded
  globalScene.executeWithSeedOffset(
    () => {
      randSeedShuffle(pokemonList);
    },
    globalScene.currentBattle.turn * 1000 + pokemonList.length,
    globalScene.waveSeed,
  );
}

/** Type guard for {@linkcode sortBySpeed} to avoid importing {@linkcode Pokemon} */
function isPokemon(p: Pokemon | HasPokemon): p is Pokemon {
  return typeof (p as HasPokemon).getPokemon !== "function";
}

function getPokemon(p: Pokemon | HasPokemon): Pokemon | undefined {
  return isPokemon(p) ? p : p.getPokemon();
}

/**
 * Nimble Nymph: a queued move of the marker's type counts as 1.5x Speed for turn order only (the real stat, Trick Room
 * and priority are untouched). Only a queued move phase can carry this; plain Pokemon entries are never boosted.
 */
function moveSpeedMultiplier(entry: Pokemon | HasPokemon | undefined, pokemon: Pokemon): number {
  const move = (entry as { move?: { getMove?: () => Move } } | undefined)?.move?.getMove?.();
  if (move === undefined) {
    return 1;
  }
  let mult = 1;
  for (const attr of pokemon.getAllActiveAbilityAttrs()) {
    const marker = attr as unknown as { type?: PokemonType; speedMultiplier?: number };
    if (attr?.constructor?.name === "MoveTypeSpeedBoostAbAttr" && marker.type === pokemon.getMoveType(move)) {
      mult = Math.max(mult, marker.speedMultiplier ?? 1);
    }
  }
  return mult;
}

/**
 * Sort an array of {@linkcode Pokemon} (or objects containing them) in speed order, without shuffling.
 * @param groupedPokemonList - A grouped array of objects to sort; will be mutated in place
 */
function sortBySpeed<T extends Pokemon | HasPokemon>(groupedPokemonList: T[][]): void {
  const { setOrder } = globalScene.turnCommandManager;

  // Null-safe (showdown guest launch 2026-07-08): a queued HasPokemon entry can resolve to an
  // UNDEFINED pokemon on the versus guest mid-launch (its battler slot fields a beat later in
  // the streamed summon order); the comparator must tolerate it (sorts last / stable) instead
  // of crashing the whole launch. Identical ordering when every entry resolves (solo/co-op).
  // If a set turn order was provided, use that in ascending order.
  if (setOrder) {
    groupedPokemonList.sort((a, b) => {
      const aIndex = getPokemon(a[0])?.getBattlerIndex() ?? Number.MAX_SAFE_INTEGER;
      const bIndex = getPokemon(b[0])?.getBattlerIndex() ?? Number.MAX_SAFE_INTEGER;
      return setOrder.indexOf(aIndex) - setOrder.indexOf(bIndex);
    });
    return;
  }

  // ER Quash: raw Speed only, no Trick Room reversal.
  const raw = globalScene.currentBattle.turn <= globalScene.currentBattle.erQuashUntilTurn;
  const speedOf = (entry: Pokemon | HasPokemon | undefined) => {
    const p = entry === undefined ? undefined : getPokemon(entry);
    const base = (raw ? p?.getStat(Stat.SPD) : p?.getEffectiveStat(Stat.SPD)) ?? 0;
    return raw || p === undefined ? base : base * moveSpeedMultiplier(entry, p);
  };
  // One sort changes nothing, so its many Speed reads can share one active-ability lookup per battler.
  // Not under Moody: its item hooks run inside getEffectiveStat and record activation state. No case was found
  // where the cache changes a Moody result; it stays off there only to keep that path exactly as before.
  const sort = () => groupedPokemonList.sort((a, b) => speedOf(b[0]) - speedOf(a[0]));
  if (getMoodyModeState()) {
    sort();
  } else {
    withPokemonActiveAbilitySourceCache(sort);
  }
  if (raw) {
    return;
  }

  /** 'true' if Trick Room is on the field. */
  const speedReversed = new BooleanHolder(false);
  globalScene.arena.applyTags(ArenaTagType.TRICK_ROOM, speedReversed);
  if (hasErEndlessRift("pulsing-trick-room")) {
    speedReversed.value = (globalScene.currentBattle.turn ?? 1) % 2 === 1;
  }
  if (speedReversed.value) {
    groupedPokemonList.reverse();
  }
}

/**
 * Compact consecutive instances of Pokemon or related objects together to avoid self speed ties.
 * @param pokemonList - The initial array to group together
 * @returns A 2-dimensional array where every instance of consecutive actions from the same Pokemon
 * have been grouped together.
 */
function groupPokemon<T extends Pokemon | HasPokemon>(pokemonList: readonly T[]): T[][] {
  const runs: T[][] = [];
  for (const pkmn of pokemonList) {
    const pokemon = getPokemon(pkmn);
    const lastGroup = runs.at(-1);
    if (pokemon != null && lastGroup != null && lastGroup.length > 0 && getPokemon(lastGroup[0]) === pokemon) {
      lastGroup.push(pkmn);
    } else {
      runs.push([pkmn]);
    }
  }

  return runs;
}
