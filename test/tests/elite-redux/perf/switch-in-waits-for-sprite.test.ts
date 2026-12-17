// A reserve whose battle atlas is not cached yet used to be thrown out while loadAssets was still running, so it
// showed the Substitute placeholder until the atlas landed. The switch-in now waits for that load first.
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { SwitchType } from "#enums/switch-type";
import { Pokemon } from "#field/pokemon";
import { SummonPhase } from "#phases/summon-phase";
import { SwitchSummonPhase } from "#phases/switch-summon-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Switch-in waits for the battle sprite", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not summon an uncached reserve until its assets have loaded", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP, SpeciesId.FEEBAS);
    const reserve = game.scene.getPlayerParty()[1];

    // The reserve's atlas is "still downloading": its load only settles when the test says so.
    let finishLoad: () => void = () => {};
    let loadSettled = false;
    const realLoad = Pokemon.prototype.loadAssets;
    vi.spyOn(Pokemon.prototype, "loadAssets").mockImplementation(function (this: Pokemon, ...args) {
      if (this !== reserve) {
        return realLoad.apply(this, args);
      }
      return new Promise<void>(resolve => {
        finishLoad = () => {
          loadSettled = true;
          resolve();
        };
      });
    });
    let summonedBeforeLoad = false;
    let summoned = false;
    const realSummon = SummonPhase.prototype.summon;
    vi.spyOn(SummonPhase.prototype, "summon").mockImplementation(function (this: SummonPhase) {
      if (this instanceof SwitchSummonPhase) {
        summoned = true;
        summonedBeforeLoad ||= !loadSettled;
      }
      return realSummon.call(this);
    });

    game.doSwitchPokemon(1);
    setTimeout(() => finishLoad(), 500);
    await game.toNextTurn();

    expect(summoned).toBe(true);
    expect(summonedBeforeLoad).toBe(false);
    expect(game.field.getPlayerPokemon()).toBe(reserve);
  });

  /** Hold the reserve's load open and record whether the switch summoned it, and whether before the load ended. */
  const holdReserveLoad = (reserve: Pokemon) => {
    const state = { summoned: false, summonedBeforeLoad: false, loadSettled: false, finishLoad: () => {} };
    const realLoad = Pokemon.prototype.loadAssets;
    vi.spyOn(Pokemon.prototype, "loadAssets").mockImplementation(function (this: Pokemon, ...args) {
      if (this !== reserve) {
        return realLoad.apply(this, args);
      }
      return new Promise<void>(resolve => {
        state.finishLoad = () => {
          state.loadSettled = true;
          resolve();
        };
      });
    });
    const realSummon = SummonPhase.prototype.summon;
    vi.spyOn(SummonPhase.prototype, "summon").mockImplementation(function (this: SummonPhase) {
      if (this instanceof SwitchSummonPhase) {
        state.summoned = true;
        state.summonedBeforeLoad ||= !state.loadSettled;
      }
      return realSummon.call(this);
    });
    return state;
  };

  it("still summons when the load never finishes, at the real-time cap", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP, SpeciesId.FEEBAS);
    const reserve = game.scene.getPlayerParty()[1];
    const state = holdReserveLoad(reserve);
    // Fire the 10 s cap early instead of waiting for it.
    const realSetTimeout = globalThis.setTimeout;
    let capArmed = false;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
      if (ms === 10_000) {
        capArmed = true;
        return realSetTimeout(fn, 200);
      }
      return realSetTimeout(fn, ms, ...rest);
    }) as typeof setTimeout);

    game.doSwitchPokemon(1);
    await game.toNextTurn();

    expect(capArmed).toBe(true);
    expect(state.loadSettled).toBe(false);
    expect(state.summoned).toBe(true);
    expect(game.field.getPlayerPokemon()).toBe(reserve);
  });

  it("keeps the old timing in Showdown (both clients summon in step)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP, SpeciesId.FEEBAS);
    const reserve = game.scene.getPlayerParty()[1];
    const state = holdReserveLoad(reserve);
    game.scene.gameMode.isShowdown = true;

    game.doSwitchPokemon(1);
    setTimeout(() => state.finishLoad(), 500);
    await game.phaseInterceptor.to("SwitchSummonPhase");
    game.scene.gameMode.isShowdown = false;
    await game.toNextTurn();

    expect(state.summonedBeforeLoad).toBe(true);
  });

  it("summons a reserve that was parked under a modal phase when its load finished, once it is current again", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP, SpeciesId.FEEBAS);
    const reserve = game.scene.getPlayerParty()[1];
    const phase = new SwitchSummonPhase(SwitchType.SWITCH, 0, 1, false, true);
    const summon = vi.spyOn(phase, "summon").mockImplementation(() => {});
    vi.spyOn(game.scene.textures, "exists").mockReturnValue(false);
    const phases = game.scene.phaseManager;
    let modalOpen = true;
    // overridePhase leaves the switch phase in standby under the modal, and resuming it does not restart it.
    vi.spyOn(phases, "getCurrentPhase").mockImplementation(() => (modalOpen ? ({} as never) : phase));
    vi.spyOn(phases, "getStandbyPhase").mockImplementation(() => (modalOpen ? phase : null));

    (phase as unknown as { summonWhenSpriteReady(p: unknown, a: Promise<void>): void }).summonWhenSpriteReady(
      reserve,
      Promise.resolve(),
    );
    await new Promise(resolve => setTimeout(resolve, 150));
    expect(summon).not.toHaveBeenCalled();

    modalOpen = false;
    await new Promise(resolve => setTimeout(resolve, 250));
    expect(summon).toHaveBeenCalledTimes(1);
  });
});
