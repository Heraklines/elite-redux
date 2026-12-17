// Direct guards for the performance shortcuts: the speed sort's ability-source cache (off under Moody),
// arena.terrainType with and without terrain, and BattleScene.getField's full-side fast path.
import { getMoodyModeState, initializeMoodyModeState, resetMoodyModeState } from "#data/elite-redux/moody/moody-state";
import { TerrainType } from "#data/terrain";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { getActiveAbilitySourceCache } from "#field/active-ability-source-cache";
import { Pokemon } from "#field/pokemon";
import { EnemyCommandPhase } from "#phases/enemy-command-phase";
import { GameManager } from "#test/framework/game-manager";
import { sortInSpeedOrder } from "#utils/speed-order";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Performance shortcuts", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("triple")
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
  });

  afterEach(() => {
    resetMoodyModeState();
    vi.restoreAllMocks();
  });

  /** Whether each Speed read inside one sort ran under the shared ability-source cache. */
  const cacheSeenBySpeedReads = (): boolean[] => {
    const seen: boolean[] = [];
    const real = Pokemon.prototype.getEffectiveStat;
    const spy = vi.spyOn(Pokemon.prototype, "getEffectiveStat").mockImplementation(function (this: Pokemon, ...args) {
      if (args[0] === Stat.SPD) {
        seen.push(getActiveAbilitySourceCache() !== null);
      }
      return real.apply(this, args);
    });
    sortInSpeedOrder(game.scene.getField(true));
    spy.mockRestore();
    return seen;
  };

  it("shares one ability-source lookup per sort, but not under Moody, and never outside the sort", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU, SpeciesId.RAICHU, SpeciesId.PICHU);

    const plain = cacheSeenBySpeedReads();
    expect(plain.length).toBeGreaterThan(0);
    expect(plain.every(Boolean)).toBe(true);
    expect(getActiveAbilitySourceCache()).toBeNull();

    initializeMoodyModeState("perf-paths");
    expect(getMoodyModeState()).not.toBeNull();
    const moody = cacheSeenBySpeedReads();
    expect(moody.length).toBeGreaterThan(0);
    expect(moody.some(Boolean)).toBe(false);
  });

  it("reports terrain as before: none without terrain, the terrain type with it", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU, SpeciesId.RAICHU, SpeciesId.PICHU);
    const arena = game.scene.arena;

    arena.trySetTerrain(TerrainType.NONE, false);
    expect(arena.terrain).toBeFalsy();
    expect(arena.terrainType).toBe(TerrainType.NONE);

    arena.trySetTerrain(TerrainType.ELECTRIC, false);
    expect(arena.terrainType).toBe(TerrainType.ELECTRIC);

    // Suppression still hides a set terrain.
    vi.spyOn(arena, "isFieldEffectSuppressed").mockReturnValue(true);
    expect(arena.terrainType).toBe(TerrainType.NONE);
  });

  it("getField gives the same array from the full-side fast path and the padded path", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU, SpeciesId.RAICHU, SpeciesId.PICHU);
    const scene = game.scene;
    const full = scene.getField();
    expect(full).toEqual([...scene.getPlayerField(), ...scene.getEnemyField()]);
    expect(full).toHaveLength(6);
    expect(scene.getField(true)).toEqual(full.filter(p => p?.isActive()));

    // A fainted foe leaves the field: the padded path must keep its slot index (undefined hole).
    const foe = scene.getEnemyField()[1];
    foe.hp = 0;
    foe.leaveField(true, true, true);
    const gapped = scene.getField();
    expect(gapped).toHaveLength(6);
    expect(gapped.indexOf(scene.getEnemyField()[0])).toBe(3);
    expect(scene.getField(true).every(p => p.isActive())).toBe(true);
  });

  it("closes the enemy AI's ability cache before its phase ends (the next phases start inside end())", async () => {
    game.override.moveset([MoveId.SPLASH]).enemyMoveset([MoveId.TACKLE, MoveId.GROWL]);
    await game.classicMode.startBattle(SpeciesId.PIKACHU, SpeciesId.RAICHU, SpeciesId.PICHU);
    const openAtEnd: boolean[] = [];
    const realEnd = EnemyCommandPhase.prototype.end;
    vi.spyOn(EnemyCommandPhase.prototype, "end").mockImplementation(function (this: EnemyCommandPhase) {
      openAtEnd.push(getActiveAbilitySourceCache() !== null);
      return realEnd.call(this);
    });

    for (let i = 0; i < 3; i++) {
      game.move.select(MoveId.SPLASH, i);
    }
    await game.toNextTurn();

    expect(openAtEnd).toHaveLength(3);
    expect(openAtEnd.some(Boolean)).toBe(false);
  });
});
