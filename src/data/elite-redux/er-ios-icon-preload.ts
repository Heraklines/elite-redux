/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Elite Redux - iOS icon-atlas preload deferral (#ios-stability, mitigation P3).
//
// The boot preload queues ~1,850 CDN requests just for the per-slug ER-custom
// species icon atlases (881 customs + newcomers, each a png+json pair). On iOS /
// the Discord WKWebView that parallel request fan can stall the connection pool
// during the pre-title crash window (investigation hypothesis #5).
//
// On iOS these icons are pulled OUT of the blocking boot preload and streamed in
// PACED batches at the title instead (see loadEliteReduxCustomIconsInBackground),
// so they never stampede the loader during boot. The single source-of-truth load
// list (getEliteReduxCustomIconLoads) is also used by the DESKTOP preload path in
// loading-scene.ts, so the two can never drift.
// Since the packed icon sheets, this streamer runs on every platform but only for slugs the
// sheets lack, so species added after the last pack still get starter-select icons.
// =============================================================================

import type { BattleScene } from "#app/battle-scene";
import { markBootMilestone } from "#data/elite-redux/er-boot-diagnostics";
import { arePackedErIconAtlasesLoaded, getPackedErIconAtlasKey } from "#data/elite-redux/er-icon-atlas";
import { ER_NEWCOMER_FRONT_ICON_SLUGS, ER_NEWCOMER_ICON_SLUGS } from "#data/elite-redux/er-newcomer-species";
import { ER_FAKEMON_PITCH_SPECIES } from "#data/elite-redux/er-fakemon-pitch-species";
import { isNewPokemonContentEnabled } from "#data/elite-redux/er-new-pokemon-gate";
import { ER_SPRITE_MANIFEST } from "#data/elite-redux/er-sprite-manifest";
import Phaser from "phaser";

/** One ER-custom icon-atlas load: the texture key + the slug/file it resolves from. */
export interface ErIconAtlasLoad {
  /** Phaser texture key, e.g. `er_icon__rattata_redux`. */
  key: string;
  /** ER slug directory under `pokemon/elite-redux/`, e.g. `rattata_redux`. */
  slug: string;
  /** File root under `pokemon/elite-redux/<slug>/` - `icon` or (icon-from-front species) `front`. */
  file: string;
}

/**
 * The full ER-custom species icon-atlas load set, in preload order. Single source of truth
 * shared by the desktop preload (LoadingScene.loadEliteReduxCustomIcons) and the iOS
 * background streamer below, so the loaded set is identical on both paths.
 */
export function getEliteReduxCustomIconLoads(): ErIconAtlasLoad[] {
  const loads: ErIconAtlasLoad[] = [];
  for (const entry of ER_SPRITE_MANIFEST) {
    // ER species id >= 1026 -> custom (Phantowl onward). Vanilla ids 1..1025 share
    // pokerogue's bundled `pokemon_icons_N`; only the customs need a per-slug atlas.
    if (entry.speciesId < 1026) {
      continue;
    }
    loads.push({ key: `er_icon__${entry.slug}`, slug: entry.slug, file: "icon" });
  }
  // Hand-authored newcomer species (70000+ band) aren't in ER_SPRITE_MANIFEST. Icon-from-front
  // species (Regitube) load their FRONT atlas under the icon key (their icon.png may lack 0001.png).
  for (const slug of ER_NEWCOMER_ICON_SLUGS) {
    const file = ER_NEWCOMER_FRONT_ICON_SLUGS.has(slug) ? "front" : "icon";
    loads.push({ key: `er_icon__${slug}`, slug, file });
  }
  // Hand-authored fakemon-pitch species are registered separately from the manifests above;
  // each provides a dedicated icon atlas.
  if (isNewPokemonContentEnabled()) {
    for (const { slug } of ER_FAKEMON_PITCH_SPECIES) {
      loads.push({ key: `er_icon__${slug}`, slug, file: "icon" });
    }
  }
  return loads;
}

/** How many icon atlases to queue per background batch before yielding the event loop. */
const ER_IOS_ICON_BATCH = 64;

/** True while a stream is in flight, so a title re-entry mid-stream doesn't start a second one. */
let backgroundLoadRunning = false;

/**
 * iOS mitigation P3: stream the ER-custom icon atlases in paced batches on the live battle
 * scene's loader, kicked off at the title (after boot). Each batch queues up to
 * {@linkcode ER_IOS_ICON_BATCH} atlases, then YIELDS via `setTimeout(0)` on the loader's
 * COMPLETE so the fetch fan never stampedes/blocks. Idempotent per session and per key
 * (already-loaded textures are skipped), so a return-to-title is a cheap no-op.
 *
 * Trade-off (documented, deliberate): the title-screen icon surfaces (starter-select /
 * save-slot preview / party) do NOT lazily load icons, so a player who navigates into one
 * within the first moment of the title - before the paced stream reaches that slug - could
 * briefly see a placeholder icon (never a crash). That is strictly preferable to the boot
 * crash the deferral prevents, and the tightly-paced stream resolves the whole set within
 * the first seconds of the title, well before typical navigation.
 */
export function loadEliteReduxCustomIconsInBackground(scene: BattleScene): void {
  // Runs again on every title visit: the sprite cache evicts off-screen icons on reset (game over,
  // back to title), and the per-key exists() check below reloads only what was dropped.
  if (backgroundLoadRunning) {
    return;
  }
  // The packed sheets hold every icon that existed when they were packed; stream only the slugs
  // missing from them (species added since), or the full set if the sheets failed to load.
  const packed = arePackedErIconAtlasesLoaded(scene.textures);
  const loads = getEliteReduxCustomIconLoads().filter(
    load => (!packed || getPackedErIconAtlasKey(load.slug) === null) && !scene.textures.exists(load.key),
  );
  if (loads.length === 0) {
    return;
  }
  backgroundLoadRunning = true;
  markBootMilestone("ios-icons-bg-start");

  // The loader is FIFO and runs only maxParallelDownloads files at once (6 on Android). A battle's
  // sprite atlases queued behind a 64-atlas batch waited seconds on mobile and showed the Substitute
  // placeholder. Size each batch to one loader round (2 files per atlas) and queue the next one only
  // once the loader is idle, so other loads wait at most one round.
  const loaderWidth = scene.load.maxParallelDownloads;
  const parallel = Number.isFinite(loaderWidth) ? loaderWidth : 2 * ER_IOS_ICON_BATCH;
  const batchSize = Math.max(1, Math.min(ER_IOS_ICON_BATCH, Math.floor(parallel / 2)));
  let index = 0;
  let stopped = false;
  const next = (): void => {
    // Yield to the event loop between batches so the request fan never stampedes/blocks.
    setTimeout(pump, 0);
  };
  // Free the flag on finish, scene shutdown or an error, so a later title visit can stream again.
  const stop = (): void => {
    stopped = true;
    scene.load.off(Phaser.Loader.Events.COMPLETE, next);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, stop);
    backgroundLoadRunning = false;
  };
  const pumpBatch = (): void => {
    if (index >= loads.length) {
      stop();
      markBootMilestone("ios-icons-bg-done");
      return;
    }
    if (scene.load.isLoading()) {
      scene.load.once(Phaser.Loader.Events.COMPLETE, next);
      return;
    }
    const end = Math.min(index + batchSize, loads.length);
    for (; index < end; index++) {
      const load = loads[index];
      if (!scene.textures.exists(load.key)) {
        scene.loadPokemonAtlas(load.key, `elite-redux/${load.slug}/${load.file}`);
      }
    }
    scene.load.once(Phaser.Loader.Events.COMPLETE, next);
    scene.load.start();
  };
  const pump = (): void => {
    if (stopped) {
      return;
    }
    try {
      pumpBatch();
    } catch (error) {
      console.warn("[er-icons] background icon stream stopped", error);
      stop();
    }
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);
  pump();
}
