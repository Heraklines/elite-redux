import { Egg } from "#data/egg";
import { EggHatchData } from "#data/egg-hatch-data";
import { EggSourceType } from "#enums/egg-source-types";
import { EggTier } from "#enums/egg-type";
import { EggLapsePhase } from "#phases/egg-lapse-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, describe, expect, it, vi } from "vitest";

describe("skipped egg hatching", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
    game = new GameManager(phaserGame);
  });

  it("lets frames through, keeps every egg until the end and hatches the same Pokemon", async () => {
    await game.importData("./test/utils/saves/everything.prsv");
    const eggs = [1, 2, 3].map(
      id => new Egg({ id: id * 1000, tier: EggTier.COMMON, sourceType: EggSourceType.GACHA_MOVE, pulled: false }),
    );
    game.scene.gameData.eggs = [...eggs];
    const describeMon = (p: {
      species: { speciesId: number };
      ivs: number[];
      shiny: boolean;
      abilityIndex: number;
    }) => [p.species.speciesId, p.ivs, p.shiny, p.abilityIndex];
    const expected = eggs.map(egg => describeMon(egg.generatePlayerPokemon()));
    const phase = new EggLapsePhase();
    // Every egg overruns its slice.
    let clock = 0;
    const now = vi.spyOn(performance, "now").mockImplementation(() => (clock += 100));

    const frame = vi.spyOn(globalThis, "requestAnimationFrame");
    const done = phase.hatchEggsSkipped([...eggs]);

    expect(game.scene.gameData.eggs).toHaveLength(3);
    expect(game.scene.disableMenu).toBe(true);
    await done;
    now.mockRestore();
    // It waits for drawn frames, not only for timers.
    expect(frame.mock.calls.length).toBeGreaterThanOrEqual(3);
    frame.mockRestore();
    expect(game.scene.gameData.eggs).toHaveLength(0);
    expect(game.scene.disableMenu).toBe(false);
    // biome-ignore lint/suspicious/noExplicitAny: reading the private hatch list
    expect((phase as any).eggHatchData.map((d: any) => describeMon(d.pokemon))).toEqual(expected);
  });

  it("keeps an egg that fails to hatch, hatches the rest and gives the menu back", async () => {
    const eggs = [4, 5, 6].map(
      id => new Egg({ id: id * 1000, tier: EggTier.COMMON, sourceType: EggSourceType.GACHA_MOVE, pulled: false }),
    );
    game.scene.gameData.eggs = [...eggs];
    const setDex = EggHatchData.prototype.setDex;
    let calls = 0;
    vi.spyOn(EggHatchData.prototype, "setDex").mockImplementation(function (this: EggHatchData) {
      if (++calls === 2) {
        throw new Error("bad egg");
      }
      setDex.call(this);
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const rng = Phaser.Math.RND.state();
    const phase = new EggLapsePhase();

    await phase.hatchEggsSkipped([...eggs]);

    // The failed egg's seed must not stay active, and it must not show up as hatched.
    expect(Phaser.Math.RND.state()).toBe(rng);
    // biome-ignore lint/suspicious/noExplicitAny: reading the private hatch list
    expect((phase as any).eggHatchData).toHaveLength(2);

    expect(game.scene.gameData.eggs).toEqual([eggs[1]]);
    expect(game.scene.disableMenu).toBe(false);
    vi.restoreAllMocks();
  });
});
