import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import type { ConditionVfxSpec } from "#data/elite-redux/condition-studio/condition-blueprint";
import type { MoveAnimLayerSpec, MoveAnimRecolorSpec } from "#data/elite-redux/move-studio/move-blueprint";
import {
  getCustomMoveAnimLayers,
  getCustomMoveAnimRecolor,
  getCustomMoveAnimSource,
  getCustomMoveChargeAnimLayers,
  getCustomMoveChargeAnimRecolor,
} from "#data/elite-redux/move-studio/move-runtime-hooks";
import type { BattlerIndex } from "#enums/battler-index";
import { BattlerTagType } from "#enums/battler-tag-type";
import { EncounterAnim } from "#enums/encounter-anims";
import { ErMoveId } from "#enums/er-move-id";
import { AnimBlendType, AnimFocus, AnimFrameTarget, ChargeAnim, CommonAnim } from "#enums/move-anims-common";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import type { Pokemon } from "#field/pokemon";
import { getErShinyLabPaletteVariantCacheKey } from "#sprites/variant";
import type { nil } from "#types/common";
import { coerceArray } from "#utils/array";
import { getFrameMs } from "#utils/common";
import { getEnumKeys, getEnumValues } from "#utils/enums";
import { cachedFetch } from "#utils/fetch-utils";
import { toKebabCase } from "#utils/strings";
import Phaser from "phaser";

// TODO: Split up this entire file - it has way WAY too much stuff for its own good.
// (Also happens to be positively spaghetti, but that's besides the point)
export class AnimConfig {
  public id: number;
  public graphic: string;
  public frames: AnimFrame[][];
  public frameTimedEvents: Map<number, AnimTimedEvent[]>;
  public position: number;
  public hue: number;

  constructor(source?: any) {
    this.frameTimedEvents = new Map<number, AnimTimedEvent[]>();

    if (source) {
      this.id = source.id;
      this.graphic = source.graphic;
      // Defensive: a malformed/partial source (e.g. an array, or a default-anim
      // fallback whose own frames never loaded) must NOT crash here on
      // `undefined.map`. Missing frames -> an empty (harmless) animation.
      const frames: any[][] = source.frames ?? [];
      frames.map(animFrames => {
        for (let f = 0; f < animFrames.length; f++) {
          animFrames[f] = new ImportedAnimFrame(animFrames[f]);
        }
      });
      this.frames = frames;

      const frameTimedEvents = source.frameTimedEvents ?? {};
      for (const fte of Object.keys(frameTimedEvents)) {
        const timedEvents: AnimTimedEvent[] = [];
        for (const te of frameTimedEvents[fte]) {
          let timedEvent: AnimTimedEvent | undefined;
          switch (te.eventType) {
            case "AnimTimedSoundEvent":
              timedEvent = new AnimTimedSoundEvent(te.frameIndex, te.resourceName, te);
              break;
            case "AnimTimedAddBgEvent":
              timedEvent = new AnimTimedAddBgEvent(te.frameIndex, te.resourceName, te);
              break;
            case "AnimTimedUpdateBgEvent":
              timedEvent = new AnimTimedUpdateBgEvent(te.frameIndex, te.resourceName, te);
              break;
          }

          timedEvent && timedEvents.push(timedEvent);
        }
        this.frameTimedEvents.set(Number.parseInt(fte), timedEvents);
      }

      this.position = source.position;
      this.hue = source.hue;
    } else {
      this.frames = [];
    }
  }

  getSoundResourceNames(): string[] {
    const sounds = new Set<string>();

    for (const ftes of this.frameTimedEvents.values()) {
      for (const fte of ftes) {
        if (fte instanceof AnimTimedSoundEvent && fte.resourceName) {
          sounds.add(fte.resourceName);
        }
      }
    }

    return Array.from(sounds.values());
  }

  getBackgroundResourceNames(): string[] {
    const backgrounds = new Set<string>();

    for (const ftes of this.frameTimedEvents.values()) {
      for (const fte of ftes) {
        if (fte instanceof AnimTimedAddBgEvent && fte.resourceName) {
          backgrounds.add(fte.resourceName);
        }
      }
    }

    return Array.from(backgrounds.values());
  }
}

class AnimFrame {
  public x: number;
  public y: number;
  public zoomX: number;
  public zoomY: number;
  public angle: number;
  public mirror: boolean;
  public visible: boolean;
  public blendType: AnimBlendType;
  public target: AnimFrameTarget;
  public graphicFrame: number;
  public opacity: number;
  public color: number[];
  public tone: number[];
  public flash: number[];
  public locked: boolean;
  public priority: number;
  public focus: AnimFocus;

  constructor(
    x: number,
    y: number,
    zoomX: number,
    zoomY: number,
    angle: number,
    mirror: boolean,
    visible: boolean,
    blendType: AnimBlendType,
    pattern: number,
    opacity: number,
    colorR: number,
    colorG: number,
    colorB: number,
    colorA: number,
    toneR: number,
    toneG: number,
    toneB: number,
    toneA: number,
    flashR: number,
    flashG: number,
    flashB: number,
    flashA: number,
    locked: boolean,
    priority: number,
    focus: AnimFocus,
    init?: boolean,
  ) {
    this.x = init ? x : ((x || 0) - 128) * 0.5;
    this.y = init ? y : ((y || 0) - 224) * 0.5;
    if (zoomX) {
      this.zoomX = zoomX;
    } else if (init) {
      this.zoomX = 0;
    }
    if (zoomY) {
      this.zoomY = zoomY;
    } else if (init) {
      this.zoomY = 0;
    }
    if (angle) {
      this.angle = angle;
    } else if (init) {
      this.angle = 0;
    }
    if (mirror) {
      this.mirror = mirror;
    } else if (init) {
      this.mirror = false;
    }
    if (visible) {
      this.visible = visible;
    } else if (init) {
      this.visible = false;
    }
    if (blendType) {
      this.blendType = blendType;
    } else if (init) {
      this.blendType = AnimBlendType.NORMAL;
    }
    if (!init) {
      let target = AnimFrameTarget.GRAPHIC;
      switch (pattern) {
        case -2:
          target = AnimFrameTarget.TARGET;
          break;
        case -1:
          target = AnimFrameTarget.USER;
          break;
      }
      this.target = target;
      this.graphicFrame = pattern >= 0 ? pattern : 0;
    }
    if (opacity) {
      this.opacity = opacity;
    } else if (init) {
      this.opacity = 0;
    }
    if (colorR || colorG || colorB || colorA) {
      this.color = [colorR || 0, colorG || 0, colorB || 0, colorA || 0];
    } else if (init) {
      this.color = [0, 0, 0, 0];
    }
    if (toneR || toneG || toneB || toneA) {
      this.tone = [toneR || 0, toneG || 0, toneB || 0, toneA || 0];
    } else if (init) {
      this.tone = [0, 0, 0, 0];
    }
    if (flashR || flashG || flashB || flashA) {
      this.flash = [flashR || 0, flashG || 0, flashB || 0, flashA || 0];
    } else if (init) {
      this.flash = [0, 0, 0, 0];
    }
    if (locked) {
      this.locked = locked;
    } else if (init) {
      this.locked = false;
    }
    if (priority) {
      this.priority = priority;
    } else if (init) {
      this.priority = 0;
    }
    this.focus = focus || AnimFocus.TARGET;
  }
}

class ImportedAnimFrame extends AnimFrame {
  constructor(source: any) {
    const color: number[] = source.color || [0, 0, 0, 0];
    const tone: number[] = source.tone || [0, 0, 0, 0];
    const flash: number[] = source.flash || [0, 0, 0, 0];
    super(
      source.x,
      source.y,
      source.zoomX,
      source.zoomY,
      source.angle,
      source.mirror,
      source.visible,
      source.blendType,
      source.graphicFrame,
      source.opacity,
      color[0],
      color[1],
      color[2],
      color[3],
      tone[0],
      tone[1],
      tone[2],
      tone[3],
      flash[0],
      flash[1],
      flash[2],
      flash[3],
      source.locked,
      source.priority,
      source.focus,
      true,
    );
    this.target = source.target;
    this.graphicFrame = source.graphicFrame;
  }
}

abstract class AnimTimedEvent {
  public frameIndex: number;
  public resourceName: string;

  constructor(frameIndex: number, resourceName: string) {
    this.frameIndex = frameIndex;
    this.resourceName = resourceName;
  }

  abstract execute(battleAnim: BattleAnim, priority?: number): number;

  abstract getEventType(): string;
}

class AnimTimedSoundEvent extends AnimTimedEvent {
  public volume = 100;
  public pitch = 100;

  constructor(frameIndex: number, resourceName: string, source?: any) {
    super(frameIndex, resourceName);

    if (source) {
      this.volume = source.volume;
      this.pitch = source.pitch;
    }
  }

