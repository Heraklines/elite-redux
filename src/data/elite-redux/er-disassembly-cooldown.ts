/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Disassembly Override's recharge: after it lands, the user needs 3 won battles before it can be used again. Kept
// free of class imports so Pokemon.isMoveSelectable can read it without an import cycle.

import { globalScene } from "#app/global-scene";
import type { MoveId } from "#enums/move-id";
import type { Pokemon } from "#field/pokemon";

/** Disassembly Override's custom move id (er-custom-moves.json, slug disassembly_override). */
export const DISASSEMBLY_OVERRIDE_MOVE_ID = 7109 as MoveId;

/** Won battles needed after a use before the move can be used again. */
export const DISASSEMBLY_RECHARGE_WINS = 3;

/**
 * Pokemon reverted this battle by Disassembly Override, with the Mega form index to give back. Lives here (not in the
 * move's module) so the save writer can read it: a mid-battle save keeps the Mega, not the reverted form.
 */
export const erDisassembledMegas = new Map<Pokemon, number>();

/** The form index to save for `pokemon`: its Mega form while Disassembly Override has it reverted. */
export function erSavedFormIndex(pokemon: Pokemon): number {
  return erDisassembledMegas.get(pokemon) ?? pokemon.formIndex;
}

/** Users whose cooldown started this battle; that battle's own win does not count toward the recharge. */
const startedThisBattle = new Set<Pokemon>();

/** Called when the move lands. */
export function erStartDisassemblyCooldown(user: Pokemon): void {
  user.customPokemonData.erDisassemblyCooldown = DISASSEMBLY_RECHARGE_WINS;
  startedThisBattle.add(user);
}

/** Why the move cannot be picked right now, or undefined when it can. */
export function erDisassemblySelectionDenial(pokemon: Pokemon, moveId: MoveId): string | undefined {
  if (moveId !== DISASSEMBLY_OVERRIDE_MOVE_ID) {
    return;
  }
  const wins = pokemon.customPokemonData.erDisassemblyCooldown;
  if (wins > 0) {
    return `${pokemon.getNameToRender()} needs ${wins} more win${wins === 1 ? "" : "s"} to recharge Disassembly Override!`;
  }
}

/**
 * Battle end. On a win, every party member counts one win off its recharge (not the battle it used the move in), and
 * the move's PP refills when the recharge is done.
 */
export function erAdvanceDisassemblyCooldowns(isVictory: boolean): void {
  if (isVictory) {
    for (const pokemon of globalScene.getPlayerParty()) {
      const data = pokemon.customPokemonData;
      if (data.erDisassemblyCooldown <= 0 || startedThisBattle.has(pokemon)) {
        continue;
      }
      data.erDisassemblyCooldown--;
      if (data.erDisassemblyCooldown === 0) {
        const move = pokemon.moveset.find(m => m?.moveId === DISASSEMBLY_OVERRIDE_MOVE_ID);
        if (move) {
          move.ppUsed = 0;
        }
      }
    }
  }
  startedThisBattle.clear();
}
