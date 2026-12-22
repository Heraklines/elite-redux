/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { BattleScene } from "#app/battle-scene";
import { getBiomeHasProps } from "#data/biome-props";
import { getErBiomeBackgroundTextureKeys } from "#data/elite-redux/er-biome-backgrounds";
import {
  type DeferredLegacyUiRecord,
  ER_BOOT_BIOMES,
  ER_BOOT_SHOP_KEEPERS,
  loadDeferredLegacyUiAssets,
  recordLegacyUiPreference,
  registerDeferredLegacyUiAsset,
  shouldPreloadLegacyUi,
} from "#data/elite-redux/er-boot-asset-config";
import { ER_MOBILE_DEFERRED_BGM_FILES } from "#data/elite-redux/er-mobile-performance";
import { BiomeId } from "#enums/biome-id";
import { enumValueToKey, getEnumValues } from "#utils/enums";
import { getCachedUrl } from "#utils/fetch-utils";
import Phaser from "phaser";
import erCustomItemsJson from "./er-custom-items.json";

// Re-export lightweight boot config helpers so existing callers/tests keep working.
export {
  ER_BOOT_BIOMES,
  ER_BOOT_SHOP_KEEPERS,
  loadDeferredLegacyUiAssets,
  recordLegacyUiPreference,
  registerDeferredLegacyUiAsset,
  shouldPreloadLegacyUi,
};
export type { DeferredLegacyUiRecord };

/**
 * Superset of `ER_MOBILE_DEFERRED_BGM_FILES` adding the non-title menu track and
 * short fanfare tracks so ALL non-title BGM/fanfares load seamlessly on first play
 * (or during Tier-1 post-title streaming) instead of blocking initial boot.
 */
export const ER_ALL_DEFERRED_BGM_FILES: ReadonlyMap<string, string> = new Map<string, string>([
  ...ER_MOBILE_DEFERRED_BGM_FILES.entries(),
  ["menu", "menu.mp3"],
  ["level_up_fanfare", "bw/level_up_fanfare.mp3"],
  ["item_fanfare", "bw/item_fanfare.mp3"],
  ["minor_fanfare", "bw/minor_fanfare.mp3"],
  ["heal", "bw/heal.mp3"],
  ["evolution_fanfare", "bw/evolution_fanfare.mp3"],
]);

/** Non-title battle/gacha/egg WAV SFX deferred to Tier-1 post-title preload + on-demand fallback. */
export const ER_DEFERRED_SE_KEYS: readonly string[] = [
  "hit",
  "hit_strong",
  "hit_weak",
  "stat_up",
  "stat_down",
  "faint",
  "flee",
  "low_hp",
  "exp",
  "level_up",
  "sparkle",
  "restore",
  "shine",
  "shing",
  "charge",
  "beam",
  "upgrade",
  "buy",
  "achv",
  "pb_rel",
  "pb_throw",
  "pb_bounce_1",
  "pb_bounce_2",
  "pb_move",
  "pb_catch",
  "pb_lock",
  "crit_throw",
  "pb_tray_enter",
  "pb_tray_ball",
  "pb_tray_empty",
  "egg_crack",
  "egg_hatch",
  "gacha_dial",
  "gacha_running",
  "gacha_dispense",
];

/** Non-default ROM weather overlay textures (fog_horizontal stays eager for BattleScene.create). */
export const ER_DEFERRED_WEATHER_SPRITES: readonly string[] = [
  "fog_diagonal",
  "ash",
  "bubble",
  "cloud",
  "rain",
  "sandstorm",
  "snow0",
  "snow1",
];

const DEFERRED_WEATHER_SET = new Set<string>(ER_DEFERRED_WEATHER_SPRITES);