  execute(battleAnim: BattleAnim): number {
    const soundConfig = { rate: this.pitch * 0.01, volume: this.volume * 0.01 };
    if (this.resourceName) {
      try {
        globalScene.playSound(`battle_anims/${this.resourceName}`, soundConfig);
      } catch (err) {
        console.error(err);
      }
      const sound = globalScene.sound.get(`battle_anims/${this.resourceName}`);
      if (!sound) {
        return 0;
      }
      return Math.ceil((sound.totalDuration * 1000) / 33.33);
    }
    const cry = battleAnim.user!.cry(soundConfig); // TODO: is the bang behind user correct?
    if (!cry) {
      return 0;
    }
    return Math.ceil((cry.totalDuration * 1000) / 33.33);
  }

  getEventType(): string {
    return "AnimTimedSoundEvent";
  }
}

abstract class AnimTimedBgEvent extends AnimTimedEvent {
  public bgX = 0;
  public bgY = 0;
  public opacity = 0;
  /*public colorRed: number = 0;
    public colorGreen: number = 0;
    public colorBlue: number = 0;
    public colorAlpha: number = 0;*/
  public duration = 0;
  /*public flashScope: number = 0;
    public flashRed: number = 0;
    public flashGreen: number = 0;
    public flashBlue: number = 0;
    public flashAlpha: number = 0;
    public flashDuration: number = 0;*/

  constructor(frameIndex: number, resourceName: string, source?: any) {
    super(frameIndex, resourceName);

    if (source) {
      this.bgX = source.bgX;
      this.bgY = source.bgY;
      this.opacity = source.opacity;
      /*this.colorRed = source.colorRed;
            this.colorGreen = source.colorGreen;
            this.colorBlue = source.colorBlue;
            this.colorAlpha = source.colorAlpha;*/
      this.duration = source.duration;
      /*this.flashScope = source.flashScope;
            this.flashRed = source.flashRed;
            this.flashGreen = source.flashGreen;
            this.flashBlue = source.flashBlue;
            this.flashAlpha = source.flashAlpha;
            this.flashDuration = source.flashDuration;*/
    }
  }
}

class AnimTimedUpdateBgEvent extends AnimTimedBgEvent {
  // biome-ignore lint/correctness/noUnusedFunctionParameters: seems intentional
  execute(moveAnim: MoveAnim, priority?: number): number {
    const tweenProps = {};
    if (this.bgX !== undefined) {
      tweenProps["x"] = this.bgX * 0.5 - 320;
    }
    if (this.bgY !== undefined) {
      tweenProps["y"] = this.bgY * 0.5 - 284;
    }
    if (this.opacity !== undefined) {
      tweenProps["alpha"] = (this.opacity || 0) / 255;
    }
    if (Object.keys(tweenProps).length > 0) {
      globalScene.tweens.add({
        targets: moveAnim.bgSprite,
        duration: getFrameMs(this.duration * 3),
        ...tweenProps,
      });
    }
    return this.duration * 2;
  }

  getEventType(): string {
    return "AnimTimedUpdateBgEvent";
  }
}

class AnimTimedAddBgEvent extends AnimTimedBgEvent {
  execute(moveAnim: MoveAnim, priority?: number): number {
    if (moveAnim.bgSprite) {
      moveAnim.bgSprite.destroy();
    }
    moveAnim.bgSprite = this.resourceName
      ? globalScene.add.tileSprite(this.bgX - 320, this.bgY - 284, 896, 576, this.resourceName)
      : globalScene.add.rectangle(this.bgX - 320, this.bgY - 284, 896, 576, 0);
    moveAnim.bgSprite.setOrigin(0, 0);
    moveAnim.bgSprite.setScale(1.25);
    moveAnim.bgSprite.setAlpha(this.opacity / 255);
    if (this.resourceName) {
      applyAnimRecolorToGameObject(moveAnim.bgSprite, moveAnim.getAnimRecolor?.());
    }
    globalScene.field.add(moveAnim.bgSprite);
    const fieldPokemon = globalScene.getEnemyPokemon(false) ?? globalScene.getPlayerPokemon(false);
    if (priority != null) {
      globalScene.field.moveTo(moveAnim.bgSprite as Phaser.GameObjects.GameObject, priority);
    } else if (fieldPokemon?.isOnField()) {
      globalScene.field.moveBelow(moveAnim.bgSprite as Phaser.GameObjects.GameObject, fieldPokemon);
    }

    globalScene.tweens.add({
      targets: moveAnim.bgSprite,
      duration: getFrameMs(this.duration * 3),
    });

    return this.duration * 2;
  }

  getEventType(): string {
    return "AnimTimedAddBgEvent";
  }
}

export const moveAnims = new Map<MoveId, AnimConfig | [AnimConfig, AnimConfig] | null>();
export const chargeAnims = new Map<ChargeAnim, AnimConfig | [AnimConfig, AnimConfig] | null>();
export const commonAnims = new Map<CommonAnim, AnimConfig>();
export const encounterAnims = new Map<EncounterAnim, AnimConfig>();

/**
 * ER-custom move id cutoff — values ≥ this are ER customs, not vanilla
 * pokerogue MoveIds. Mirrors `VANILLA_ID_CUTOFF` in
 * `src/data/elite-redux/init-elite-redux-custom-moves.ts` and the value
 * baked into `scripts/elite-redux/builders/id-map.mjs`.
 *
 * @internal
 */
const ER_CUSTOM_MOVE_ID_CUTOFF = 5000;

/** ER-custom move animation subdirectory (sibling of `./battle-anims/`). */
const ER_ANIMS_SUBDIR = "./battle-anims-er";

/**
 * Resolve the fetch URL for a move's animation JSON. ER-custom moves
 * (id ≥ {@link ER_CUSTOM_MOVE_ID_CUTOFF}) get their slug from
 * {@link ErMoveId} reverse-lookup and live under `./battle-anims-er/`;
 * vanilla moves use {@link MoveId} reverse-lookup and live under
 * `./battle-anims/`. Returns `null` when neither enum has the id — caller
 * falls back to a default anim.
 *
 * @internal Exported only for tests.
 */
export function getMoveAnimUrl(move: MoveId): string | null {
  const customAnimSource = getCustomMoveAnimSource(move);
  if (customAnimSource !== undefined && customAnimSource !== move) {
    return getMoveAnimUrl(customAnimSource as MoveId);
  }
  // Manual signature move: reuse the shipped Bone Rush animation until it has
  // dedicated art instead of probing a guaranteed-missing custom atlas.
  if (move === MoveId.IVORY_IMPACT) {
    return "./battle-anims/bone-rush.json";
  }
  if (move >= ER_CUSTOM_MOVE_ID_CUTOFF) {
    // Build a reverse-lookup of ErMoveId once and cache. ErMoveId is a
    // `const` object, not a TS reverse-mapped enum, so we have to invert
    // it manually.
    const slug = erMoveIdSlug(move);
    if (!slug) {
      return null;
    }
    return `${ER_ANIMS_SUBDIR}/${slug}.json`;
  }
  // Happy Hour intentionally has no bespoke animation asset. Route it to a stable self-status
  // animation instead of synthesizing the known-missing happy-hour.json URL (fatal in browser gates).
  if (move === MoveId.HAPPY_HOUR) {
    return "./battle-anims/focus-energy.json";
  }
  const enumKey = MoveId[move];
  if (!enumKey) {
    return null;
  }
  return `./battle-anims/${toKebabCase(enumKey)}.json`;
}

/** Cached reverse-lookup for ErMoveId (pokerogue id → kebab-case slug). */
let _erMoveSlugCache: Map<number, string> | null = null;
function erMoveIdSlug(id: number): string | undefined {
  if (_erMoveSlugCache === null) {
    _erMoveSlugCache = new Map();
    for (const [key, value] of Object.entries(ErMoveId)) {
      _erMoveSlugCache.set(value as number, toKebabCase(key));
    }
  }
  return _erMoveSlugCache.get(id);
}

export async function initCommonAnims(): Promise<void> {
  const commonAnimFetches: Promise<Map<CommonAnim, AnimConfig>>[] = [];
  for (const commonAnimName of getEnumKeys(CommonAnim)) {
    const commonAnimId = CommonAnim[commonAnimName];
    const path =
      commonAnimId === CommonAnim.FOG
        ? "./battle-anims-er/eerie-fog.json"
        : `./battle-anims/common-${toKebabCase(commonAnimName)}.json`;
    commonAnimFetches.push(
      cachedFetch(path)
        .then(response => response.json())
        .then(cas => commonAnims.set(commonAnimId, new AnimConfig(cas))),
    );
  }
  await Promise.allSettled(commonAnimFetches);
}

function collectExtraLayerDonorIds(move: MoveId): MoveId[] {
  const ids = new Set<MoveId>();
  for (const list of [getCustomMoveAnimLayers(move), getCustomMoveChargeAnimLayers(move)]) {
    if (!list) {
      continue;
    }
    for (const layer of list) {
      if (layer.animSourceMoveId && layer.animSourceMoveId !== move) {
        ids.add(layer.animSourceMoveId as MoveId);
      }
    }
  }
  return [...ids];
}

