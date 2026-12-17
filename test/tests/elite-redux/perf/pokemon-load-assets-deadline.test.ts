// Pokemon.loadAssets waits up to 10 s of REAL time for its battle atlas. It used to count 100 scene-timer polls,
// and scene timers are sped up by the game speed, so at 5x it gave up after ~2 s and the Pokemon appeared as the
// Substitute placeholder until the atlas landed. The test fires the poll timer by hand.
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Pokemon.loadAssets sprite wait", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.battleStyle("single");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps waiting for a slow battle atlas until 10 s of real time pass, at any game speed", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    const scene = game.scene;
    const mon = scene.getPlayerPokemon()!;
    scene.gameSpeed = 5;

    // The front sprite is cached; the back battle atlas is still downloading.
    const realExists = scene.textures.exists.bind(scene.textures);
    vi.spyOn(scene.textures, "exists").mockImplementation((key: string) => !key.includes("back") && realExists(key));
    vi.spyOn(scene.load, "isLoading").mockReturnValue(true);

    const start = Date.now();
    let now = start;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    // Capture the looping poll timers instead of letting the clock run them.
    const polls: (() => void)[] = [];
    const poll = () => {
      for (const p of polls) {
        p();
      }
    };
    const realAddEvent = scene.time.addEvent.bind(scene.time);
    vi.spyOn(scene.time, "addEvent").mockImplementation(config => {
      const cfg = config as Phaser.Types.Time.TimerEventConfig;
      if (cfg.loop && cfg.callback) {
        polls.push(cfg.callback as () => void);
        return { remove: () => {} } as Phaser.Time.TimerEvent;
      }
      return realAddEvent(config);
    });

    let settled = false;
    const loading = mon.loadAssets().then(() => {
      settled = true;
    });
    const flush = async () => {
      for (let i = 0; i < 20; i++) {
        await Promise.resolve();
      }
    };

    // Far more polls than the old 100-poll limit, with no real time passing: still waiting.
    for (let i = 0; i < 150; i++) {
      poll();
      await flush();
    }
    expect(polls.length).toBeGreaterThan(0);
    expect(settled).toBe(false);

    now = start + 10_001;
    poll();
    await loading;
    expect(settled).toBe(true);
  });
});
