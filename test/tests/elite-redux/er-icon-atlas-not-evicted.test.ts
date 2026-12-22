// Menu icons shared the battle-sprite texture limit and were evicted under it; the egg summary then drew the
// missing-texture tile.
import { BattleScene } from "#app/battle-scene";
import { globalScene, initGlobalScene } from "#app/global-scene";
import { ErPokemonTextureLru } from "#data/elite-redux/er-sprite-lru";
import { HatchedPokemonContainer } from "#ui/hatched-pokemon-container";
import Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";

it("a track that fails to download is not requested again without end", () => {
  const load = Object.assign(new Phaser.Events.EventEmitter(), { isLoading: () => true });
  const scene = Object.assign(Object.create(BattleScene.prototype), {
    bgmCache: new Set(),
    cache: { audio: { exists: () => false } },
    load,
    loadBgm: vi.fn(),
  }) as BattleScene;
  scene.playSoundWithoutBgm("evolution");
  load.emit("complete");
  load.emit("complete");
  expect(scene.loadBgm).toHaveBeenCalledOnce();
});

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
  function showUnloadedIcon(baseKey = "er_icon__mon") {
    const load = Object.assign(new Phaser.Events.EventEmitter(), { isLoading: () => true });
    const loadPokemonAtlas = vi.fn();
    initGlobalScene({
      load,
      loadPokemonAtlas,
      textures: { exists: () => false },
      pendingLoadKeys: () => new Set(),
    } as unknown as BattleScene);
    // Like Phaser, a texture that is not loaded draws as __MISSING with no named frames.
    const loaded = new Set(["pokemon_icons_1"]);
    const icon = {
      scene: {},
      texture: { key: "" },
      frame: { name: "" },
      setTexture: vi.fn((key: string) => {
        icon.texture.key = loaded.has(key) ? key : "__MISSING";
        icon.frame.name = "__BASE";
      }),
      setFrame: vi.fn((name: string) => {
        icon.frame.name = icon.texture.key === "__MISSING" ? "__BASE" : name;
      }),
      setVisible: vi.fn(),
    };
    const species = {
      name: "Mon",
      speciesId: 1,
      getIconAtlasKey: (formIndex: number) => (formIndex === 0 ? baseKey : "er_icon__mon"),
      getIconId: () => "0001.png",
    };
    const prototype = HatchedPokemonContainer.prototype as unknown as { checkIconId: () => void };
    const container = { icon, species, checkIconId: prototype.checkIconId };
    (HatchedPokemonContainer.prototype as unknown as { showIcon: (...args: unknown[]) => void }).showIcon.call(
      container,
      false,
      1,
      false,
      0,
    );
    return { load, loaded, loadPokemonAtlas, icon };
  }

  it("are loaded before the egg summary draws them", () => {
    const { load, loaded, loadPokemonAtlas, icon } = showUnloadedIcon();
    expect(icon.setTexture).not.toHaveBeenCalled();
    expect(loadPokemonAtlas).toHaveBeenCalledWith("er_icon__mon", "elite-redux/mon/icon");
    loaded.add("er_icon__mon");
    load.emit("filecomplete-atlasjson-er_icon__mon");
    load.emit("complete");
    expect(icon.setTexture).toHaveBeenCalledExactlyOnceWith("er_icon__mon");
    expect(icon.setVisible).toHaveBeenLastCalledWith(true);
  });

  it.each([
    { base: "pokemon_icons_1", shown: true },
    { base: "er_icon__mon", shown: false },
  ])("fall back to the base icon $base when their atlas never arrives", ({ base, shown }) => {
    const { load, icon } = showUnloadedIcon(base);
    load.emit("complete");
    expect(icon.setTexture).toHaveBeenLastCalledWith(base);
    expect(icon.setVisible).toHaveBeenLastCalledWith(shown);
    expect(load.listenerCount("filecomplete-atlasjson-er_icon__mon")).toBe(0);
  });
});
