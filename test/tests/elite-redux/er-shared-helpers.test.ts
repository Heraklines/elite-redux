import type { BattleScene } from "#app/battle-scene";
import { globalScene, initGlobalScene } from "#app/global-scene";
import { loadErAtlasOnce } from "#data/elite-redux/er-form-sprite-redirect";
import { mapErType } from "#data/elite-redux/er-type-map";
import { PokemonType } from "#enums/pokemon-type";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

describe("shared ER helpers", () => {
  const realScene = globalScene;
  afterEach(() => vi.useRealTimers());
  afterAll(() => initGlobalScene(realScene));

  it("maps ER type ids", () => {
    const P = PokemonType;
    expect(Array.from({ length: 23 }, (_, i) => mapErType(i - 1))).toEqual([
      null,
      ...[P.NORMAL, P.FIGHTING, P.FIRE, P.ICE, P.ELECTRIC, P.BUG, P.FLYING, P.STEEL, P.GRASS, P.GROUND],
      ...[P.POISON, P.DARK, P.WATER, P.PSYCHIC, P.ROCK, P.DRAGON, P.GHOST, P.FAIRY],
      null,
      null,
      P.STELLAR,
      null,
    ]);
  });

  it.each(["complete", "error", "timeout"])("settles an atlas load on %s and removes its listeners", async outcome => {
    vi.useFakeTimers();
    const listeners = new Map<string, (file?: { key: string }) => void>();
    const loadPokemonAtlas = vi.fn();
    initGlobalScene({
      textures: { exists: () => false },
      loadPokemonAtlas,
      load: {
        on: (event: string, fn: () => void) => listeners.set(event, fn),
        off: (event: string) => listeners.delete(event),
        isLoading: () => true,
      },
    } as unknown as BattleScene);

    const first = loadErAtlasOnce(outcome, "path");
    expect(loadErAtlasOnce(outcome, "path")).toBe(first);
    expect(loadPokemonAtlas).toHaveBeenCalledTimes(1);

    if (outcome === "complete") {
      listeners.get(`filecomplete-atlasjson-${outcome}`)?.();
    } else if (outcome === "error") {
      listeners.get("loaderror")?.({ key: outcome });
    } else {
      vi.advanceTimersByTime(60_000);
    }
    await first;
    expect(listeners.size).toBe(0);
  });
});
