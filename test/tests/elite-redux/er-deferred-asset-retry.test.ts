// Biome art used to give up on the first FILE_LOAD_ERROR (before the retry landed), and a permanent failure left the
// key marked in flight so it was never requested again.

import type { BattleScene } from "#app/battle-scene";
import { ensureBiomeCoreAssetsLoaded, ensureErBiomeBackgroundLoaded } from "#data/elite-redux/er-deferred-assets";
import { BiomeId } from "#enums/biome-id";
import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";

function fakeScene() {
  const textures = new Set<string>();
  const queued: string[] = [];
  const load = Object.assign(new Phaser.Events.EventEmitter(), {
    image: (key: string) => queued.push(key),
    atlas: (key: string) => queued.push(key),
    isLoading: () => true,
    start: () => {},
  });
  const scene = { load, textures: { exists: (k: string) => textures.has(k) } } as unknown as BattleScene;
  return { scene, load, textures, queued };
}

describe("deferred biome art", () => {
  it("waits for the retry before calling ready", () => {
    const { scene, load, textures, queued } = fakeScene();
    const ready = vi.fn();
    ensureBiomeCoreAssetsLoaded(scene, BiomeId.PLAINS, ready);
    for (const key of queued) {
      load.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key });
    }
    expect(ready).not.toHaveBeenCalled();
    for (const key of queued) {
      textures.add(key);
      load.emit(`filecomplete-image-${key}`);
    }
    load.emit(Phaser.Loader.Events.COMPLETE);
    expect(ready).toHaveBeenCalledTimes(1);
  });

  it("requests a background again after a permanent failure", () => {
    const { scene, load, queued } = fakeScene();
    const ready = vi.fn();
    ensureErBiomeBackgroundLoaded(scene, "er_bg_test", ready);
    load.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "er_bg_test" });
    load.emit(Phaser.Loader.Events.COMPLETE);
    ensureErBiomeBackgroundLoaded(scene, "er_bg_test", ready);
    expect(queued).toEqual(["er_bg_test", "er_bg_test"]);
    expect(ready).not.toHaveBeenCalled();
  });
});