/** All 66 standalone ER held/relic/gem/seed icons under `images/items/er/`. */
export const ER_DEFERRED_ITEM_ICON_KEYS: readonly string[] = [
  "er_life_orb",
  "er_assault_vest",
  "er_rocky_helmet",
  "er_field_medic",
  "er_warm_incubator",
  "er_blood_pact",
  "er_momentum_engine",
  "er_stormglass",
  "er_cartographers_lens",
  "er_trailblazers_mark",
  "er_merchants_seal",
  "er_gamblers_coin",
  "er_cell_battery",
  "er_absorb_bulb",
  "er_snowball",
  "er_luminous_moss",
  "er_weakness_policy",
  "er_expert_belt",
  "er_covert_cloak",
  "er_red_card",
  "er_eject_button",
  "er_heavy_duty_boots",
  "er_air_balloon",
  "er_safety_goggles",
  "er_clear_amulet",
  "er_ability_shield",
  "er_booster_energy",
  "er_throat_spray",
  "er_blunder_policy",
  "er_punching_glove",
  "er_muscle_band",
  "er_wise_glasses",
  "er_zoom_lens",
  "er_metronome",
  "er_eject_pack",
  "er_shed_shell",
  "er_adrenaline_orb",
  "er_room_service",
  "er_iron_ball",
  "er_float_stone",
  "er_sticky_barb",
  "er_smoke_ball",
  "er_mental_herb",
  "er_utility_umbrella",
  "er_electric_seed",
  "er_grassy_seed",
  "er_misty_seed",
  "er_psychic_seed",
  "er_normal_gem",
  "er_fire_gem",
  "er_water_gem",
  "er_electric_gem",
  "er_grass_gem",
  "er_ice_gem",
  "er_fighting_gem",
  "er_poison_gem",
  "er_ground_gem",
  "er_flying_gem",
  "er_psychic_gem",
  "er_bug_gem",
  "er_rock_gem",
  "er_ghost_gem",
  "er_dragon_gem",
  "er_dark_gem",
  "er_steel_gem",
  "er_fairy_gem",
];

/** Battle-info overlay images deferred to Tier-1 + BattleInfoOverlay.ensureAssets(). */
export const ER_DEFERRED_BATTLE_INFO_ASSETS: readonly (readonly [string, string])[] = [
  ["er_binfo_side_player", "side-player.png"],
  ["er_binfo_side_enemy", "side-enemy.png"],
  ["er_binfo_field", "field.png"],
  ["er_binfo_stats", "stats.png"],
  ["er_binfo_abilities", "abilities.png"],
  ["er_binfo_moves", "moves.png"],
  ["er_binfo_speed", "speed.png"],
  ["er_binfo_selector", "selector.png"],
  ["er_binfo_field_tile", "field-forest.png"],
  ["er_binfo_stat_up", "stat_up_arrow.png"],
  ["er_binfo_stat_down", "stat_down_arrow.png"],
  ["er_binfo_check", "check.png"],
];

const DEFERRED_ITEM_ICON_URLS = new Map<string, string>();
for (const key of ER_DEFERRED_ITEM_ICON_KEYS) {
  DEFERRED_ITEM_ICON_URLS.set(key, `images/items/er/${key}.png`);
}
{
  const catalog = erCustomItemsJson as Record<string, { customIconUrl?: string } | undefined>;
  for (const entry of Object.values(catalog)) {
    const url = (entry?.customIconUrl || "").trim();
    const match = url.match(/(?:^|\/)items\/custom\/([a-z0-9_-]{2,64}\.(?:png|webp))$/i);
    if (!match) {
      continue;
    }
    const filename = match[1];
    const texKey = filename.replace(/\.(?:png|webp)$/i, "").toLowerCase();
    if (!DEFERRED_ITEM_ICON_URLS.has(texKey)) {
      DEFERRED_ITEM_ICON_URLS.set(texKey, `images/items/custom/${filename}`);
    }
  }
}

export function getDeferredItemIconPath(textureKey: string): string | undefined {
  return DEFERRED_ITEM_ICON_URLS.get(textureKey);
}

const inflightItemIcons = new Set<string>();