export function initMoveAnim(move: MoveId): Promise<void> {
  const basePromise = new Promise<void>(resolve => {
    if (moveAnims.has(move)) {
      if (moveAnims.get(move) === null) {
        const loadedCheckTimer = setInterval(() => {
          if (moveAnims.get(move) !== null) {
            const chargeAnimSource = allMoves[move].isChargingMove()
              ? allMoves[move]
              : (allMoves[move].getAttrs("DelayedAttackAttr")[0] ?? allMoves[move].getAttrs("BeakBlastHeaderAttr")[0]);
            if (chargeAnimSource && chargeAnims.get(chargeAnimSource.chargeAnim) === null) {
              return;
            }
            clearInterval(loadedCheckTimer);
            resolve();
          }
        }, 50);
      } else {
        resolve();
      }
    } else {
      moveAnims.set(move, null);
      const defaultMoveAnim = allMoves[move].is("AttackMove")
        ? MoveId.TACKLE
        : allMoves[move].is("SelfStatusMove")
          ? MoveId.FOCUS_ENERGY
          : MoveId.TAIL_WHIP;

      const fetchAnimAndResolve = (move: MoveId) => {
        const url = getMoveAnimUrl(move);
        if (url === null) {
          // Unknown id in both MoveId and ErMoveId — bail to the per-category default.
          useDefaultAnim(move, defaultMoveAnim);
          logMissingMoveAnim(move, "unknown move id (not in MoveId or ErMoveId)");
          return resolve();
        }
        cachedFetch(url)
          .then(response => {
            // Status only: the raw asset host serves these files as text/plain, and a non-JSON body
            // (a CDN error page) already fails in json(). Throwing lets .catch apply the default once.
            if (!response.ok) {
              throw new Error(`${response.status} ${response.statusText}`);
            }
            return response.json();
          })
          .then(ba => {
            if (Array.isArray(ba)) {
              populateMoveAnim(move, ba[0]);
              populateMoveAnim(move, ba[1]);
            } else {
              populateMoveAnim(move, ba);
            }
            const chargeAnimSource = allMoves[move].isChargingMove()
              ? allMoves[move]
              : (allMoves[move].getAttrs("DelayedAttackAttr")[0] ?? allMoves[move].getAttrs("BeakBlastHeaderAttr")[0]);
            if (chargeAnimSource) {
              initMoveChargeAnim(chargeAnimSource.chargeAnim).then(() => resolve());
            } else {
              resolve();
            }
          })
          .catch(error => {
            useDefaultAnim(move, defaultMoveAnim);
            logMissingMoveAnim(move, error);
            return resolve();
          });
      };
      fetchAnimAndResolve(move);
    }
  });
  const extraDonorIds = collectExtraLayerDonorIds(move);
  if (extraDonorIds.length === 0) {
    return basePromise;
  }
  return basePromise.then(() => Promise.all(extraDonorIds.map(donorId => initMoveAnim(donorId))).then(() => undefined));
}

/**
 * Populates the default animation for the given move.
 *
 * @param move the move to populate an animation for
 * @param defaultMoveAnim the move to use as the default animation
 */
function useDefaultAnim(move: MoveId, defaultMoveAnim: MoveId) {
  populateMoveAnim(move, moveAnims.get(defaultMoveAnim));
}

/**
 * Helper method for printing a warning to the console when a move animation is missing.
 *
 * @param move the move to populate an animation for
 * @param optionalParams parameters to add to the error logging
 *
 * @remarks use {@linkcode useDefaultAnim} to use a default animation
 */
function logMissingMoveAnim(move: MoveId, ...optionalParams: any[]) {
  const moveName = toKebabCase(MoveId[move]);
  console.warn(`Could not load animation file for move '${moveName}'`, ...optionalParams);
}

/**
 * Fetches animation configs to be used in a Mystery Encounter
 * @param encounterAnim one or more animations to fetch
 */
export async function initEncounterAnims(encounterAnim: EncounterAnim | EncounterAnim[]): Promise<void> {
  const anims = coerceArray(encounterAnim);
  const encounterAnimNames = getEnumKeys(EncounterAnim);
  const encounterAnimFetches: Promise<Map<EncounterAnim, AnimConfig>>[] = [];
  for (const anim of anims) {
    if (encounterAnims.has(anim) && encounterAnims.get(anim) != null) {
      continue;
    }
    encounterAnimFetches.push(
      cachedFetch(`./battle-anims/encounter-${toKebabCase(encounterAnimNames[anim])}.json`)
        .then(response => response.json())
        .then(cas => encounterAnims.set(anim, new AnimConfig(cas))),
    );
  }
  await Promise.allSettled(encounterAnimFetches);
}

export function initMoveChargeAnim(chargeAnim: ChargeAnim): Promise<void> {
  return new Promise(resolve => {
    if (chargeAnims.has(chargeAnim)) {
      if (chargeAnims.get(chargeAnim) === null) {
        const loadedCheckTimer = setInterval(() => {
          if (chargeAnims.get(chargeAnim) !== null) {
            clearInterval(loadedCheckTimer);
            resolve();
          }
        }, 50);
      } else {
        resolve();
      }
    } else {
      chargeAnims.set(chargeAnim, null);
      // ER: an invalid/undefined ChargeAnim makes `ChargeAnim[chargeAnim]`
      // undefined → `toKebabCase("")` → a fetch of `battle-anims/.json`, which
      // the asset CDN 403s with a non-JSON body. The original code then called
      // `response.json()` with NO ok/content-type check, NO `.catch`, and only
      // `resolve()`d on success — so it threw an UNHANDLED rejection AND never
      // resolved, hanging move-anim load → a hard freeze (user-reported on daily
      // runs whose party had a move with a bad charge anim). Guard the empty key
      // and treat any load failure as "no charge anim" (placeholder + resolve),
      // mirroring the hardening already in `initMoveAnim`.
      const chargeAnimKey = ChargeAnim[chargeAnim];
      if (!chargeAnimKey) {
        populateMoveChargeAnim(chargeAnim, undefined);
        resolve();
        return;
      }
      cachedFetch(`./battle-anims/${toKebabCase(chargeAnimKey)}.json`)
        .then(response => {
          // Status only, as in initMoveAnim: the raw asset host serves JSON as text/plain.
          if (!response.ok) {
            throw new Error(`${response.status} ${response.statusText}`);
          }
          return response.json();
        })
        .then(ca => {
          if (Array.isArray(ca)) {
            populateMoveChargeAnim(chargeAnim, ca[0]);
            populateMoveChargeAnim(chargeAnim, ca[1]);
          } else {
            populateMoveChargeAnim(chargeAnim, ca);
          }
          resolve();
        })
        .catch(() => {
          populateMoveChargeAnim(chargeAnim, undefined);
          resolve();
        });
    }
  });
}

function populateMoveAnim(move: MoveId, animSource: any): void {
  const moveAnim = new AnimConfig(animSource);
  if (moveAnims.get(move) === null) {
    moveAnims.set(move, moveAnim);
    return;
  }
  moveAnims.set(move, [moveAnims.get(move) as AnimConfig, moveAnim]);
}

function populateMoveChargeAnim(chargeAnim: ChargeAnim, animSource: any) {
  const moveChargeAnim = new AnimConfig(animSource);
  if (chargeAnims.get(chargeAnim) === null) {
    chargeAnims.set(chargeAnim, moveChargeAnim);
    return;
  }
  chargeAnims.set(chargeAnim, [chargeAnims.get(chargeAnim) as AnimConfig, moveChargeAnim]);
}

export function loadCommonAnimAssets(startLoad?: boolean): Promise<void> {
  return new Promise(resolve => {
    loadAnimAssets(Array.from(commonAnims.values()), startLoad).then(() => resolve());
  });
}

/**
 * Loads encounter animation assets to scene
 * MUST be called after {@linkcode initEncounterAnims()} to load all required animations properly
 * @param startLoad
 */
export async function loadEncounterAnimAssets(startLoad?: boolean): Promise<void> {
  await loadAnimAssets(Array.from(encounterAnims.values()), startLoad);
}

export function loadMoveAnimAssets(moveIds: MoveId[], startLoad?: boolean): Promise<void> {
  return new Promise(resolve => {
    const expandedIds = new Set<MoveId>(moveIds);
    for (const m of moveIds) {
      for (const donorId of collectExtraLayerDonorIds(m)) {
        expandedIds.add(donorId);
      }
    }
    const moveAnimations = [...expandedIds]
      .flatMap(m => {
        const entry = moveAnims.get(m);
        if (!entry) {
          return [];
        }
        return Array.isArray(entry) ? entry : [entry];
      })
      .filter((a): a is AnimConfig => Boolean(a));
    for (const moveId of moveIds) {
      const chargeAnimSource = allMoves[moveId].isChargingMove()
        ? allMoves[moveId]
        : (allMoves[moveId].getAttrs("DelayedAttackAttr")[0] ?? allMoves[moveId].getAttrs("BeakBlastHeaderAttr")[0]);
      if (chargeAnimSource) {
        const moveChargeAnims = chargeAnims.get(chargeAnimSource.chargeAnim);
        // A charge anim that failed to load is missing here; skip it rather than throw and stall the caller.
        if (moveChargeAnims) {
          moveAnimations.push(moveChargeAnims instanceof AnimConfig ? moveChargeAnims : moveChargeAnims[0]);
          if (Array.isArray(moveChargeAnims)) {
            moveAnimations.push(moveChargeAnims[1]);
          }
        }
      }
    }
    loadAnimAssets(moveAnimations, startLoad).then(() => resolve());
  });
}

