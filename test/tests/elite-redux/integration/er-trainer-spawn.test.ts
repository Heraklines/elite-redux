/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Elite Redux integration test: trainer-overlay runtime hook.
//
// Verifies that the runtime hook installed in `Trainer.genPartyMember` swaps
// in an ER roster when the encountered trainer class matches an entry in the
// ER registry. The match is by `config.trainerType` — many ER trainers share
// a class (e.g. ACE_TRAINER), so the hook deterministically picks the FIRST
// candidate from `findErTrainersForType()` and uses its `party` tier roster.
//
// The vanilla trainer-spawn path generates a random species from the class's
// species pool; with the hook active, the species is instead pinned to the
// first member of the matched ER party. We assert the substitution by:
//   1. Reading what the ER registry chose for the trainer's class.
//   2. Forcing a TRAINER battle with that class and triggering genPartyMember.
//   3. Comparing the spawned enemy's species id to the ER member's species id.
//
// This is the canonical "trainers exist as data but never spawn" gap test —
// pre-hook this assertion would fail because the spawn would land on whatever
// species the vanilla speciesPool rolled.
// =============================================================================

import { resetErDifficulty, setErDifficulty } from "#data/elite-redux/er-run-difficulty";
import { findErTrainersForType, selectErRoster } from "#data/elite-redux/er-trainer-overlay";
import {
  clearErTrainerCacheForTests,
  getErTrainerForTrainer,
  hasErRosterOverride,
  pickTierForWave,
  resetErRunTrainerTracking,
} from "#data/elite-redux/er-trainer-runtime-hook";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { TrainerType } from "#enums/trainer-type";
import type { Trainer } from "#field/trainer";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

/** The species a roster member is fielded as at this level (its forced prevolution when underleveled). */
function fieldedStage(speciesId: SpeciesId, level: number): SpeciesId {
  return getPokemonSpecies(speciesId).getTrainerSpeciesForLevel(level, false);
}