/**
 * Call `done` once: when the file lands, or when the loader drains. A `FILE_LOAD_ERROR` is not the end of a key:
 * the retry plugin queues the file again, which keeps the loader from draining until the retry settles.
 */
function onLoadSettled(scene: Phaser.Scene, completeEvent: string, done: () => void): void {
  let settled = false;
  const settle = (): void => {
    if (settled) {
      return;
    }
    settled = true;
    scene.load.off(completeEvent, settle);
    scene.load.off(Phaser.Loader.Events.COMPLETE, settle);
    done();
  };
  scene.load.once(completeEvent, settle);
  scene.load.once(Phaser.Loader.Events.COMPLETE, settle);
}

/** Ensures a deferred ER/custom standalone item icon is loaded, calling `onReady` once available. */
export function ensureDeferredItemIconLoaded(
  scene: Phaser.Scene,
  textureKey: string,
  onReady?: () => void,
): boolean {
  const relPath = DEFERRED_ITEM_ICON_URLS.get(textureKey);
  if (!relPath) {
    return false;
  }
  if (!scene?.textures || typeof scene.textures.exists !== "function" || !scene?.load) {
    onReady?.();
    return true;
  }
  if (scene.textures.exists(textureKey)) {
    onReady?.();
    return true;
  }
  if (onReady) {
    onLoadSettled(scene, `${Phaser.Loader.Events.FILE_KEY_COMPLETE}image-${textureKey}`, () => {
      if (scene.textures.exists(textureKey)) {
        onReady();
      }
    });
  }
  if (!inflightItemIcons.has(textureKey)) {
    inflightItemIcons.add(textureKey);
    onLoadSettled(scene, `${Phaser.Loader.Events.FILE_KEY_COMPLETE}image-${textureKey}`, () => {
      inflightItemIcons.delete(textureKey);
    });
    scene.load.image(textureKey, getCachedUrl(relPath));
    if (!scene.load.isLoading()) {
      scene.load.start();
    }
  }
  return true;
}

const inflightWeatherSprites = new Set<string>();

/** Ensures a deferred ER weather ambient sprite is loaded on demand. */
export function ensureDeferredWeatherSpriteLoaded(scene: Phaser.Scene, textureKey: string): boolean {
  if (!DEFERRED_WEATHER_SET.has(textureKey)) {
    return false;
  }
  if (!scene?.textures || typeof scene.textures.exists !== "function" || !scene?.load) {
    return false;
  }
  if (scene.textures.exists(textureKey) || inflightWeatherSprites.has(textureKey)) {
    return true;
  }
  inflightWeatherSprites.add(textureKey);
  onLoadSettled(scene, `${Phaser.Loader.Events.FILE_KEY_COMPLETE}image-${textureKey}`, () => {
    inflightWeatherSprites.delete(textureKey);
  });
  scene.load.image(textureKey, getCachedUrl(`images/elite-redux/weather/${textureKey}.png`));
  if (!scene.load.isLoading()) {
    scene.load.start();
  }
  return true;
}

const DEFERRED_SE_AUDIO_URLS = new Map<string, string>();
for (const key of ER_DEFERRED_SE_KEYS) {
  DEFERRED_SE_AUDIO_URLS.set(`se/${key}`, `audio/se/${key}.wav`);
}
DEFERRED_SE_AUDIO_URLS.set("battle_anims/PRSFX- Transform", "audio/battle_anims/PRSFX- Transform.wav");

const inflightSeAudio = new Set<string>();