function loadAnimAssets(anims: AnimConfig[], startLoad?: boolean): Promise<void> {
  return new Promise(resolve => {
    const backgrounds = new Set<string>();
    const sounds = new Set<string>();
    let queuedAny = false;
    for (const a of anims) {
      if (!a || a.frames?.length === 0) {
        continue;
      }
      const animSounds = a.getSoundResourceNames();
      for (const ms of animSounds) {
        sounds.add(ms);
      }
      const animBackgrounds = a.getBackgroundResourceNames();
      for (const abg of animBackgrounds) {
        backgrounds.add(abg);
      }
      if (a.graphic && !globalScene.textures.exists(a.graphic)) {
        globalScene.loadSpritesheet(a.graphic, "battle_anims", 96);
        queuedAny = true;
      }
    }
    for (const bg of backgrounds) {
      if (!globalScene.textures.exists(bg)) {
        globalScene.loadImage(bg, "battle_anims");
        queuedAny = true;
      }
    }
    for (const s of sounds) {
      if (!globalScene.cache.audio.exists(`battle_anims/${s}`)) {
        globalScene.loadSe(s, "battle_anims", s);
        queuedAny = true;
      }
    }
    if (startLoad) {
      if (!queuedAny && !globalScene.load.isLoading()) {
        resolve();
        return;
      }
      const onComplete = () => resolve();
      globalScene.load.once(Phaser.Loader.Events.COMPLETE, onComplete);
      if (!globalScene.load.isLoading()) {
        globalScene.load.start();
      }
      if (!globalScene.load.isLoading()) {
        globalScene.load.off(Phaser.Loader.Events.COMPLETE, onComplete);
        resolve();
      }
    } else {
      resolve();
    }
  });
}

interface GraphicFrameData {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  angle: number;
}

const userFocusX = 106;
const userFocusY = 148 - 32;
const targetFocusX = 234;
const targetFocusY = 84 - 32;

function transformPoint(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  x4: number,
  y4: number,
  px: number,
  py: number,
): [x: number, y: number] {
  const yIntersect = yAxisIntersect(x1, y1, x2, y2, px, py);
  return repositionY(x3, y3, x4, y4, yIntersect[0], yIntersect[1]);
}

function yAxisIntersect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  px: number,
  py: number,
): [x: number, y: number] {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const x = dx === 0 ? 0 : (px - x1) / dx;
  const y = dy === 0 ? 0 : (py - y1) / dy;
  return [x, y];
}

function repositionY(x1: number, y1: number, x2: number, y2: number, tx: number, ty: number): [x: number, y: number] {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const x = x1 + tx * dx;
  const y = y1 + ty * dy;
  return [x, y];
}

function isReversed(src1: number, src2: number, dst1: number, dst2: number) {
  if (src1 === src2) {
    return false;
  }
  if (src1 < src2) {
    return dst1 > dst2;
  }
  return dst1 < dst2;
}

interface SpriteCache {
  [key: number]: Phaser.GameObjects.Sprite[];
}

function parseRecolorHex(hex: string | undefined): number | null {
  if (!hex) {
    return null;
  }
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return null;
  }
  return Number.parseInt(clean, 16);
}

function blendWhiteToTint(tintHex: number, strength: number): number {
  const s = Math.max(0, Math.min(1, strength));
  const r = Math.round(255 + (((tintHex >> 16) & 0xff) - 255) * s);
  const g = Math.round(255 + (((tintHex >> 8) & 0xff) - 255) * s);
  const b = Math.round(255 + ((tintHex & 0xff) - 255) * s);
  return (r << 16) | (g << 8) | b;
}

/**
 * Applies a Move Studio {@linkcode MoveAnimRecolorSpec} (hue shift, saturation, brightness,
 * invert, and hex tint) to a Phaser move-animation VFX sprite or background tile sprite.
 * Uses WebGL ColorMatrix PostFX when available and safely falls back to sprite tinting.
 */
function resolveRecolorPalette(recolor: MoveAnimRecolorSpec | undefined): number[] {
  if (!recolor) {
    return [];
  }
  if (Array.isArray(recolor.colors) && recolor.colors.length >= 2) {
    const parsed = recolor.colors.map(c => parseRecolorHex(c)).filter((n): n is number => n !== null);
    if (parsed.length >= 2) {
      return parsed;
    }
  }
  const single = parseRecolorHex(recolor.tint);
  return single === null ? [] : [single];
}

function lerpRgb(c1: number, c2: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round(((c1 >> 16) & 0xff) + (((c2 >> 16) & 0xff) - ((c1 >> 16) & 0xff)) * k);
  const g = Math.round(((c1 >> 8) & 0xff) + (((c2 >> 8) & 0xff) - ((c1 >> 8) & 0xff)) * k);
  const b = Math.round((c1 & 0xff) + ((c2 & 0xff) - (c1 & 0xff)) * k);
  return (r << 16) | (g << 8) | b;
}

function samplePaletteAt(palette: readonly number[], t: number): number {
  if (palette.length === 0) {
    return 0xffffff;
  }
  if (palette.length === 1) {
    return palette[0];
  }
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (palette.length - 1);
  const idx = Math.min(palette.length - 2, Math.floor(scaled));
  return lerpRgb(palette[idx], palette[idx + 1], scaled - idx);
}

/**
 * Applies single-color or multi-color (`colors[]` gradient or cycle) tinting to a Phaser VFX object.
 */
export function applyPaletteTintToGameObject(
  obj: Phaser.GameObjects.GameObject | null | undefined,
  recolor: MoveAnimRecolorSpec | undefined,
  frameProgress = 0,
): void {
  if (!obj || !recolor) {
    return;
  }
  const tintHost = obj as unknown as {
    setTint?: (topLeft: number, topRight?: number, bottomLeft?: number, bottomRight?: number) => unknown;
  };
  if (typeof tintHost.setTint !== "function") {
    return;
  }
  const palette = resolveRecolorPalette(recolor);
  if (palette.length === 0) {
    return;
  }
  const strength =
    typeof recolor.tintStrength === "number" && Number.isFinite(recolor.tintStrength) ? recolor.tintStrength : 0.7;
  if (strength <= 0) {
    return;
  }
  const blended = palette.map(c => blendWhiteToTint(c, strength));
  if (blended.length === 1) {
    tintHost.setTint(blended[0]);
    return;
  }
  if (recolor.colorMode === "cycle") {
    tintHost.setTint(samplePaletteAt(blended, frameProgress));
    return;
  }
  // Default "gradient": paint multi-color 4-corner WebGL gradient across the sprite.
  if (blended.length === 2) {
    tintHost.setTint(blended[0], blended[1], blended[0], blended[1]);
  } else if (blended.length === 3) {
    tintHost.setTint(blended[0], blended[1], blended[1], blended[2]);
  } else {
    tintHost.setTint(
      samplePaletteAt(blended, 0),
      samplePaletteAt(blended, 1 / 3),
      samplePaletteAt(blended, 2 / 3),
      samplePaletteAt(blended, 1),
    );
  }
}

export function applyAnimRecolorToGameObject(
  obj: Phaser.GameObjects.GameObject | null | undefined,
  recolor: MoveAnimRecolorSpec | undefined,
  frameProgress = 0,
): void {
  if (!obj || !recolor) {
    return;
  }
  const hue = typeof recolor.hue === "number" && Number.isFinite(recolor.hue) ? recolor.hue : 0;
  const saturate = typeof recolor.saturate === "number" && Number.isFinite(recolor.saturate) ? recolor.saturate : 1;
  const brightness =
    typeof recolor.brightness === "number" && Number.isFinite(recolor.brightness) ? recolor.brightness : 1;
  const invert = recolor.invert === true;
  const needsMatrix = hue !== 0 || Math.abs(saturate - 1) > 0.005 || Math.abs(brightness - 1) > 0.005 || invert;

  const fxHost = obj as unknown as {
    postFX?: {
      addColorMatrix?: () => {
        hue: (deg: number, multiply?: boolean) => unknown;
        saturate: (val: number, multiply?: boolean) => unknown;
        brightness: (val: number, multiply?: boolean) => unknown;
        negative: (multiply?: boolean) => unknown;
      };
    };
  };

  if (needsMatrix && typeof fxHost.postFX?.addColorMatrix === "function") {
    try {
      const cm = fxHost.postFX.addColorMatrix();
      let hasOp = false;
      if (hue !== 0) {
        cm.hue(hue, hasOp);
        hasOp = true;
      }
      if (Math.abs(saturate - 1) > 0.005) {
        cm.saturate(saturate - 1, hasOp);
        hasOp = true;
      }
      if (Math.abs(brightness - 1) > 0.005) {
        cm.brightness(brightness, hasOp);
        hasOp = true;
      }
      if (invert) {
        cm.negative(hasOp);
      }
    } catch {
      // Non-WebGL / headless mock scenes gracefully skip PostFX.
    }
  }

  applyPaletteTintToGameObject(obj, recolor, frameProgress);
}

