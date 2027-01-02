// A rejected asset load or account write used to leave the egg summary, a form change or a hatch waiting for good.
import type { BattleScene } from "#app/battle-scene";
import { globalScene, initGlobalScene } from "#app/global-scene";
import { EggHatchData } from "#data/egg-hatch-data";
import { PlayerPokemon } from "#field/pokemon";
import { EggSummaryPhase } from "#phases/egg-summary-phase";
import { afterEach, describe, expect, it, vi } from "vitest";

const fail = () => Promise.reject(new Error("boom"));

function useScene(gameData: object, extra: object = {}): void {
  initGlobalScene({ gameData, gameMode: { isDaily: false }, ...extra } as unknown as BattleScene);
}

describe("waiting asset loads have a failure path", () => {
  const previous = globalScene;
  afterEach(() => {
    initGlobalScene(previous);
    vi.restoreAllMocks();
  });

  it("still unlocks the egg move when the dex update fails", async () => {
    useScene({ setPokemonCaught: fail, updateSpeciesDexIvs: () => {}, setEggMoveUnlocked: async () => true });
    const data = new EggHatchData({ species: { speciesId: 1 }, ivs: [] } as unknown as PlayerPokemon, 0);
    await data.updatePokemon();
    expect(data.eggMoveUnlocked).toBe(true);
  });

  it("opens the egg summary when recording a hatch fails", async () => {
    const setModeForceTransition = vi.fn(async () => {});
    useScene({}, { ui: { setModeForceTransition }, fadeOutBgm: () => {} });
    const entry = { setDex: () => {}, updatePokemon: fail } as unknown as EggHatchData;
    await new EggSummaryPhase([entry]).start();
    expect(setModeForceTransition).toHaveBeenCalled();
  });

  it("finishes a form change when the dex write and the asset load fail", async () => {
    useScene({ setPokemonSeen: () => {}, setPokemonCaught: fail }, { updateModifiers: () => {} });
    const mon = {
      species: { forms: [], speciesId: 1 },
      summonData: {},
      compatibleTms: [],
      metBiome: 1,
      abilityIndex: 0,
      getTypes: () => [],
      getAllActiveAbilityAttrs: () => [],
      getSpeciesForm: () => ({ getAbilityCount: () => 3 }),
      generateName: () => {},
      rememberPreMegaForm: () => {},
      generateCompatibleTms: () => {},
      calculateStats: vi.fn(),
      updateInfo: async () => {},
      loadAssets: fail,
    };
    await PlayerPokemon.prototype.changeForm.call(mon as unknown as PlayerPokemon, { formKey: "x" } as never);
    expect(mon.calculateStats).toHaveBeenCalled();
  });
});