/** Ensures a deferred WAV SFX is loaded on demand if triggered before Tier-1 prefetch finishes. */
export function ensureDeferredSeLoaded(scene: Phaser.Scene, audioKey: string, onReady?: () => void): boolean {
  const relPath = DEFERRED_SE_AUDIO_URLS.get(audioKey);
  if (!relPath || !scene?.cache?.audio || !scene?.load) {
    return false;
  }
  if (scene.cache.audio.exists(audioKey)) {
    onReady?.();
    return true;
  }
  if (onReady) {
    onLoadSettled(scene, `${Phaser.Loader.Events.FILE_KEY_COMPLETE}audio-${audioKey}`, () => {
      if (scene.cache.audio.exists(audioKey)) {
        onReady();
      }
    });
  }
  if (!inflightSeAudio.has(audioKey)) {
    inflightSeAudio.add(audioKey);
    onLoadSettled(scene, `${Phaser.Loader.Events.FILE_KEY_COMPLETE}audio-${audioKey}`, () => {
      inflightSeAudio.delete(audioKey);
    });
    scene.load.audio(audioKey, getCachedUrl(relPath));
    if (!scene.load.isLoading()) {
      scene.load.start();
    }
  }
  return true;
}

interface BiomeCoreAssetSpec {
  key: string;
  atlas: boolean;
}

/** Returns the exact set of core arena textures (`_bg`, `_a`, `_b`, `_b_1..3`) required for a biome. */
export function getBiomeCoreAssetSpecs(biomeId: BiomeId): BiomeCoreAssetSpec[] {
  const rawKey = enumValueToKey(BiomeId, biomeId);
  if (!rawKey) {
    return [];
  }
  const btKey = rawKey.toLowerCase();
  const isBaseAnimated = btKey === "end";
  const specs: BiomeCoreAssetSpec[] = [
    { key: `${btKey}_bg`, atlas: false },
    { key: `${btKey}_a`, atlas: isBaseAnimated },
    { key: `${btKey}_b`, atlas: isBaseAnimated },
  ];
  if (getBiomeHasProps(biomeId)) {
    for (let p = 1; p <= 3; p++) {
      const isPropAnimated = p === 3 && (btKey === "power_plant" || btKey === "end");
      specs.push({ key: `${btKey}_b_${p}`, atlas: isPropAnimated });
    }
  }
  return specs;
}

const inflightBiomeCoreCallbacks = new Map<BiomeId, Array<() => void>>();

/**
 * Ensures all core arena textures (`_bg`, `_a`, `_b`, and props `_b_1..3`) for `biomeId`
 * are loaded into Phaser's texture cache. Calls `onReady` synchronously if already cached,
 * or immediately once the missing textures finish loading.
 */
export function ensureBiomeCoreAssetsLoaded(scene: Phaser.Scene, biomeId: BiomeId, onReady?: () => void): boolean {
  if (!scene?.textures || typeof scene.textures.exists !== "function" || !scene?.load) {
    onReady?.();
    return true;
  }
  const specs = getBiomeCoreAssetSpecs(biomeId);
  const missing = specs.filter(spec => !scene.textures.exists(spec.key));
  if (missing.length === 0) {
    onReady?.();
    return true;
  }

  let callbacks = inflightBiomeCoreCallbacks.get(biomeId);
  if (callbacks) {
    if (onReady) {
      callbacks.push(onReady);
    }
    return false;
  }

  callbacks = onReady ? [onReady] : [];
  inflightBiomeCoreCallbacks.set(biomeId, callbacks);

  let remaining = missing.length;
  let registering = true;
  const flush = (): void => {
    const pending = inflightBiomeCoreCallbacks.get(biomeId);
    inflightBiomeCoreCallbacks.delete(biomeId);
    if (pending) {
      for (const cb of pending) {
        cb();
      }
    }
  };
  const finishOne = (): void => {
    remaining--;
    if (remaining <= 0 && !registering) {
      flush();
    }
  };

  for (const spec of missing) {
    const fileType = spec.atlas ? "atlasjson" : "image";
    const completeEvt = `${Phaser.Loader.Events.FILE_KEY_COMPLETE}${fileType}-${spec.key}`;
    onLoadSettled(scene, completeEvt, finishOne);
    if (spec.atlas) {
      scene.load.atlas(
        spec.key,
        getCachedUrl(`images/arenas/${spec.key}.png`),
        getCachedUrl(`images/arenas/${spec.key}.json`),
      );
    } else {
      scene.load.image(spec.key, getCachedUrl(`images/arenas/${spec.key}.png`));
    }
  }

  registering = false;
  if (remaining <= 0) {
    flush();
    return true;
  }
  if (!scene.load.isLoading()) {
    scene.load.start();
  }
  return false;
}

