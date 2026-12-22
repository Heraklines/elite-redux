/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";

/**
 * `wave:turn` of the current battle, for once-per-turn bookkeeping. Every wave restarts at turn 1, so the
 * turn number alone repeats across waves.
 */
export function turnKey(): string {
  const battle = globalScene.currentBattle;
  return `${battle?.waveIndex ?? 0}:${battle?.turn ?? 0}`;
}