export abstract class BattleAnim {
  public user: Pokemon | null;
  public target: Pokemon | null;
  public sprites: Phaser.GameObjects.Sprite[];
  public bgSprite: Phaser.GameObjects.TileSprite | Phaser.GameObjects.Rectangle;
  /**
   * Will attempt to play as much of an animation as possible, even if not all targets are on the field.
   * Will also play the animation, even if the user has selected "Move Animations" OFF in Settings.
   * Exclusively used by MEs atm, for visual animations at the start of an encounter.
   */
  public playRegardlessOfIssues: boolean;

  private srcLine: number[];
  private dstLine: number[];

  constructor(user?: Pokemon, target?: Pokemon, playRegardlessOfIssues = false) {
    this.user = user ?? null;
    this.target = target ?? null;
    this.sprites = [];
    this.playRegardlessOfIssues = playRegardlessOfIssues;
  }

  abstract getAnim(): AnimConfig | null;

  abstract isOppAnim(): boolean;

  getAnimRecolor(): MoveAnimRecolorSpec | undefined {
    return;
  }

  /** Optional screen-pixel offset applied to VFX graphic sprites (used by multi-layer moves). */
  getAnimOffset(): { x: number; y: number } {
    return { x: 0, y: 0 };
  }

  /** When true (secondary layers in a multi-layer move), skips hiding/duplicating Pokemon sprites. */
  protected isOverlayOnly(): boolean {
    return false;
  }

  /**
   * Estimate this animation's 1x-speed playback duration in milliseconds so
   * Living Sprite attack clips can sync their tempo to the move VFX.
   */
  public getEstimatedDurationMs(): number | undefined {
    const anim = this.getAnim();
    const frameCount = anim?.frames?.length ?? 0;
    if (frameCount <= 0) {
      return;
    }
    const animRecolor = this.getAnimRecolor();
    const vfxSpeed = Math.max(0.5, Math.min(2.0, Number(animRecolor?.speed ?? 1) || 1));
    return Math.round(frameCount * (getFrameMs(3) / vfxSpeed));
  }

  protected isHideUser(): boolean {
    return false;
  }

  protected isHideTarget(): boolean {
    return false;
  }

  private getGraphicFrameData(
    frames: AnimFrame[],
    userHalfHeight: number,
    targetHalfHeight: number,
  ): Map<number, Map<AnimFrameTarget, GraphicFrameData>> {
    const ret: Map<number, Map<AnimFrameTarget, GraphicFrameData>> = new Map([
      [AnimFrameTarget.GRAPHIC, new Map<AnimFrameTarget, GraphicFrameData>()],
      [AnimFrameTarget.USER, new Map<AnimFrameTarget, GraphicFrameData>()],
      [AnimFrameTarget.TARGET, new Map<AnimFrameTarget, GraphicFrameData>()],
    ]);

    // Frame geometry is anchored to the exact render surfaces captured by play(). Re-reading
    // Pokemon.getSprite() here is unsafe: Mystery encounters and other boundary transitions may
    // retire/rebuild those children while a low-frame-rate tween is still draining.
    const [userInitialX, userInitialY, targetInitialX, targetInitialY] = this.dstLine;

    let g = 0;
    let u = 0;
    let t = 0;

    for (const frame of frames) {
      let x = frame.x + 106;
      let y = frame.y + 116;
      let scaleX = (frame.zoomX / 100) * (frame.mirror ? -1 : 1);
      const scaleY = frame.zoomY / 100;
      switch (frame.focus) {
        case AnimFocus.TARGET:
          x += targetInitialX - targetFocusX;
          y += targetInitialY - targetHalfHeight - targetFocusY;
          break;
        case AnimFocus.USER:
          x += userInitialX - userFocusX;
          y += userInitialY - userHalfHeight - userFocusY;
          break;
        case AnimFocus.USER_TARGET:
          {
            const point = transformPoint(
              this.srcLine[0],
              this.srcLine[1],
              this.srcLine[2],
              this.srcLine[3],
              this.dstLine[0],
              this.dstLine[1] - userHalfHeight,
              this.dstLine[2],
              this.dstLine[3] - targetHalfHeight,
              x,
              y,
            );
            x = point[0];
            y = point[1];
            if (
              frame.target === AnimFrameTarget.GRAPHIC
              && isReversed(this.srcLine[0], this.srcLine[2], this.dstLine[0], this.dstLine[2])
            ) {
              scaleX *= -1;
            }
          }
          break;
      }
      const angle = -frame.angle;
      const key = frame.target === AnimFrameTarget.GRAPHIC ? g++ : frame.target === AnimFrameTarget.USER ? u++ : t++;
      ret.get(frame.target)!.set(key, { x, y, scaleX, scaleY, angle }); // TODO: is the bang correct?
    }

    return ret;
  }