const inflightBiomeBgs = new Set<string>();

/** Ensures a deferred ER hand-painted biome background is loaded, calling `onReady` once available. */
export function ensureErBiomeBackgroundLoaded(scene: BattleScene, textureKey: string, onReady?: () => void): void {
  if (!scene?.textures || typeof scene.textures.exists !== "function" || !scene?.load) {
    onReady?.();
    return;
  }
  if (scene.textures.exists(textureKey)) {
    onReady?.();
    return;
  }
  if (onReady) {
    onLoadSettled(scene, `${Phaser.Loader.Events.FILE_KEY_COMPLETE}image-${textureKey}`, () => {
      if (scene.textures.exists(textureKey)) {
        onReady();
      }
    });
  }
  if (inflightBiomeBgs.has(textureKey)) {
    return;
  }
  inflightBiomeBgs.add(textureKey);
  onLoadSettled(scene, `${Phaser.Loader.Events.FILE_KEY_COMPLETE}image-${textureKey}`, () => {
    inflightBiomeBgs.delete(textureKey);
  });
  scene.load.image(textureKey, getCachedUrl(`images/arenas/${textureKey}.png`));
  if (!scene.load.isLoading()) {
    scene.load.start();
  }
}

const inflightShopKeepers = new Set<string>();

/** Ensures a deferred Biome Market shopkeeper trainer atlas is loaded, calling `onReady` once available. */
export function ensureBiomeShopKeeperLoaded(scene: BattleScene, keeperKey: string, onReady?: () => void): void {
  if (!scene?.textures || typeof scene.textures.exists !== "function" || !scene?.load) {
    onReady?.();
    return;
  }
  if (scene.textures.exists(keeperKey)) {
    onReady?.();
    return;
  }
  if (onReady) {
    onLoadSettled(scene, `${Phaser.Loader.Events.FILE_KEY_COMPLETE}atlasjson-${keeperKey}`, () => {
      if (scene.textures.exists(keeperKey)) {
        onReady();
      }
    });
  }
  if (inflightShopKeepers.has(keeperKey)) {
    return;
  }
  inflightShopKeepers.add(keeperKey);
  onLoadSettled(scene, `${Phaser.Loader.Events.FILE_KEY_COMPLETE}atlasjson-${keeperKey}`, () => {
    inflightShopKeepers.delete(keeperKey);
  });
  scene.load.atlas(
    keeperKey,
    getCachedUrl(`images/trainer/${keeperKey}.png`),
    getCachedUrl(`images/trainer/${keeperKey}.json`),
  );
  if (!scene.load.isLoading()) {
    scene.load.start();
  }
}

let evoBgQueued = false;

/**
 * Queues `evo_bg.mp4` (4.7 MB) with the required `crossOrigin = "anonymous"` WebGL
 * CORS fix once the title screen is up (instead of blocking initial boot).
 */
export function ensureEvoBgLoaded(scene: Phaser.Scene): void {
  if (evoBgQueued || scene.cache.video.exists("evo_bg")) {
    return;
  }
  evoBgQueued = true;
  scene.load.once(`${Phaser.Loader.Events.FILE_KEY_COMPLETE}video-evo_bg`, () => {
    const evoBg = scene.cache.video.get("evo_bg");
    if (evoBg) {
      evoBg.crossOrigin = "anonymous";
    }
  });
  scene.load.video("evo_bg", getCachedUrl("images/effects/evo_bg.mp4"), true);
  if (!scene.load.isLoading()) {
    scene.load.start();
  }
}

/**
 * Creates the `evo_bg` Phaser Video object safely even if the background prefetch
 * has not finished yet (streams directly via `loadURL(..., "anonymous")` fallback).
 */
