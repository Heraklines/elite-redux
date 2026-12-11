/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { registerLiveTestHooks } from "#app/dev-tools/test-suite/live-test-hooks";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

interface Live {
  setAbility(side: string, ability: string): unknown;
  setMoves(side: string, moves: string[]): unknown;
  fireEntryAbilities(side: string): Promise<unknown>;
  useMove(index: number, timeoutMs?: number): Promise<unknown>;
}

describe("live test hooks use the real game paths", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let live: Live;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    registerLiveTestHooks();
    live = (window as unknown as { __erLive: Live }).__erLive;
  });

  it("fireEntryAbilities runs Intimidate through the phase queue", async () => {
    live.setAbility("player", "Intimidate");
    const done = live.fireEntryAbilities("player");
    await game.phaseInterceptor.to("StatStageChangePhase");
    await game.phaseInterceptor.to("CommandPhase");
    await done;
    expect(game.field.getEnemyPokemon().getStatStage(Stat.ATK)).toBe(-1);
  });

  it("useMove rejects at once when the move has no PP", async () => {
    live.setMoves("player", ["tackle", "growl"]);
    const mon = game.field.getPlayerPokemon();
    mon.moveset[0]!.ppUsed = mon.moveset[0]!.getMovePp();
    await expect(live.useMove(0, 500)).rejects.toThrow(/rejected/);
  });
});