  play(onSubstitute?: boolean, callback?: () => void) {
    const isOppAnim = this.isOppAnim();
    const user = isOppAnim ? this.target! : this.user!;
    const target = isOppAnim ? this.user! : this.target!; // TODO: These bangs are LITERALLY not correct at all

    if (!target?.isOnField() && !this.playRegardlessOfIssues) {
      if (callback) {
        callback();
      }
      return;
    }

    const targetSubstitute = onSubstitute && user !== target ? target.getTag(BattlerTagType.SUBSTITUTE) : null;

    const userSprite = user.getSprite();
    const targetSprite = targetSubstitute?.sprite ?? target.getSprite();

    // Pokemon.getSprite() is transiently nullable at runtime while a field actor is being rebuilt.
    // An animation is presentation-only, so failing closed by completing it is safer than crashing
    // the phase/tween callback and stranding the authoritative control frontier.
    if (!userSprite || !targetSprite) {
      callback?.();
      return;
    }

    const spriteCache: SpriteCache = {
      [AnimFrameTarget.GRAPHIC]: [],
      [AnimFrameTarget.USER]: [],
      [AnimFrameTarget.TARGET]: [],
    };
    const spritePriorities: number[] = [];

    let completed = false;
    let hidUserSprite = false;
    const cleanUpAndComplete = () => {
      if (completed) {
        return;
      }
      completed = true;
      if (userSprite.active) {
        userSprite.setPosition(0, 0);
        userSprite.setScale(1);
        userSprite.setAlpha(1);
        userSprite.pipelineData["tone"] = [0.0, 0.0, 0.0, 0.0];
        userSprite.setAngle(0);
        userSprite.off("animationupdate");
      }
      if (targetSprite.active) {
        if (targetSubstitute) {
          targetSprite.setPosition(
            target.x - target.getSubstituteOffset()[0],
            target.y - target.getSubstituteOffset()[1],
          );
          targetSprite.setScale(target.getSpriteScale() * (target.isPlayer() ? 0.5 : 1));
          targetSprite.setAlpha(1);
        } else {
          targetSprite.setPosition(0, 0);
          targetSprite.setScale(1);
          targetSprite.setAlpha(1);
        }
        targetSprite.pipelineData["tone"] = [0.0, 0.0, 0.0, 0.0];
        targetSprite.setAngle(0);
        targetSprite.off("animationupdate");
      }

      // Remove animation event listeners to enable sprites to be freed.
      /**
       * This and `targetSpriteToShow` are used to restore context lost
       * from the `isOppAnim` swap. Using these references instead of `this.user`
       * and `this.target` prevent the target's Substitute doll from disappearing
       * after being the target of an animation.
       */
      const userSpriteToShow = isOppAnim ? targetSprite : userSprite;
      const targetSpriteToShow = isOppAnim ? userSprite : targetSprite;
      if (hidUserSprite && userSprite.active) {
        const nextHideCount = Math.max(0, Number(userSprite.getData("erMoveAnimHideCount") ?? 1) - 1);
        userSprite.setData("erMoveAnimHideCount", nextHideCount);
      }
      if (!this.isOverlayOnly()) {
        const userStillHiddenBySibling =
          userSpriteToShow === userSprite && Number(userSprite.getData("erMoveAnimHideCount") ?? 0) > 0;
        if (!this.isHideUser() && userSpriteToShow.active && !userStillHiddenBySibling) {
          userSpriteToShow.setVisible(true);
        }
        if (
          !this.isHideTarget()
          && targetSpriteToShow.active
          && (targetSpriteToShow !== userSpriteToShow || !this.isHideUser())
        ) {
          targetSpriteToShow.setVisible(true);
        }
      }
      for (const ms of Object.values(spriteCache).flat()) {
        if (ms?.active) {
          ms.destroy();
        }
      }
      if (this.bgSprite?.active) {
        this.bgSprite.destroy();
      }
      callback?.();
    };

    if (!globalScene.moveAnimations && !this.playRegardlessOfIssues) {
      return cleanUpAndComplete();
    }

    const anim = this.getAnim();

    const userInitialX = user.x;
    const userInitialY = user.y;
    const targetInitialX = targetSubstitute?.sprite?.x ?? target.x;
    const targetInitialY = targetSubstitute?.sprite?.y ?? target.y;
    const userHalfHeight = userSprite.displayHeight / 2;
    const targetHalfHeight = targetSprite.displayHeight / 2;

    this.srcLine = [userFocusX, userFocusY, targetFocusX, targetFocusY];
    this.dstLine = [userInitialX, userInitialY, targetInitialX, targetInitialY];

    let r = anim?.frames.length ?? 0;
    let f = 0;

    let playbackTween: Phaser.Tweens.Tween | undefined;
    const presentationActorsIntact = (): boolean =>
      user.active
      && target.active
      && userSprite.active
      && targetSprite.active
      && user.getSprite() === userSprite
      && (targetSubstitute?.sprite ?? target.getSprite()) === targetSprite;
    const abortRetiredPresentation = () => {
      playbackTween?.stop();
      cleanUpAndComplete();
    };

    const animRecolor = this.getAnimRecolor();
    const vfxSpeed = Math.max(0.5, Math.min(2.0, Number(animRecolor?.speed ?? 1) || 1));
    const vfxScale = Math.max(0.5, Math.min(2.0, Number(animRecolor?.scale ?? 1) || 1));
    const vfxAngleOffset =
      typeof animRecolor?.angleOffset === "number" && Number.isFinite(animRecolor.angleOffset)
        ? Math.max(-180, Math.min(180, animRecolor.angleOffset))
        : 0;
    const vfxOpacity =
      typeof animRecolor?.opacity === "number" && Number.isFinite(animRecolor.opacity)
        ? Math.max(0.2, Math.min(1.0, animRecolor.opacity))
        : 1;
    const vfxFlipX = animRecolor?.flipX === true ? -1 : 1;
    const vfxFlipY = animRecolor?.flipY === true ? -1 : 1;
    const vfxAdditive = animRecolor?.additive === true;
    const overlayOnly = this.isOverlayOnly();
    const animOffset = this.getAnimOffset();
    const isColorCycle = Boolean(
      animRecolor?.colors && animRecolor.colors.length >= 2 && animRecolor.colorMode === "cycle",
    );
    const totalFrames = anim?.frames.length ?? 0;

    playbackTween = globalScene.tweens.addCounter({
      duration: getFrameMs(3) / vfxSpeed,
      repeat: totalFrames,
      onRepeat: () => {
        if (completed) {
          return;
        }
        if (!presentationActorsIntact()) {
          abortRetiredPresentation();
          return;
        }
        if (!f && !overlayOnly) {
          if (!hidUserSprite && userSprite.active) {
            hidUserSprite = true;
            userSprite.setData("erMoveAnimHideCount", Number(userSprite.getData("erMoveAnimHideCount") ?? 0) + 1);
          }
          userSprite.setVisible(false);
          targetSprite.setVisible(false);
        }

        const frameProgress = totalFrames > 1 ? f / (totalFrames - 1) : 0;
        const spriteFrames = anim!.frames[f]; // TODO: is the bang correcT?
        const frameData = this.getGraphicFrameData(anim!.frames[f], userHalfHeight, targetHalfHeight);
        let u = 0;
        let t = 0;
        let g = 0;
        for (const frame of spriteFrames) {
          if (frame.target === AnimFrameTarget.GRAPHIC) {
            const sprites = spriteCache[AnimFrameTarget.GRAPHIC];
            if (g === sprites.length) {
              const newSprite: Phaser.GameObjects.Sprite = globalScene.addFieldSprite(0, 0, anim!.graphic, 1); // TODO: is the bang correct?
              applyAnimRecolorToGameObject(newSprite, animRecolor, frameProgress);
              sprites.push(newSprite);
              globalScene.field.add(newSprite);
              spritePriorities.push(1);
            }

            const graphicIndex = g++;
            const moveSprite = sprites[graphicIndex];
            if (spritePriorities[graphicIndex] !== frame.priority) {
              spritePriorities[graphicIndex] = frame.priority;
              /** Move the position that the moveSprite is rendered in based on the priority.
               * @param priority The priority level to draw the sprite.
               * - 0: Draw the sprite in front of the pokemon on the field.
               * - 1: Draw the sprite in front of the user pokemon.
               * - 2: Draw the sprite in front of its `bgSprite` (if it has one), or its
               * `AnimFocus` (if that is user/target), otherwise behind everything.
               * - 3: Draw the sprite behind its `AnimFocus` (if that is user/target), otherwise in front of everything.
               */
              const setSpritePriority = (priority: number) => {
                /** The sprite we are moving the moveSprite in relation to */
                let targetSprite: Phaser.GameObjects.GameObject | nil;
                /** The method that is being used to move the sprite.*/
                let moveFunc:
                  | ((sprite: Phaser.GameObjects.GameObject, target: Phaser.GameObjects.GameObject) => void)
                  | ((sprite: Phaser.GameObjects.GameObject) => void) = globalScene.field.bringToTop;

                if (priority === 0) {
                  // Place the sprite in front of the pokemon on the field.
                  targetSprite = globalScene.getEnemyField().find(p => p) ?? globalScene.getPlayerField().find(p => p);
                  moveFunc = globalScene.field.moveBelow;
                } else if (priority === 2 && this.bgSprite) {
                  moveFunc = globalScene.field.moveAbove;
                  targetSprite = this.bgSprite;
                } else if (priority === 2 || priority === 3) {
                  moveFunc = priority === 2 ? globalScene.field.moveBelow : globalScene.field.moveAbove;
                  if (frame.focus === AnimFocus.USER) {
                    targetSprite = this.user;
                  } else if (frame.focus === AnimFocus.TARGET) {
                    targetSprite = this.target;
                  }
                }
                // If target sprite is not undefined and exists in the field container, then move the sprite using the moveFunc.
                // Otherwise, default to just bringing it to the top.
                targetSprite && globalScene.field.exists(targetSprite)
                  ? moveFunc.bind(globalScene.field)(moveSprite as Phaser.GameObjects.GameObject, targetSprite)
                  : globalScene.field.bringToTop(moveSprite as Phaser.GameObjects.GameObject);
              };
              setSpritePriority(frame.priority);
            }
            const hasGraphicFrame = moveSprite.texture.has(String(frame.graphicFrame));
            if (hasGraphicFrame) {
              moveSprite.setFrame(frame.graphicFrame);
            }
            //console.log(AnimFocus[frame.focus]);

            if (isColorCycle) {
              applyPaletteTintToGameObject(moveSprite, animRecolor, frameProgress);
            }
            const graphicFrameData = frameData.get(frame.target)!.get(graphicIndex)!; // TODO: are those bangs correct?
            moveSprite.setPosition(graphicFrameData.x + animOffset.x, graphicFrameData.y + animOffset.y);
            moveSprite.setAngle(graphicFrameData.angle + vfxAngleOffset);
            moveSprite.setScale(
              graphicFrameData.scaleX * vfxScale * vfxFlipX,
              graphicFrameData.scaleY * vfxScale * vfxFlipY,
            );

            moveSprite.setAlpha((frame.opacity / 255) * vfxOpacity);
            moveSprite.setVisible(frame.visible && hasGraphicFrame);
            moveSprite.setBlendMode(
              vfxAdditive
                ? Phaser.BlendModes.ADD
                : frame.blendType === AnimBlendType.NORMAL
                  ? Phaser.BlendModes.NORMAL
                  : frame.blendType === AnimBlendType.ADD
                    ? Phaser.BlendModes.ADD
                    : Phaser.BlendModes.DIFFERENCE,
            );
          } else {
            if (overlayOnly) {
              continue;
            }
            const isUser = frame.target === AnimFrameTarget.USER;
            if (isUser && target === user) {
              continue;
            }
            if (this.playRegardlessOfIssues && frame.target === AnimFrameTarget.TARGET && !target.isOnField()) {
              continue;
            }
            const sprites = spriteCache[isUser ? AnimFrameTarget.USER : AnimFrameTarget.TARGET];
            const spriteSource = isUser ? userSprite : targetSprite;
            if ((isUser ? u : t) === sprites.length) {
              if (isUser || !targetSubstitute) {
                const sprite = globalScene.addPokemonSprite(
                  isUser ? user! : target,
                  0,
                  0,
                  spriteSource!.texture,
                  spriteSource!.frame.name,
                  true,
                ); // TODO: are those bangs correct?
                const animMon = isUser ? user! : target;
                // The copy is not a child of the Pokemon, so carry over what the pipeline reads from the real sprite.
                ["spriteColors", "fusionSpriteColors", "teraColor", "isTerastallized"].map(
                  k => (sprite.pipelineData[k] = animMon.getSprite().pipelineData[k]),
                ); // TODO: are those bangs correct?
                sprite.setPipelineData(
                  "spriteKey",
                  getErShinyLabPaletteVariantCacheKey(animMon, spriteSource.texture.key)
                    ?? animMon.getBattleSpriteKey(),
                );
                sprite.setPipelineData("shiny", (isUser ? user : target).shiny);
                sprite.setPipelineData("variant", (isUser ? user : target).variant);
                sprite.setPipelineData("ignoreFieldPos", true);
                spriteSource.on("animationupdate", (_anim, frame) => {
                  if (sprite.active) {
                    sprite.setFrame(frame.textureFrame);
                  }
                });
                globalScene.field.add(sprite);
                sprites.push(sprite);
              } else {
                const sprite = globalScene.addFieldSprite(spriteSource.x, spriteSource.y, spriteSource.texture);
                spriteSource.on("animationupdate", (_anim, frame) => {
                  if (sprite.active) {
                    sprite.setFrame(frame.textureFrame);
                  }
                });
                globalScene.field.add(sprite);
                sprites.push(sprite);
              }
            }

            const spriteIndex = isUser ? u++ : t++;
            const pokemonSprite = sprites[spriteIndex];
            const graphicFrameData = frameData.get(frame.target)!.get(spriteIndex)!; // TODO: are the bangs correct?
            const spriteSourceScale =
              isUser || !targetSubstitute
                ? spriteSource.parentContainer.scale
                : target.getSpriteScale() * (target.isPlayer() ? 0.5 : 1);
            pokemonSprite.setPosition(
              graphicFrameData.x,
              graphicFrameData.y - (spriteSource.height / 2) * (spriteSourceScale - 1),
            );

            pokemonSprite.setAngle(graphicFrameData.angle);
            pokemonSprite.setScale(
              graphicFrameData.scaleX * spriteSourceScale,
              graphicFrameData.scaleY * spriteSourceScale,
            );

            pokemonSprite.setData("locked", frame.locked);

            pokemonSprite.setAlpha(frame.opacity / 255);
            pokemonSprite.pipelineData["tone"] = frame.tone;
            pokemonSprite.setVisible(frame.visible && (isUser ? user.visible : target.visible));
            pokemonSprite.setBlendMode(
              frame.blendType === AnimBlendType.NORMAL
                ? Phaser.BlendModes.NORMAL
                : frame.blendType === AnimBlendType.ADD
                  ? Phaser.BlendModes.ADD
                  : Phaser.BlendModes.DIFFERENCE,
            );
          }
        }
        if (anim?.frameTimedEvents.has(f)) {
          const base = anim.frames.length - f;
          // Bang is correct due to `has` check above, which cannot return true for an undefined / null `f`
          for (const event of anim.frameTimedEvents.get(f)!) {
            r = Math.max(base + event.execute(this), r);
          }
        }
        const targets = getEnumValues(AnimFrameTarget);
        for (const i of targets) {
          const count = i === AnimFrameTarget.GRAPHIC ? g : i === AnimFrameTarget.USER ? u : t;
          if (count < spriteCache[i].length) {
            const spritesToRemove = spriteCache[i].slice(count, spriteCache[i].length);
            for (const rs of spritesToRemove) {
              if (!rs.getData("locked") as boolean) {
                const spriteCacheIndex = spriteCache[i].indexOf(rs);
                spriteCache[i].splice(spriteCacheIndex, 1);
                if (i === AnimFrameTarget.GRAPHIC) {
                  spritePriorities.splice(spriteCacheIndex, 1);
                }
                rs.destroy();
              }
            }
          }
        }
        f++;
        r--;
      },
      onComplete: () => {
        if (completed) {
          return;
        }
        for (const ms of Object.values(spriteCache).flat()) {
          if (ms && !ms.getData("locked")) {
            ms.destroy();
          }
        }
        if (r) {
          globalScene.tweens.addCounter({
            duration: getFrameMs(r),
            onComplete: () => cleanUpAndComplete(),
          });
        } else {
          cleanUpAndComplete();
        }
      },
    });
  }