export function createEvoBgVideo(scene: Phaser.Scene): Phaser.GameObjects.Video {
  if (scene.cache.video.exists("evo_bg")) {
    const cached = scene.cache.video.get("evo_bg");
    if (cached) {
      cached.crossOrigin = "anonymous";
    }
    return scene.add.video(0, 0, "evo_bg");
  }
  const video = scene.add.video(0, 0);
  video.loadURL(getCachedUrl("images/effects/evo_bg.mp4"), true, "anonymous");
  return video;
}

let postTitlePrefetchStarted = false;

export interface DeferredPostTitleOptions {
  eventBannerKey?: string | null;
  shopKeepers?: readonly string[];
  /**
   * Phones skip Tier 2 (biome cores, time-of-day backgrounds, shopkeepers): holding all of it costs ~350 MB of
   * GPU memory and the browser kills the tab. Every Tier-2 asset has an on-demand loader, so nothing is lost.
   */
  mobile?: boolean;
}

export type DeferredPostTitleTask =
  | { kind: "image"; key: string; url: string }
  | { kind: "atlas"; key: string; png: string; json: string }
  | { kind: "audio"; key: string; url: string };

/** Builds the ordered post-title prefetch list (Tier 1, then Tier 2 unless `options.mobile`). Pure. */
export function buildDeferredPostTitleTasks(options?: DeferredPostTitleOptions): DeferredPostTitleTask[] {
  const tasks: DeferredPostTitleTask[] = [];
  const seenImages = new Set<string>();

  // --- TIER 1: Immediate gameplay essentials (menu BGM, event banner, items, battle UI, weather, SFX, fanfares) ---
  // 1a. Active event banner (if any, passed from TitlePhase so this stays a pure leaf module)
  if (options?.eventBannerKey) {
    seenImages.add(options.eventBannerKey);
    tasks.push({
      kind: "image",
      key: options.eventBannerKey,
      url: getCachedUrl(`images/events/${options.eventBannerKey}.png`),
    });
  }

  // 1b. Menu music + short battle/item/heal fanfares
  for (const bgmKey of ["menu", "level_up_fanfare", "item_fanfare", "minor_fanfare", "heal", "evolution_fanfare"]) {
    const file = ER_ALL_DEFERRED_BGM_FILES.get(bgmKey);
    if (file) {
      tasks.push({ kind: "audio", key: bgmKey, url: getCachedUrl(`audio/bgm/${file}`) });
    }
  }

  // 1c. Battle/gacha/egg WAV SFX + Transform animation SFX
  for (const [audioKey, relPath] of DEFERRED_SE_AUDIO_URLS.entries()) {
    tasks.push({ kind: "audio", key: audioKey, url: getCachedUrl(relPath) });
  }

  // 1d. ER & custom item icons (71 small PNGs)
  for (const [texKey, relPath] of DEFERRED_ITEM_ICON_URLS.entries()) {
    if (!seenImages.has(texKey)) {
      seenImages.add(texKey);
      tasks.push({ kind: "image", key: texKey, url: getCachedUrl(relPath) });
    }
  }

  // 1e. Weather ambient overlays, battle-info overlays, and victory CGs
  for (const weatherKey of ER_DEFERRED_WEATHER_SPRITES) {
    if (!seenImages.has(weatherKey)) {
      seenImages.add(weatherKey);
      tasks.push({ kind: "image", key: weatherKey, url: getCachedUrl(`images/elite-redux/weather/${weatherKey}.png`) });
    }
  }
  for (const [key, filename] of ER_DEFERRED_BATTLE_INFO_ASSETS) {
    if (!seenImages.has(key)) {
      seenImages.add(key);
      tasks.push({ kind: "image", key, url: getCachedUrl(`images/elite-redux/battle-info/${filename}`) });
    }
  }
  for (const cgKey of ["end_m", "end_f"]) {
    seenImages.add(cgKey);
    tasks.push({ kind: "image", key: cgKey, url: getCachedUrl(`images/cg/${cgKey}.png`) });
  }

  if (options?.mobile) {
    return tasks;
  }

  // --- TIER 2: Non-starting biome cores, ER biome time-of-day variants, non-starting shopkeepers (evo_bg follows) ---
  for (const bt of getEnumValues(BiomeId)) {
    if (ER_BOOT_BIOMES.has(bt)) {
      continue;
    }
    for (const spec of getBiomeCoreAssetSpecs(bt)) {
      if (spec.atlas) {
        tasks.push({
          kind: "atlas",
          key: spec.key,
          png: getCachedUrl(`images/arenas/${spec.key}.png`),
          json: getCachedUrl(`images/arenas/${spec.key}.json`),
        });
      } else if (!seenImages.has(spec.key)) {
        seenImages.add(spec.key);
        tasks.push({ kind: "image", key: spec.key, url: getCachedUrl(`images/arenas/${spec.key}.png`) });
      }
    }
  }

  for (const bt of getEnumValues(BiomeId)) {
    if (bt === BiomeId.END || ER_BOOT_BIOMES.has(bt)) {
      continue;
    }
    const rawKey = enumValueToKey(BiomeId, bt);
    if (!rawKey) {
      continue;
    }
    const btKey = rawKey.toLowerCase();
    for (const bgKey of getErBiomeBackgroundTextureKeys(bt)) {
      if (bgKey !== `${btKey}_bg` && !seenImages.has(bgKey)) {
        seenImages.add(bgKey);
        tasks.push({ kind: "image", key: bgKey, url: getCachedUrl(`images/arenas/${bgKey}.png`) });
      }
    }
  }

  for (const keeper of options?.shopKeepers ?? []) {
    if (!ER_BOOT_SHOP_KEEPERS.has(keeper)) {
      tasks.push({
        kind: "atlas",
        key: keeper,
        png: getCachedUrl(`images/trainer/${keeper}.png`),
        json: getCachedUrl(`images/trainer/${keeper}.json`),
      });
    }
  }

  return tasks;
}

