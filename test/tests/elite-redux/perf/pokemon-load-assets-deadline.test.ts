// Pokemon.loadAssets waits up to 10 s of REAL time for its battle atlas. It used to count 100 scene-timer polls,
// and scene timers are sped up by the game speed, so at 5x it gave up after ~2 s and the Pokemon appeared as the
// Substitute placeholder until the atlas landed. The test fires the poll timer by hand.
import { inFlightAtlasLoads } from "#data/pokemon-species";
import { SpeciesId } from "#enums/species-id";
import type { Pokemon } from "#field/pokemon";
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

  /** Back battle atlas "still downloading": loader busy, no texture, real clock and poll timers under test control. */
  const holdBackAtlas = (mon: Pokemon) => {
    const scene = game.scene;
    const realExists = scene.textures.exists.bind(scene.textures);
    vi.spyOn(scene.textures, "exists").mockImplementation((key: string) => !key.includes("back") && realExists(key));
    vi.spyOn(scene.load, "isLoading").mockReturnValue(true);
    const queued: string[] = [];
    const realQueue = scene.loadPokemonAtlas.bind(scene);
    vi.spyOn(scene, "loadPokemonAtlas").mockImplementation((key, ...rest) => {
      queued.push(key);
      return realQueue(key, ...rest);
    });
    const clock = { now: Date.now() };
    vi.spyOn(Date, "now").mockImplementation(() => clock.now);
    const polls: (() => void)[] = [];
    const realAddEvent = scene.time.addEvent.bind(scene.time);
    vi.spyOn(scene.time, "addEvent").mockImplementation(config => {
      const cfg = config as Phaser.Types.Time.TimerEventConfig;
      if (cfg.loop && cfg.callback) {
        polls.push(cfg.callback as () => void);
        return { remove: () => {} } as Phaser.Time.TimerEvent;
      }
      return realAddEvent(config);
    });
    // The headless mock loader drops listeners (and runs `once` at once); route them through a real emitter.
    const bus = new Phaser.Events.EventEmitter();
    vi.spyOn(scene.load, "on").mockImplementation((event, fn, ctx) => bus.on(event, fn, ctx) && scene.load);
    vi.spyOn(scene.load, "off").mockImplementation((event, fn, ctx) => bus.off(event, fn, ctx) && scene.load);
    vi.spyOn(scene.load, "once").mockImplementation((event, fn) => bus.once(event, fn) && scene.load);
    const backKey = mon.getBattleSpriteKey(true);
    inFlightAtlasLoads.delete(backKey);
    return {
      backKey,
      queued,
      bus,
      /** Wait for the call's poll timer, then pass the 10 s deadline. */
      timeOut: async () => {
        const seen = polls.length;
        await vi.waitFor(() => expect(polls.length).toBeGreaterThan(seen));
        clock.now += 10_001;
        for (const p of polls) {
          p();
        }
      },
      waitForPoll: async () => {
        const seen = polls.length;
        await vi.waitFor(() => expect(polls.length).toBeGreaterThan(seen));
      },
    };
  };

  it("keeps a timed-out atlas claimed until its file lands, so a second call does not queue it again", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    const mon = game.scene.getPlayerPokemon()!;
    const atlas = holdBackAtlas(mon);

    const first = mon.loadAssets();
    await atlas.timeOut();
    await first;
    expect(atlas.queued.filter(k => k === atlas.backKey)).toHaveLength(1);
    expect(inFlightAtlasLoads.has(atlas.backKey)).toBe(true);

    const second = mon.loadAssets();
    await atlas.timeOut();
    await second;
    expect(atlas.queued.filter(k => k === atlas.backKey)).toHaveLength(1);

    atlas.bus.emit(`filecomplete-atlasjson-${atlas.backKey}`, atlas.backKey);
    expect(inFlightAtlasLoads.has(atlas.backKey)).toBe(false);
  });

  it("stops waiting when the scene shuts down, and adds one late-atlas listener however often it is called", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    const mon = game.scene.getPlayerPokemon()!;
    const atlas = holdBackAtlas(mon);
    const lateEvent = `filecomplete-atlasjson-${atlas.backKey}`;

    for (let i = 0; i < 3; i++) {
      const loading = mon.loadAssets();
      await atlas.waitForPoll();
      game.scene.events.emit(Phaser.Scenes.Events.SHUTDOWN);
      await loading;
      expect(inFlightAtlasLoads.has(atlas.backKey)).toBe(false);
    }
    expect(atlas.bus.listenerCount(lateEvent)).toBe(1);
  });

  it("frees a timed-out atlas when the loader drains, even if its file never reports (a retry lost one file)", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    const mon = game.scene.getPlayerPokemon()!;
    const atlas = holdBackAtlas(mon);

    const loading = mon.loadAssets();
    await atlas.timeOut();
    await loading;
    expect(inFlightAtlasLoads.has(atlas.backKey)).toBe(true);

    atlas.bus.emit(Phaser.Loader.Events.COMPLETE);
    expect(inFlightAtlasLoads.has(atlas.backKey)).toBe(false);
  });
});
