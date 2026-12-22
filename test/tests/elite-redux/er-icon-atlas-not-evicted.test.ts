// Menu icons shared the battle-sprite texture limit and were evicted under it; the egg summary then drew the
// missing-texture tile.
import { BattleScene } from "#app/battle-scene";
import { globalScene, initGlobalScene } from "#app/global-scene";
import { ErPokemonTextureLru } from "#data/elite-redux/er-sprite-lru";
import { HatchedPokemonContainer } from "#ui/hatched-pokemon-container";
import Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("Pokemon icons", () => {
  const previous = globalScene;
  afterEach(() => initGlobalScene(previous));

  it("survive an eviction that takes every unused battle sprite", () => {
    const textures = new Set<string>();
    const scene = Object.assign(Object.create(BattleScene.prototype), {
      erPokemonTextureLru: new ErPokemonTextureLru(),
      erAtlasRetrying: new Set(),
      erAtlasPathByKey: new Map(),
      erAtlasUrlsByKey: new Map(),
      erAtlasRetried: new Set(),
      installErAtlasRetry: () => {},
      load: { atlas: (key: string) => textures.add(key), once: () => {} },
      textures: {
        exists: (k: string) => textures.has(k),
        get: () => ({ customData: {} }),
        remove: (k: string) => textures.delete(k),
      },
      anims: { exists: () => false },
    }) as BattleScene;
    const icons = Array.from({ length: 100 }, (_, i) => `er_icon__mon${i}`);
    for (const key of [...icons, "pkmn__battle"]) {
      scene.loadPokemonAtlas(key, key, false);
    }
    scene.evictUnusedPokemonTextures(0);
    expect([...textures]).toEqual(icons);
  });

  /** Run the egg summary's showIcon for a species whose icon atlas is not loaded yet. */
  function showUnloadedIcon() {
    const load = Object.assign(new Phaser.Events.EventEmitter(), { isLoading: () => true });
    const loadPokemonAtlas = vi.fn();
    initGlobalScene({
      load,
      loadPokemonAtlas,
      textures: { exists: () => false },
      pendingLoadKeys: () => new Set(),
    } as unknown as BattleScene);
    const icon = {
      scene: {},
      setTexture: vi.fn(),
      setFrame: vi.fn(),
      setVisible: vi.fn(),
      frame: { name: "0001.png" },
    };
    const container = {
      icon,
      species: { speciesId: 1, getIconAtlasKey: () => "er_icon__mon", getIconId: () => "0001.png" },
      checkIconId: vi.fn(),
    };
    (HatchedPokemonContainer.prototype as unknown as { showIcon: (...args: unknown[]) => void }).showIcon.call(
      container,
      false,
      0,
      false,
      0,
    );
    return { load, loadPokemonAtlas, icon, container };
  }

  it("are loaded before the egg summary draws them", () => {
    const { load, loadPokemonAtlas, icon } = showUnloadedIcon();
    expect(icon.setTexture).not.toHaveBeenCalled();
    expect(loadPokemonAtlas).toHaveBeenCalledWith("er_icon__mon", "elite-redux/mon/icon");
    load.emit("filecomplete-atlasjson-er_icon__mon");
    load.emit("complete");
    expect(icon.setTexture).toHaveBeenCalledExactlyOnceWith("er_icon__mon");
  });

  it("fall back to the base icon when their atlas never arrives", () => {
    const { load, icon, container } = showUnloadedIcon();
    load.emit("complete");
    expect(container.checkIconId).toHaveBeenCalledOnce();
    expect(icon.setVisible).toHaveBeenLastCalledWith(true);
    expect(load.listenerCount("filecomplete-atlasjson-er_icon__mon")).toBe(0);
  });
});
