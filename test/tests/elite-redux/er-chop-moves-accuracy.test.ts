/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Verify Karate Chop / Cross Chop match the canonical Elite Redux 2.65 dex:
//   KARATE_CHOP: 90 / 100 / 10 ; CROSS_CHOP: 40 / 100 / 15 (2-hit double chops)
// (Karate Chop is a manual Nextdex override — the v2.65.3b ROM dump had 60/–/25,
// but the live Nextdex shows 90/100/10. Cross Chop's authoritative ER 2.65 dex
// entry in er-moves.ts:5800-5812 & init-elite-redux-c-source-corrections.ts:188-191
// is 40/100/15, 2 hits + high crit, not vanilla 100/80/5.)

import { allMoves } from "#data/data-lists";
import { MoveId } from "#enums/move-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, describe, expect, it } from "vitest";

describe("ER chop moves match the ROM", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
    void new GameManager(phaserGame);
  });

  it("Karate Chop = 90 / 100 / 10", () => {
    const m = allMoves[MoveId.KARATE_CHOP];
    console.log(`[chop] Karate Chop: power ${m.power}, acc ${m.accuracy}, pp ${m.pp}`);
    expect([m.power, m.accuracy, m.pp]).toEqual([90, 100, 10]);
  });

  it("Cross Chop = 40 / 100 / 15 (ER 2.65 dex double chops)", () => {
    const m = allMoves[MoveId.CROSS_CHOP];
    console.log(`[chop] Cross Chop: power ${m.power}, acc ${m.accuracy}, pp ${m.pp}`);
    expect([m.power, m.accuracy, m.pp]).toEqual([40, 100, 15]);
  });
});