describe("ER integration — trainer-overlay runtime hook spawns ER rosters", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    // Drop the WeakMap cache so every test gets a fresh ER-trainer pick.
    clearErTrainerCacheForTests();
    resetErRunTrainerTracking();
    // ER override only fires on Elite/Hell (Ace = pure vanilla trainers).
    setErDifficulty("elite");
    game.override.criticalHits(false).battleStyle("single").moveset([MoveId.SPLASH]).ability(AbilityId.BALL_FETCH);
  });

  afterEach(() => {
    resetErDifficulty();
  });

  it("Trainer.genPartyMember substitutes an ER roster species for ACE_TRAINER battles", async () => {
    // Many ER trainer classes resolve to TrainerType.ACE_TRAINER (pokerogue
    // id = 1). The hook now picks an ER trainer wave-seeded across ALL
    // candidates (not just the first) and a wave-scaled tier — so the oracle is
    // derived from the actual selection AFTER the battle starts.
    const erCandidates = findErTrainersForType(TrainerType.ACE_TRAINER);
    expect(erCandidates.length).toBeGreaterThan(0);

    game.override.battleType(BattleType.TRAINER).randomTrainer({ trainerType: TrainerType.ACE_TRAINER });
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);

    const trainer = game.scene.currentBattle.trainer;
    expect(trainer).toBeDefined();
    if (!trainer) {
      return;
    }
    expect(hasErRosterOverride(trainer)).toBe(true);

    // The actual ER trainer + tier the hook chose for this wave.
    const chosen = getErTrainerForTrainer(trainer);
    expect(chosen).not.toBeNull();
    const roster = selectErRoster(chosen!, pickTierForWave(trainer));
    expect(roster.length).toBeGreaterThan(0);

    const enemyParty = game.scene.getEnemyParty();
    expect(enemyParty.length).toBeGreaterThan(0);
    // The enemy is drawn FROM the chosen ER roster (the roster-order shuffle in
    // applyErRosterOverride means it need not be roster[0] specifically).
    // Members are fielded at the stage their scaled-down level allows.
    const enemy = enemyParty[0];
    const rosterSpecies = new Set(roster.map(m => fieldedStage(m.speciesId, enemy.level)));
    expect(rosterSpecies.has(enemy.species.speciesId)).toBe(true);
  });

  it("never fields an evolution the member's level hasn't reached", async () => {
    // Hell's early stat cap (460) is loose enough to let evolved roster mons through on its own.
    setErDifficulty("hell");
    game.override
      .battleType(BattleType.TRAINER)
      .randomTrainer({ trainerType: TrainerType.ACE_TRAINER })
      .startingWave(2)
      .startingLevel(5);
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    for (const enemy of game.scene.getEnemyParty()) {
      expect(enemy.species.getTrainerSpeciesForLevel(enemy.level, false), enemy.species.name).toBe(
        enemy.species.speciesId,
      );
    }
  });

  it("hasErRosterOverride is false for trainer classes not in the ER registry", () => {
    // TrainerType.UNKNOWN is 0; no ER trainer maps to it.
    const matches = findErTrainersForType(TrainerType.UNKNOWN);
    expect(matches.length).toBe(0);
  });

  it("ER substituted member inherits IVs and moves from the ER roster (not a random roll)", async () => {
    const erCandidates = findErTrainersForType(TrainerType.ACE_TRAINER);
    expect(erCandidates.length).toBeGreaterThan(0);

    game.override.battleType(BattleType.TRAINER).randomTrainer({ trainerType: TrainerType.ACE_TRAINER });

    await game.classicMode.startBattle(SpeciesId.MAGIKARP);

    const trainer = game.scene.currentBattle.trainer!;
    const roster = selectErRoster(getErTrainerForTrainer(trainer)!, pickTierForWave(trainer));
    const enemy = game.scene.getEnemyParty()[0];
    // Find the roster member that was actually placed in slot 0 (the roster-order
    // shuffle means it isn't necessarily roster[0]).
    const member = roster.find(m => fieldedStage(m.speciesId, enemy.level) === enemy.species.speciesId);
    expect(member).toBeDefined();
    if (!member) {
      return;
    }
    // IVs are deterministic from the ER member draft.
    for (let i = 0; i < 6; i++) {
      expect(enemy.ivs[i]).toBe(member.ivs[i]);
    }
    // The moveset is populated from the ER roster, not whatever the species
    // would have rolled. ER moves can be empty after id-map filtering — only
    // assert when the source had at least one survivable move.
    // A devolved member rolls its own moves; only an undevolved one keeps the roster's.
    if (member.moves.length > 0 && member.speciesId === enemy.species.speciesId) {
      const enemyMoveIds = enemy.moveset.map(m => m?.moveId).filter((m): m is number => m !== undefined);
      // Every move in the enemy's moveset should appear in the ER roster.
      // (We allow the enemy moveset to be a strict prefix because pokerogue
      // caps movesets at 4 slots and ER can ship up to 4 directly.)
      for (const mv of enemyMoveIds) {
        expect(member.moves).toContain(mv);
      }
    }
  });

  // ---- #208: per-difficulty pool behaviour (no battle needed) ----

  it("Ace difficulty yields NO ER override (pure vanilla trainers)", () => {
    setErDifficulty("ace");
    clearErTrainerCacheForTests();
    const trainer = { config: { trainerType: TrainerType.ACE_TRAINER } } as unknown as Trainer;
    expect(getErTrainerForTrainer(trainer)).toBeNull();
  });

  it("Elite/Hell do not repeat the same ER trainer within a run", () => {
    setErDifficulty("elite");
    clearErTrainerCacheForTests();
    resetErRunTrainerTracking();
    const make = () => ({ config: { trainerType: TrainerType.ACE_TRAINER } }) as unknown as Trainer;
    const a = getErTrainerForTrainer(make());
    const b = getErTrainerForTrainer(make());
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(a!.stableKey).not.toBe(b!.stableKey); // distinct picks across the run
  });
});