/**
 * Gently prefetches deferred non-title assets in prioritized Tier-1 -> Tier-2
 * paced batches AFTER the title screen is already visible and interactive, so
 * normal gameplay never waits while initial boot stays blazing fast.
 */
export function startDeferredPostTitlePreload(scene: BattleScene, options?: DeferredPostTitleOptions): void {
  if (postTitlePrefetchStarted || import.meta.env?.MODE === "test") {
    return;
  }
  postTitlePrefetchStarted = true;

  const tasks = buildDeferredPostTitleTasks(options);
  const BATCH_SIZE = 16;
  let index = 0;

  const pump = (): void => {
    if (!scene.sys?.isActive?.()) {
      return;
    }
    // Never contend with active sprite / battle loads
    if (scene.load.isLoading()) {
      setTimeout(pump, 300);
      return;
    }
    if (index >= tasks.length) {
      ensureEvoBgLoaded(scene);
      return;
    }
    let queued = 0;
    while (index < tasks.length && queued < BATCH_SIZE) {
      const task = tasks[index++];
      if (task.kind === "audio") {
        if (scene.cache.audio.exists(task.key)) {
          continue;
        }
        scene.load.audio(task.key, task.url);
      } else {
        if (scene.textures.exists(task.key)) {
          continue;
        }
        if (task.kind === "image") {
          scene.load.image(task.key, task.url);
        } else {
          scene.load.atlas(task.key, task.png, task.json);
        }
      }
      queued++;
    }
    if (queued > 0) {
      scene.load.once(Phaser.Loader.Events.COMPLETE, () => {
        setTimeout(pump, 150);
      });
      scene.load.start();
    } else {
      setTimeout(pump, 50);
    }
  };

  // Start right after title screen mounts so menu music, SFX & ER items are ready before Wave 1
  setTimeout(pump, 200);
}

