/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ER anti-softlock: an enemy with Wonder Guard must never spawn when nothing in the player's party
// can hit it super effectively, or the run is simply over (trainer fights can't be fled).

import { globalScene } from "#app/global-scene";
import type { PokemonSpecies } from "#data/pokemon-species";
import { AbilityId } from "#enums/ability-id";
import { MoveCategory } from "#enums/move-category";
import type { SpeciesId } from "#enums/species-id";
import type { EnemyPokemon } from "#field/pokemon";

/** True when this enemy has Wonder Guard and no living party member has a super-effective damaging move with PP left. */
export function isWonderGuardWall(enemy: EnemyPokemon): boolean {
  if (!enemy.hasAbility(AbilityId.WONDER_GUARD, false)) {
    return false;
  }
  return !globalScene
    .getPlayerParty()
    .filter(member => !member.isFainted())
    .some(member =>
      member.getMoveset().some(slot => {
        const move = slot?.getMove();
        return (
          move != null
          && !slot.isOutOfPp()
          && move.category !== MoveCategory.STATUS
          && enemy.getAttackTypeEffectiveness(member.getMoveType(move), { source: member, move }) >= 2
        );
      }),
    );
}

/**
 * Swap a freshly generated enemy that would be an unbeatable Wonder Guard wall for another species
 * at the same level and slot. Returns the enemy to use (the original when it is no wall).
 */
export function replaceWonderGuardWall(
  enemy: EnemyPokemon,
  pickSpecies: (excluded: readonly SpeciesId[]) => PokemonSpecies,
): EnemyPokemon {
  const tried: SpeciesId[] = [];
  let current = enemy;
  // shortcut: 10 tries, then keep the last pick; a wall surviving 10 rerolls is vanishingly rare.
  for (let attempt = 0; attempt < 10 && isWonderGuardWall(current); attempt++) {
    tried.push(current.species.speciesId);
    const species = pickSpecies(tried);
    const next = globalScene.addEnemyPokemon(species, current.level, current.trainerSlot, current.isBoss());
    current.destroy();
    current = next;
  }
  return current;
}