  private getGraphicFrameDataWithoutTarget(
    frames: AnimFrame[],
    targetInitialX: number,
    targetInitialY: number,
  ): Map<number, Map<AnimFrameTarget, GraphicFrameData>> {
    const ret: Map<number, Map<AnimFrameTarget, GraphicFrameData>> = new Map([
      [AnimFrameTarget.GRAPHIC, new Map<AnimFrameTarget, GraphicFrameData>()],
      [AnimFrameTarget.USER, new Map<AnimFrameTarget, GraphicFrameData>()],
      [AnimFrameTarget.TARGET, new Map<AnimFrameTarget, GraphicFrameData>()],
    ]);

    let g = 0;
    let u = 0;
    let t = 0;

    for (const frame of frames) {
      let { x, y } = frame;
      const scaleX = (frame.zoomX / 100) * (frame.mirror ? -1 : 1);
      const scaleY = frame.zoomY / 100;
      x += targetInitialX;
      y += targetInitialY;
      const angle = -frame.angle;
      const key = frame.target === AnimFrameTarget.GRAPHIC ? g++ : frame.target === AnimFrameTarget.USER ? u++ : t++;
      ret.get(frame.target)?.set(key, {
        x,
        y,
        scaleX,
        scaleY,
        angle,
      });
    }

    return ret;
  }

  /**
   * @param targetInitialX
   * @param targetInitialY
   * @param frameTimeMult
   * @param frameTimedEventPriority
   * - 0 is behind all other sprites (except BG)
   * - 1 on top of player field
   * - 3 is on top of both fields
   * - 5 is on top of player sprite
   * @param callback
   */
  playWithoutTargets(
    targetInitialX: number,
    targetInitialY: number,
    frameTimeMult: number,
    frameTimedEventPriority?: 0 | 1 | 3 | 5,
    callback?: () => void,
  ) {
    const spriteCache: SpriteCache = {
      [AnimFrameTarget.GRAPHIC]: [],
      [AnimFrameTarget.USER]: [],
      [AnimFrameTarget.TARGET]: [],
    };

    const cleanUpAndComplete = () => {
      for (const ms of Object.values(spriteCache).flat()) {
        if (ms) {
          ms.destroy();
        }
      }
      if (this.bgSprite) {
        this.bgSprite.destroy();
      }
      if (callback) {
        callback();
      }
    };

    if (!globalScene.moveAnimations && !this.playRegardlessOfIssues) {
      return cleanUpAndComplete();
    }

    const anim = this.getAnim();
    if (!anim) {
      return cleanUpAndComplete();
    }

    this.srcLine = [userFocusX, userFocusY, targetFocusX, targetFocusY];
    this.dstLine = [150, 75, targetInitialX, targetInitialY];

    let totalFrames = anim!.frames.length;
    let frameCount = 0;

    let existingFieldSprites = globalScene.field.getAll().slice(0);

    globalScene.tweens.addCounter({
      duration: getFrameMs(3) * frameTimeMult,
      repeat: anim!.frames.length,
      onRepeat: () => {
        existingFieldSprites = globalScene.field.getAll().slice(0);
        const spriteFrames = anim!.frames[frameCount];
        const frameData = this.getGraphicFrameDataWithoutTarget(
          anim!.frames[frameCount],
          targetInitialX,
          targetInitialY,
        );
        let graphicFrameCount = 0;
        for (const frame of spriteFrames) {
          if (frame.target !== AnimFrameTarget.GRAPHIC) {
            console.log("Encounter animations do not support targets");
            continue;
          }

          const sprites = spriteCache[AnimFrameTarget.GRAPHIC];
          if (graphicFrameCount === sprites.length) {
            const newSprite: Phaser.GameObjects.Sprite = globalScene.addFieldSprite(0, 0, anim!.graphic, 1);
            sprites.push(newSprite);
            globalScene.field.add(newSprite);
          }

          const graphicIndex = graphicFrameCount++;
          const moveSprite = sprites[graphicIndex];
          if (frame.priority != null) {
            const setSpritePriority = (priority: number) => {
              if (existingFieldSprites.length > priority) {
                // Move to specified priority index
                const index = globalScene.field.getIndex(existingFieldSprites[priority]);
                globalScene.field.moveTo(moveSprite, index);
              } else {
                // Move to top of scene
                globalScene.field.moveTo(moveSprite, globalScene.field.getAll().length - 1);
              }
            };
            setSpritePriority(frame.priority);
          }
          const hasGraphicFrame = moveSprite.texture.has(String(frame.graphicFrame));
          if (hasGraphicFrame) {
            moveSprite.setFrame(frame.graphicFrame);
          }

          const graphicFrameData = frameData.get(frame.target)?.get(graphicIndex);
          if (graphicFrameData) {
            moveSprite.setPosition(graphicFrameData.x, graphicFrameData.y);
            moveSprite.setAngle(graphicFrameData.angle);
            moveSprite.setScale(graphicFrameData.scaleX, graphicFrameData.scaleY);

            moveSprite.setAlpha(frame.opacity / 255);
            moveSprite.setVisible(frame.visible && hasGraphicFrame);
            moveSprite.setBlendMode(
              frame.blendType === AnimBlendType.NORMAL
                ? Phaser.BlendModes.NORMAL
                : frame.blendType === AnimBlendType.ADD
                  ? Phaser.BlendModes.ADD
                  : Phaser.BlendModes.DIFFERENCE,
            );
          }
        }
        if (anim?.frameTimedEvents.get(frameCount)) {
          const base = anim.frames.length - frameCount;
          for (const event of anim.frameTimedEvents.get(frameCount)!) {
            totalFrames = Math.max(base + event.execute(this, frameTimedEventPriority), totalFrames);
          }
        }
        const targets = getEnumValues(AnimFrameTarget);
        for (const i of targets) {
          const count = graphicFrameCount;
          if (count < spriteCache[i].length) {
            const spritesToRemove = spriteCache[i].slice(count, spriteCache[i].length);
            for (const sprite of spritesToRemove) {
              if (!sprite.getData("locked") as boolean) {
                const spriteCacheIndex = spriteCache[i].indexOf(sprite);
                spriteCache[i].splice(spriteCacheIndex, 1);
                sprite.destroy();
              }
            }
          }
        }
        frameCount++;
        totalFrames--;
      },
      onComplete: () => {
        for (const sprite of Object.values(spriteCache).flat()) {
          if (sprite && !sprite.getData("locked")) {
            sprite.destroy();
          }
        }
        if (totalFrames) {
          globalScene.tweens.addCounter({
            duration: getFrameMs(totalFrames),
            onComplete: () => cleanUpAndComplete(),
          });
        } else {
          cleanUpAndComplete();
        }
      },
    });
  }
}

