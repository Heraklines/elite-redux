// Reading a stat under Moody Mode must not copy the save or re-parse it, and must still follow every change to it.
import {
  getMoodyCoordinatorBarrier,
  grantMoodySetCollectorBarrier,
} from "#data/elite-redux/moody/moody-coordinator-combat-state";
import {
  getMoodyModeSaveData,
  getMoodyModeState,
  initializeMoodyModeState,
  resetMoodyModeState,
  restoreMoodyModeState,
  setMoodyFormationEngineSaveData,
} from "#data/elite-redux/moody/moody-state";
import type { MoodyBoonInstance } from "#data/elite-redux/moody/moody-types";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("Moody stat reads", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  afterEach(() => {
    resetMoodyModeState();
    vi.restoreAllMocks();
  });

  it("does not copy the save, parses it once, and follows updates and loads", async () => {
    const game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.PIKACHU);
    const lead = game.scene.getPlayerParty()[0];
    const baseHp = lead.getMaxHp();
    const baseSpeed = lead.getStat(Stat.SPD);

    initializeMoodyModeState("stat-reads");
    const boons = getMoodyModeState()!.boons as MoodyBoonInstance[];
    for (const boonId of ["blood-market", "monotype-oath", "set-collector"]) {
      boons.push({
        instanceId: boonId,
        boonId,
        rank: 2,
        acquiredAtWave: 1,
        target: { pokemonIds: [lead.id], pokemonType: lead.getTypes()[0] },
      });
    }
    boons[0].progress = {
      counters: {},
      flags: {},
      values: { moodyRuntimeValuesV1: JSON.stringify({ bloodDebts: [{ pokemonId: String(lead.id), hpDebt: 7 }] }) },
    };
    const engine = (maxHpMultiplier: number) => ({
      version: 1 as const,
      stateJson: JSON.stringify({ maxHpAndDamage: { [String(lead.id)]: { maxHpMultiplier } } }),
    });
    boons[1].progress = {
      counters: {},
      flags: {},
      values: {
        __moodyLiveProjectionV1: JSON.stringify({
          version: 1,
          revision: 1,
          receipts: [],
          progression: { futureEnemyStatMultiplier: 1.5 },
        }),
      },
    };
    const enemy = game.scene.getEnemyParty()[0];
    setMoodyFormationEngineSaveData(engine(2));
    const enemyHp = enemy.getMaxHp();
    const expected = lead.getMaxHp();
    const enemyStats = [enemy.getStat(Stat.ATK), enemy.getStat(Stat.SPD)];
    expect(expected).toBeGreaterThan(baseHp);
    expect(lead.getStat(Stat.SPD)).toBe(baseSpeed);
    const saved = getMoodyModeSaveData()!;

    const clone = vi.spyOn(globalThis, "structuredClone");
    const parse = vi.spyOn(JSON, "parse");
    for (let read = 0; read < 100; read++) {
      expect(lead.getMaxHp()).toBe(expected);
      expect(enemy.getMaxHp()).toBe(enemyHp);
      expect([enemy.getStat(Stat.ATK), enemy.getStat(Stat.SPD)]).toEqual(enemyStats);
    }
    // The test runner parses source maps itself, so count only parses of this run's save strings.
    const saveParses = parse.mock.calls.filter(([text]) =>
      /maxHpAndDamage|bloodDebts|futureEnemyStatMultiplier/.test(String(text)),
    );
    expect(clone).not.toHaveBeenCalled();
    expect(saveParses.length).toBeLessThanOrEqual(1);
    vi.restoreAllMocks();
    expect(getMoodyModeSaveData()).toEqual(saved);

    boons[1].progress!.values!.__moodyLiveProjectionV1 = JSON.stringify({ version: 1, revision: 2, receipts: [] });
    expect(enemy.getMaxHp()).toBeLessThan(enemyHp);

    setMoodyFormationEngineSaveData(engine(1));
    const withoutFormation = lead.getMaxHp();
    expect(withoutFormation).toBeLessThan(expected);
    grantMoodySetCollectorBarrier(lead.id, 25);
    expect(getMoodyCoordinatorBarrier(lead.id)).toBe(25);
    expect(restoreMoodyModeState(saved)).toBe(true);
    expect(getMoodyCoordinatorBarrier(lead.id)).toBe(0);
    expect(lead.getMaxHp()).toBe(expected);
  });
});
