// Closing the egg summary removed every animation not in the active keys, including the attack clips
// (`<key>__physical` and so on) that party members still use.
import type { BattleScene } from "#app/battle-scene";
import { globalScene, initGlobalScene } from "#app/global-scene";
import { EggSummaryUiHandler } from "#ui/egg-summary-ui-handler";
import { afterEach, describe, expect, it } from "vitest";

describe("EggSummaryUiHandler.clear", () => {
  const previous = globalScene;
  afterEach(() => initGlobalScene(previous));

  it("keeps a party member's sprite animations", () => {
    const entries: Record<string, object> = { pkmn__x: {}, pkmn__x__physical: {} };
    initGlobalScene({
      getActiveKeys: () => ["pkmn__x"],
      anims: { anims: { entries }, remove: (key: string) => delete entries[key] },
      cache: { audio: { entries: { entries: {} } } },
    } as unknown as BattleScene);
    const nothing = () => {};
    EggSummaryUiHandler.prototype.clear.call({
      scrollGridHandler: { reset: nothing },
      infoContainer: { hideDisplayPokemon: nothing },
      summaryContainer: { setVisible: nothing },
      pokemonIconsContainer: { removeAll: nothing },
      eggHatchBg: { setVisible: nothing },
      getUi: () => ({ hideTooltip: nothing }),
      eggHatchData: [],
      iconAnimHandler: { removeAll: nothing },
    } as unknown as EggSummaryUiHandler);
    expect(Object.keys(entries)).toEqual(["pkmn__x", "pkmn__x__physical"]);
  });
});