export class CommonBattleAnim extends BattleAnim {
  public commonAnim: CommonAnim | null;
  public customVfx?: ConditionVfxSpec | undefined;

  constructor(
    commonAnim: CommonAnim | null,
    user: Pokemon,
    target?: Pokemon,
    playOnEmptyField = false,
    customVfx?: ConditionVfxSpec,
  ) {
    super(user, target || user, playOnEmptyField);

    this.commonAnim = commonAnim;
    this.customVfx = customVfx;
  }

  override getAnimRecolor(): MoveAnimRecolorSpec | undefined {
    return this.customVfx?.animRecolor;
  }

  getAnim(): AnimConfig | null {
    if (this.customVfx?.animSourceKind === "none") {
      return null;
    }
    if (this.customVfx?.animSourceKind === "move" && typeof this.customVfx.animSourceMoveId === "number") {
      const mAnim = moveAnims.get(this.customVfx.animSourceMoveId as MoveId);
      if (mAnim) {
        return Array.isArray(mAnim) ? mAnim[0] : mAnim;
      }
    }
    return this.commonAnim ? (commonAnims.get(this.commonAnim) ?? null) : null;
  }

  isOppAnim(): boolean {
    return false;
  }
}

class CompositeLayerMoveAnim extends BattleAnim {
  private donorMove: MoveId;
  private parentMove: MoveId;
  private layer: MoveAnimLayerSpec;
  private overlayOnlyFlag: boolean;

  constructor(
    donorMove: MoveId,
    parentMove: MoveId,
    layer: MoveAnimLayerSpec,
    overlayOnly: boolean,
    user?: Pokemon,
    target?: Pokemon,
    playOnEmptyField = false,
  ) {
    super(user, target, playOnEmptyField);
    this.donorMove = donorMove;
    this.parentMove = parentMove;
    this.layer = layer;
    this.overlayOnlyFlag = overlayOnly;
  }

  getAnim(): AnimConfig {
    const entry = moveAnims.get(this.donorMove) ?? moveAnims.get(this.parentMove);
    return entry instanceof AnimConfig ? entry : (entry?.[this.user?.isPlayer() ? 0 : 1] as AnimConfig);
  }

  isOppAnim(): boolean {
    const entry = moveAnims.get(this.donorMove) ?? moveAnims.get(this.parentMove);
    return !this.user?.isPlayer() && Array.isArray(entry);
  }

  protected isHideUser(): boolean {
    return !this.overlayOnlyFlag && Boolean(allMoves[this.parentMove]?.hasFlag(MoveFlags.HIDE_USER));
  }

  protected isHideTarget(): boolean {
    return !this.overlayOnlyFlag && Boolean(allMoves[this.parentMove]?.hasFlag(MoveFlags.HIDE_TARGET));
  }

  protected override isOverlayOnly(): boolean {
    return this.overlayOnlyFlag;
  }

  override getAnimRecolor(): MoveAnimRecolorSpec | undefined {
    return this.layer.recolor;
  }

  override getAnimOffset(): { x: number; y: number } {
    const ox = typeof this.layer.offsetX === "number" && Number.isFinite(this.layer.offsetX) ? this.layer.offsetX : 0;
    const oy = typeof this.layer.offsetY === "number" && Number.isFinite(this.layer.offsetY) ? this.layer.offsetY : 0;
    return {
      x: Math.max(-120, Math.min(120, ox)),
      y: Math.max(-120, Math.min(120, oy)),
    };
  }
}

export class MoveAnim extends BattleAnim {
  public move: MoveId;

  constructor(move: MoveId, user: Pokemon, target: BattlerIndex, playOnEmptyField = false) {
    // Set target to the user pokemon if no target is found to avoid crashes
    super(user, globalScene.getField()[target] ?? user, playOnEmptyField);

    this.move = move;
  }

  getAnim(): AnimConfig {
    return moveAnims.get(this.move) instanceof AnimConfig
      ? (moveAnims.get(this.move) as AnimConfig)
      : (moveAnims.get(this.move)?.[this.user?.isPlayer() ? 0 : 1] as AnimConfig);
  }

  isOppAnim(): boolean {
    return !this.user?.isPlayer() && Array.isArray(moveAnims.get(this.move));
  }

  protected isHideUser(): boolean {
    return allMoves[this.move].hasFlag(MoveFlags.HIDE_USER);
  }

  override getAnimRecolor(): MoveAnimRecolorSpec | undefined {
    return getCustomMoveAnimRecolor(this.move);
  }

  protected getAnimLayers(): MoveAnimLayerSpec[] | undefined {
    return getCustomMoveAnimLayers(this.move);
  }

  public override getEstimatedDurationMs(): number | undefined {
    const layers = this.getAnimLayers();
    if (!layers || layers.length === 0) {
      return super.getEstimatedDurationMs();
    }
    let maxEnd = 0;
    for (const layer of layers) {
      const entry = moveAnims.get(layer.animSourceMoveId as MoveId) ?? moveAnims.get(this.move);
      const cfg = entry instanceof AnimConfig ? entry : entry?.[this.user?.isPlayer() ? 0 : 1];
      const frames = cfg?.frames?.length ?? 0;
      if (frames <= 0) {
        continue;
      }
      const speed = Math.max(0.5, Math.min(2.0, Number(layer.recolor?.speed ?? 1) || 1));
      const delay = Math.max(0, Math.min(3000, Number(layer.delayMs ?? 0) || 0));
      const end = delay + (frames * getFrameMs(3)) / speed;
      if (end > maxEnd) {
        maxEnd = end;
      }
    }
    return maxEnd > 0 ? maxEnd : super.getEstimatedDurationMs();
  }

  public override play(onSubstitute = false, callback?: () => void): void {
    const layers = this.getAnimLayers();
    if (!layers || layers.length === 0) {
      super.play(onSubstitute, callback);
      return;
    }
    if (!globalScene.moveAnimations && !this.playRegardlessOfIssues) {
      callback?.();
      return;
    }
    let remaining = layers.length;
    let finished = false;
    const onLayerDone = () => {
      remaining--;
      if (remaining <= 0 && !finished) {
        finished = true;
        callback?.();
      }
    };
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      const delay = Math.max(0, Math.min(3000, Math.round(Number(layer.delayMs ?? 0) || 0)));
      const startLayer = () => {
        try {
          const sub = new CompositeLayerMoveAnim(
            layer.animSourceMoveId as MoveId,
            this.move,
            layer,
            i > 0,
            this.user ?? undefined,
            this.target ?? undefined,
            this.playRegardlessOfIssues,
          );
          sub.play(onSubstitute, onLayerDone);
        } catch {
          onLayerDone();
        }
      };
      if (delay > 0 && globalScene?.time?.delayedCall) {
        globalScene.time.delayedCall(delay, startLayer);
      } else {
        startLayer();
      }
    }
  }

  protected isHideTarget(): boolean {
    return allMoves[this.move].hasFlag(MoveFlags.HIDE_TARGET);
  }
}

export class MoveChargeAnim extends MoveAnim {
  private chargeAnim: ChargeAnim;

  constructor(chargeAnim: ChargeAnim, move: MoveId, user: Pokemon) {
    super(move, user, 0);

    this.chargeAnim = chargeAnim;
  }

  isOppAnim(): boolean {
    return !this.user?.isPlayer() && Array.isArray(chargeAnims.get(this.chargeAnim));
  }

  getAnim(): AnimConfig {
    return chargeAnims.get(this.chargeAnim) instanceof AnimConfig
      ? (chargeAnims.get(this.chargeAnim) as AnimConfig)
      : (chargeAnims.get(this.chargeAnim)?.[this.user?.isPlayer() ? 0 : 1] as AnimConfig);
  }

  override getAnimRecolor(): MoveAnimRecolorSpec | undefined {
    return getCustomMoveChargeAnimRecolor(this.move) ?? getCustomMoveAnimRecolor(this.move);
  }

  protected override getAnimLayers(): MoveAnimLayerSpec[] | undefined {
    return getCustomMoveChargeAnimLayers(this.move);
  }
}

export class EncounterBattleAnim extends BattleAnim {
  public encounterAnim: EncounterAnim;
  public oppAnim: boolean;

  constructor(encounterAnim: EncounterAnim, user: Pokemon, target?: Pokemon, oppAnim?: boolean) {
    super(user, target ?? user, true);

    this.encounterAnim = encounterAnim;
    this.oppAnim = oppAnim ?? false;
  }

  getAnim(): AnimConfig | null {
    return encounterAnims.get(this.encounterAnim) ?? null;
  }

  isOppAnim(): boolean {
    return this.oppAnim;
  }
}
