/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ErMoveId } from "#enums/er-move-id";
import { MoveId } from "#enums/move-id";

/** Moves Elite Redux 2.65-final tags "Light Based". A list, because every usable MoveFlags bit is taken. */
export const LIGHT_BASED_MOVES: ReadonlySet<number> = new Set<number>([
  MoveId.AURORA_BEAM,
  MoveId.SOLAR_BEAM,
  MoveId.CONFUSE_RAY,
  MoveId.LIGHT_SCREEN,
  MoveId.FLASH,
  MoveId.SYNTHESIS,
  MoveId.MOONLIGHT,
  MoveId.LUSTER_PURGE,
  MoveId.SIGNAL_BEAM,
  MoveId.POWER_GEM,
  MoveId.ENERGY_BALL,
  MoveId.MIRROR_SHOT,
  MoveId.FLASH_CANNON,
  MoveId.TECHNO_BLAST,
  MoveId.DAZZLING_GLEAM,
  MoveId.LIGHT_OF_RUIN,
  MoveId.SOLAR_BLADE,
  MoveId.SPOTLIGHT,
  MoveId.PHOTON_GEYSER,
  ErMoveId.SPARKLING_BARRAGE,
  ErMoveId.MERCULIGHT,
  ErMoveId.ARC_BLAST,
  ErMoveId.GLITTER_BEAM,
  ErMoveId.LUSTER_GLOW,
  ErMoveId.SPARKLING_BLAST,
  ErMoveId.SCORCHING_RAY,
]);
