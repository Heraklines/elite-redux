/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Distorted Domain's room bookkeeping. Kept free of class imports so Pokemon.leaveField can call it without a cycle.

import { globalScene } from "#app/global-scene";
import {
  ER_DISTORTED_DOMAIN_ABILITY_ID,
  ER_ERROR_404_ABILITY_ID,
} from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import type { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import type { Pokemon } from "#field/pokemon";

/** The two rooms Distorted Domain (and Error 404) hold up while a holder is on the field. */
export const DOMAIN_ROOMS = [ArenaTagType.TRICK_ROOM, ArenaTagType.INVERSE_ROOM] as const;

export const domainRoom = (room: ArenaTagType) => {
  const tag = globalScene.arena.getTagOnSide(room, ArenaTagSide.BOTH);
  // Domain rooms have no turn limit; the Trick Room move and Twisted Dimensions do.
  return tag && tag.turnCount <= 0 ? tag : undefined;
};

/** An on-field Pokemon (other than `except`) that holds Distorted Domain or Error 404 right now. */
function otherDomainHolder(except: Pokemon): Pokemon | undefined {
  return globalScene
    .getField(true)
    .find(
      p =>
        p !== except
        && p.isActive(true)
        && (p.hasAbility(ER_DISTORTED_DOMAIN_ABILITY_ID as AbilityId)
          || p.hasAbility(ER_ERROR_404_ABILITY_ID as AbilityId)),
    );
}

/**
 * The domain rooms `pokemon` owns pass to another holder still on the field, or end. Called from Pokemon.leaveField
 * before summon data is reset (so a Traced or Skill Swapped domain is covered too), and when the ability is lost.
 */
export function erReleaseDomainRooms(pokemon: Pokemon): void {
  for (const room of DOMAIN_ROOMS) {
    const tag = domainRoom(room);
    if (tag?.sourceId !== pokemon.id) {
      continue;
    }
    const heir = otherDomainHolder(pokemon);
    if (heir) {
      (tag as { sourceId: number | undefined }).sourceId = heir.id;
    } else {
      globalScene.arena.removeTagOnSide(room, ArenaTagSide.BOTH);
    }
  }
}
