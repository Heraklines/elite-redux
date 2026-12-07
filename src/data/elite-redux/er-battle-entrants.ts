/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Send-out order per side per battle, for the `battle.entrant-ordinal` condition. Stored in the persisted,
// per-mon-idempotent per-battle relic state (er-relic-battle-state), so it re-arms each battle and a reload's
// re-summon does not advance the count. Leads are recorded in field-slot order, the same rule Cursed Idol uses.

import { globalScene } from "#app/global-scene";
import { erBattleEntrantOrdinal } from "#data/elite-redux/er-relic-battle-state";
import type { Pokemon } from "#field/pokemon";

function entrantKey(pokemon: Pokemon): string {
  return `entrant:${pokemon.isPlayer() ? "player" : "enemy"}`;
}

/**
 * Records `pokemon` (after every active Pokemon in a lower field slot of its side that is not recorded yet) as an
 * entrant of the current battle and returns its 1-based send-out number. Idempotent per Pokemon.
 */
export function erRecordBattleEntrant(pokemon: Pokemon): number {
  const key = entrantKey(pokemon);
  const field = (pokemon.isPlayer() ? globalScene.getPlayerField() : globalScene.getEnemyField()).filter(p =>
    p?.isActive(true),
  );
  for (const mon of field) {
    if (mon === pokemon) {
      break;
    }
    erBattleEntrantOrdinal(key, mon.id);
  }
  return erBattleEntrantOrdinal(key, pokemon.id).ordinal;
}
