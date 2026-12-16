/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */
// Player report: "getting hit raises a stat" abilities (Stamina) looped forever with
// Retribution Blow (each triggered Hyper Beam hit raised Defense again, which fired
// another Hyper Beam), and two Egoist holders set each other off the same way.
import { globalScene } from "#app/global-scene";
import { ER_SUPEREGO_ABILITY_ID } from "#data/elite-redux/abilities/newcomer-signature-abilities";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";
const RETRIBUTION_BLOW = ER_ID_MAP.abilities[407] as AbilityId;
const EGOIST = ER_ID_MAP.abilities[555] as AbilityId;

describe.skipIf(!RUN)("ER stat-raise reactions never loop", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let hyperBeams = 0;
  let statPhases = 0;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    hyperBeams = 0;
    statPhases = 0;
    const pm = globalScene.phaseManager;
    const orig = pm.unshiftNew.bind(pm);
    vi.spyOn(pm, "unshiftNew").mockImplementation(((name: string, ...args: unknown[]) => {
      if (name === "MovePhase" && (args[2] as { moveId?: MoveId })?.moveId === MoveId.HYPER_BEAM) {
        hyperBeams++;
      }
      if (name === "StatStageChangePhase") {
        statPhases++;
      }
      if (hyperBeams > 20 || statPhases > 200) {
        throw new Error(`reaction loop: ${hyperBeams} Hyper Beams, ${statPhases} stat phases`);
      }
      return (orig as (...a: unknown[]) => unknown)(name, ...args);
    }) as typeof pm.unshiftNew);
    game.override
      .battleStyle("single")
      .criticalHits(false)
      .enemyMoveset(MoveId.SPLASH)
      .enemyLevel(100)
      .startingLevel(100);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Retribution Blow does not answer Stamina's on-hit Defense raise", async () => {
    game.override
      .ability(RETRIBUTION_BLOW)
      .enemyAbility(AbilityId.STAMINA)
      .enemySpecies(SpeciesId.MAGIKARP)
      .moveset([MoveId.TACKLE]);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);

    game.move.use(MoveId.TACKLE);
    await game.toEndOfTurn();

    expect(hyperBeams).toBe(0);
  });

  it("Retribution Blow still answers a foe's stat-boosting move, once", async () => {
    game.override
      .ability(RETRIBUTION_BLOW)
      .enemyAbility(AbilityId.STAMINA)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyMoveset(MoveId.SWORDS_DANCE)
      .moveset([MoveId.SPLASH]);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const enemy = game.field.getEnemyPokemon();

    game.move.use(MoveId.SPLASH);
    await game.toEndOfTurn();

    expect(hyperBeams).toBe(1);
    expect(enemy.getInverseHp()).toBeGreaterThan(0);
  });

  it.each([
    MoveId.CURSE,
    MoveId.HOWL,
    MoveId.ACUPRESSURE,
    MoveId.DRAGON_DANCE,
  ])("Retribution Blow answers %s exactly once", async move => {
    game.override
      .ability(RETRIBUTION_BLOW)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyMoveset(move)
      .moveset([MoveId.SPLASH]);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);

    game.move.use(MoveId.SPLASH);
    await game.toEndOfTurn();

    expect(hyperBeams).toBe(1);
  });

  it("doubles: each Retribution holder answers each boosting foe once, Stamina never", async () => {
    game.override
      .battleStyle("double")
      .ability(RETRIBUTION_BLOW)
      .enemyAbility(AbilityId.STAMINA)
      .enemySpecies(SpeciesId.MAGIKARP)
      .moveset([MoveId.SPLASH]);
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SNORLAX);

    game.move.use(MoveId.SPLASH, 0);
    game.move.use(MoveId.SPLASH, 1);
    await game.move.forceEnemyMove(MoveId.BULK_UP);
    await game.move.forceEnemyMove(MoveId.SWORDS_DANCE);
    await game.toEndOfTurn();

    expect(hyperBeams).toBe(4);
  });

  it("two Egoist holders do not copy each other forever", async () => {
    game.override.ability(EGOIST).enemyAbility(EGOIST).enemySpecies(SpeciesId.MAGIKARP).moveset([MoveId.SWORDS_DANCE]);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    game.move.use(MoveId.SWORDS_DANCE);
    await game.toEndOfTurn();

    expect(player.getStatStage(1)).toBe(2);
    expect(enemy.getStatStage(1)).toBe(2);
  });

  it("Egoist on both sides in doubles settles in one turn", async () => {
    game.override
      .battleStyle("double")
      .ability(EGOIST)
      .enemyAbility(EGOIST)
      .enemySpecies(SpeciesId.MAGIKARP)
      .moveset([MoveId.SWORDS_DANCE, MoveId.SPLASH]);
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SNORLAX);

    game.move.use(MoveId.SWORDS_DANCE, 0);
    game.move.use(MoveId.SPLASH, 1);
    await game.toEndOfTurn();

    expect(statPhases).toBeLessThan(20);
  });

  it("two Egoist + Superego holders settle in one turn", async () => {
    const superego = ER_SUPEREGO_ABILITY_ID as AbilityId;
    game.override
      .ability(EGOIST)
      .passiveAbility(superego)
      .enemyAbility(EGOIST)
      .enemyPassiveAbility(superego)
      .enemySpecies(SpeciesId.MAGIKARP)
      .moveset([MoveId.SWORDS_DANCE]);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);

    game.move.use(MoveId.SWORDS_DANCE);
    await game.toEndOfTurn();

    expect(statPhases).toBeLessThan(20);
  });
});
