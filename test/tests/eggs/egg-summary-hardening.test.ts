/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { BattleScene } from "#app/battle-scene";
import { globalScene, initGlobalScene } from "#app/global-scene";
import { SpritePipeline } from "#app/pipelines/sprite";
import { EggHatchData } from "#data/egg-hatch-data";
import {
  coopAllowAccountWrite,
  coopGateAccountWrite,
  isCoopAccountWriteAllowed,
} from "#data/elite-redux/coop/coop-account-gate";
import { ER_BLACK_SHINY_TINT } from "#data/elite-redux/er-black-shinies";
import { ER_SHINY_LAB_DEFAULT_PARAMS, encodeErShinyLabPreset } from "#data/elite-redux/er-shiny-lab-effects";
import { collectLiveDisplayTextureKeys, ErPokemonTextureLru } from "#data/elite-redux/er-sprite-lru";
import { Gender } from "#data/gender";
import { MoveId } from "#enums/move-id";
import { Nature } from "#enums/nature";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import {
  applyErShinyLabSpriteFxTexture,
  type ErShinyLabSpriteFxLook,
  ErShinyLabSpriteFxOverlay,
} from "#sprites/er-shiny-lab-sprite-fx";
import { PokemonHatchInfoContainer } from "#ui/pokemon-hatch-info-container";
import { PokemonInfoContainer } from "#ui/pokemon-info-container";
import Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("EggSummary, VRAM LRU, SpritePipeline, and co-op gate hardening", () => {
  const originalGlobalScene = globalScene;

  afterEach(() => {
    initGlobalScene(originalGlobalScene);
    vi.restoreAllMocks();
  });

  it("collectLiveDisplayTextureKeys protects active animation textures alongside current texture", () => {
    const lru = new ErPokemonTextureLru(2);
    for (const key of ["pkmn__a", "pkmn__b", "pkmn__c", "pkmn__d", "pkmn__e"]) {
      lru.touch(key);
    }

    const displayTree = [
      {
        list: [
          {
            texture: { key: "pkmn__d" },
            anims: {
              currentAnim: { key: "pkmn__a" },
              currentFrame: {
                textureKey: "pkmn__b",
                frame: { texture: { key: "pkmn__c" } },
              },
            },
          },
        ],
      },
    ];

    const protectedKeys = new Set<string>();
    collectLiveDisplayTextureKeys(displayTree, lru, protectedKeys);
    expect([...protectedKeys].sort()).toEqual(["pkmn__a", "pkmn__b", "pkmn__c", "pkmn__d"]);

    const evicted = lru.collectEvictions(protectedKeys, 2);
    expect(evicted).toEqual(["pkmn__e"]);
  });

  it("BattleScene.evictUnusedPokemonTextures protects inflight/queued loads and honors touchPokemonTextureLru", () => {
    const lru = new ErPokemonTextureLru(2);
    for (const key of ["pkmn__1", "pkmn__2", "pkmn__3", "pkmn__4", "pkmn__5"]) {
      lru.touch(key);
    }

    const removedTextures: string[] = [];
    const removedAnims: string[] = [];
    const existingTextures = new Set(["pkmn__1", "pkmn__2", "pkmn__3", "pkmn__4", "pkmn__5"]);

    const fakeScene = Object.assign(Object.create(BattleScene.prototype), {
      erPokemonTextureLru: lru,
      erAtlasRetrying: new Set<string>(),
      erAtlasPathByKey: new Map<string, string>(),
      erAtlasUrlsByKey: new Map<string, { png: string; json: string }>(),
      erAtlasRetried: new Set<string>(),
      load: {
        list: { entries: [{ key: "pkmn__2" }] },
        inflight: { entries: [{ key: "pkmn__3" }] },
        queue: { entries: [{ key: "pkmn__4" }] },
      },
      children: { list: [] },
      getPlayerParty: () => [],
      getEnemyParty: () => [],
      textures: {
        exists: (k: string) => existingTextures.has(k),
        get: () => ({ customData: undefined }),
        remove: (k: string) => {
          removedTextures.push(k);
          existingTextures.delete(k);
        },
      },
      anims: {
        exists: () => true,
        remove: (k: string) => removedAnims.push(k),
      },
    });

    // Touch pkmn__1 so pkmn__5 becomes the oldest unprotected entry when cap=4 (3 protected + 1 kept).
    BattleScene.prototype.touchPokemonTextureLru.call(fakeScene as unknown as BattleScene, "pkmn__1");
    const count = BattleScene.prototype.evictUnusedPokemonTextures.call(fakeScene as unknown as BattleScene, 4);

    expect(count).toBe(1);
    expect(removedTextures).toEqual(["pkmn__5"]);
    expect(removedAnims).toContain("pkmn__5");
    expect(lru.has("pkmn__1")).toBe(true);
    expect(lru.has("pkmn__2")).toBe(true);
    expect(lru.has("pkmn__3")).toBe(true);
    expect(lru.has("pkmn__4")).toBe(true);
  });

  it("keeps the plain sprite a benched Pokemon's Shiny Lab palette is drawn from", () => {
    const lru = new ErPokemonTextureLru(2);
    const textures = new Set(["pkmn__1", "pkmn__shiny__1", "pkmn__9"]);
    for (const key of textures) {
      lru.touch(key);
    }
    const mon = {
      species: { speciesId: 1 },
      shiny: true,
      formIndex: 0,
      customPokemonData: {
        erShinyLab: encodeErShinyLabPreset({
          loadout: { palette: "duoneon", surface: null, around: null },
          params: { ...ER_SHINY_LAB_DEFAULT_PARAMS },
        }),
      },
      getBattleSpriteKey: () => "pkmn__shiny__1",
      getGender: () => 0,
      getSpeciesForm: () => ({ getSpriteId: () => "1", getSpriteAtlasPath: () => "1" }),
    };
    const scene = Object.assign(Object.create(BattleScene.prototype), {
      erPokemonTextureLru: lru,
      erAtlasRetrying: new Set(),
      erAtlasPathByKey: new Map(),
      erAtlasUrlsByKey: new Map(),
      erAtlasRetried: new Set(),
      getPlayerParty: () => [mon],
      getEnemyParty: () => [],
      textures: {
        exists: (k: string) => textures.has(k),
        get: () => ({ customData: undefined }),
        remove: (k: string) => textures.delete(k),
      },
      anims: { exists: () => false },
    }) as BattleScene;
    scene.evictUnusedPokemonTextures(0);
    expect([...textures]).toEqual(["pkmn__1", "pkmn__shiny__1"]);
  });

  it("SpritePipeline.batchSprite and onBind skip sprites with destroyed frames or evicted textures", () => {
    const superBatchSpy = vi
      .spyOn(Phaser.Renderer.WebGL.Pipelines.MultiPipeline.prototype, "batchSprite")
      .mockImplementation(() => {});
    const superBindSpy = vi
      .spyOn(Phaser.Renderer.WebGL.Pipelines.MultiPipeline.prototype, "onBind")
      .mockImplementation(() => {});

    const fakePipeline = Object.create(SpritePipeline.prototype) as SpritePipeline & {
      setBoolean: ReturnType<typeof vi.fn>;
      set1f: ReturnType<typeof vi.fn>;
      set2f: ReturnType<typeof vi.fn>;
    };
    fakePipeline.setBoolean = vi.fn().mockReturnValue(fakePipeline);
    fakePipeline.set1f = vi.fn().mockReturnValue(fakePipeline);
    fakePipeline.set2f = vi.fn().mockReturnValue(fakePipeline);
    const camera = {} as Phaser.Cameras.Scene2D.Camera;

    const destroyedFrameSprite = {
      frame: { source: null },
      texture: { source: [{ width: 64, height: 64 }] },
      pipelineData: {},
    } as unknown as Phaser.GameObjects.Sprite;

    const evictedTextureSprite = {
      frame: { source: { glTexture: {} } },
      texture: { source: [] },
      pipelineData: {},
    } as unknown as Phaser.GameObjects.Sprite;

    expect(() => fakePipeline.batchSprite(destroyedFrameSprite, camera)).not.toThrow();
    expect(() => fakePipeline.batchSprite(evictedTextureSprite, camera)).not.toThrow();
    expect(superBatchSpy).not.toHaveBeenCalled();

    expect(() => fakePipeline.onBind(evictedTextureSprite)).not.toThrow();
    expect(() =>
      fakePipeline.onBind({ frame: null, texture: null, pipelineData: {} } as unknown as Phaser.GameObjects.Sprite),
    ).not.toThrow();
    expect(superBindSpy).toHaveBeenCalledTimes(2);
    expect(fakePipeline.set2f).not.toHaveBeenCalled();
  });

  it("EggHatchData.setDex uses getStarterDataEntry and updatePokemon resolves even if persistence rejects", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const starterEntry = {
      moveset: null,
      eggMoves: 3,
      candyCount: 9,
      friendship: 10,
      abilityAttr: 1,
      passiveAttr: 0,
      valueReduction: 0,
      classicWinCount: 0,
    };

    initGlobalScene({
      gameData: {
        dexData: {},
        starterData: {},
        getStarterDataEntry: vi.fn(() => starterEntry),
        setPokemonCaught: vi.fn(() => Promise.reject(new Error("simulated save failure"))),
        updateSpeciesDexIvs: vi.fn(),
        setEggMoveUnlocked: vi.fn(() => Promise.resolve(false)),
      },
    } as unknown as BattleScene);

    const mockPokemon = {
      species: { speciesId: 70047, getRootSpeciesId: () => 70047 },
      ivs: [31, 31, 31, 31, 31, 31],
    } as never;

    const hatchData = new EggHatchData(mockPokemon, 0);
    expect(() => hatchData.setDex()).not.toThrow();
    expect(hatchData.starterDataEntryBeforeUpdate.candyCount).toBe(9);
    expect(hatchData.dexEntryBeforeUpdate.caughtAttr).toBe(0n);

    await expect(hatchData.updatePokemon(false)).resolves.toBeUndefined();
    expect(errSpy).toHaveBeenCalled();
  });

  it("coopAllowAccountWrite stays silent in solo mode while preserving co-op default-deny and logging", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    for (let i = 0; i < 200; i++) {
      const allowed = coopAllowAccountWrite("egg-hatch", () =>
        coopGateAccountWrite(false, "setPokemonCaught sp=70047"),
      );
      expect(allowed).toBe(true);
    }
    expect(logSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    expect(isCoopAccountWriteAllowed()).toBe(false);

    // Co-op outside scope: blocked + warned.
    expect(coopGateAccountWrite(true, "unscoped-write")).toBe(false);
    expect(warnSpy).toHaveBeenCalledTimes(1);

    // Co-op inside scope: allowed + logged with scope label.
    const coopAllowed = coopAllowAccountWrite("own-catch", () =>
      coopGateAccountWrite(true, "setPokemonCaught sp=70047"),
    );
    expect(coopAllowed).toBe(true);
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(String(logSpy.mock.calls[0]?.[0])).toContain("own-catch");
  });

  it("Shiny Lab FX overlay and direct sprite FX degrade safely if renderErShinyLabLook throws", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const fakeImage = { width: 4, height: 4 };
    const fakeFrame = {
      name: "0001.png",
      cutX: 0,
      cutY: 0,
      cutWidth: 4,
      cutHeight: 4,
      width: 4,
      height: 4,
      realWidth: 4,
      realHeight: 4,
      x: 0,
      y: 0,
    };
    const fakeCtx = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(4 * 4 * 4).fill(255) })),
    };
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => fakeCtx),
    };
    const createElementSpy = vi.spyOn(document, "createElement").mockReturnValue(fakeCanvas as unknown as HTMLElement);

    const overlaySprite = {
      x: 0,
      y: 0,
      originX: 0.5,
      originY: 0.5,
      visible: false,
      setVisible(v: boolean) {
        this.visible = v;
        return this;
      },
      setTexture: vi.fn().mockReturnThis(),
      setOrigin: vi.fn().mockReturnThis(),
      destroy: vi.fn(),
    };
    const baseSprite = {
      x: 10,
      y: 20,
      scaleX: 1,
      scaleY: 1,
      alpha: 1,
      flipX: false,
      flipY: false,
      originX: 0.5,
      originY: 0.5,
      visible: false,
      pipelineData: {},
      setVisible(v: boolean) {
        this.visible = v;
        return this;
      },
      setTexture: vi.fn().mockReturnThis(),
      setOrigin: vi.fn().mockReturnThis(),
    };

    initGlobalScene({
      add: { sprite: vi.fn(() => overlaySprite) },
      textures: {
        exists: (k: string) => k === "pkmn__er__ponyta_redux_shiny",
        get: () => ({
          firstFrame: "0001.png",
          frames: { "0001.png": fakeFrame },
          getSourceImage: () => fakeImage,
        }),
      },
    } as unknown as BattleScene);

    // Throw on the palAmt read inside renderErShinyLabLook() -> amountsFromParams(). The keys built before it
    // read palAmt too: once in the overlay, twice (state key and cache key) for a direct sprite.
    const makeThrowingLook = (keyReads: number): ErShinyLabSpriteFxLook => {
      let palReads = 0;
      const params = { ...ER_SHINY_LAB_DEFAULT_PARAMS };
      Object.defineProperty(params, "palAmt", {
        enumerable: true,
        get() {
          palReads++;
          if (palReads > keyReads) {
            throw new Error("synthetic Shiny Lab renderer failure");
          }
          return 1;
        },
      });
      return {
        loadout: { palette: "duoneon", surface: "holofoil", around: null },
        params,
      };
    };

    try {
      const overlay = new ErShinyLabSpriteFxOverlay(baseSprite as unknown as Phaser.GameObjects.Sprite, "test-fx");
      expect(
        overlay.refresh(makeThrowingLook(1), { key: "pkmn__er__ponyta_redux_shiny", frame: "0001.png" }, 0.1),
      ).toBe(false);
      expect(overlaySprite.visible).toBe(false);
      expect(baseSprite.visible).toBe(true);

      const applied = applyErShinyLabSpriteFxTexture(
        baseSprite as unknown as Phaser.GameObjects.Sprite,
        makeThrowingLook(2),
        {
          source: { key: "pkmn__er__ponyta_redux_shiny", frame: "0001.png" },
          keyPrefix: "test-direct",
          time: 0.1,
        },
      );
      expect(applied).toBe(false);
      expect(warnSpy).toHaveBeenCalledTimes(2);
    } finally {
      createElementSpy.mockRestore();
    }
  });

  it("PokemonHatchInfoContainer.showHatchInfo reads via getStarterDataEntry and displayPokemon loads Black Shiny art", async () => {
    const playMock = vi.fn();
    const setTextureMock = vi.fn();
    const setTintMock = vi.fn();
    const clearTintMock = vi.fn();
    const stopAnimMock = vi.fn();
    const pipelineData: Record<string, unknown> = {};

    const loadedTextures = new Set<string>(["pkmn__er__ponyta_redux-erblack"]);
    const loadPokemonAtlasMock = vi.fn();
    const touchLruMock = vi.fn();

    initGlobalScene({
      textures: {
        exists: (k: string) => loadedTextures.has(k),
        get: () => ({
          getFrameNames: () => ["0001.png"],
          customData: undefined,
        }),
      },
      anims: {
        exists: () => true,
        get: () => ({ frames: [{}], frameRate: 10 }),
        create: vi.fn(),
        remove: vi.fn(),
      },
      load: {
        on: vi.fn(),
        off: vi.fn(),
        isLoading: () => false,
        start: vi.fn(),
      },
      time: { delayedCall: vi.fn(() => ({ remove: vi.fn() })) },
      loadPokemonAtlas: loadPokemonAtlasMock,
      touchPokemonTextureLru: touchLruMock,
      gameData: {
        // Deliberately leave raw starterData[speciesId] undefined to prove showHatchInfo uses getStarterDataEntry().
        starterData: {},
        getStarterDataEntry: vi.fn(() => ({
          moveset: null,
          eggMoves: 0b0001,
          candyCount: 12,
          friendship: 0,
          abilityAttr: 1,
          passiveAttr: 0,
          valueReduction: 0,
          classicWinCount: 0,
        })),
      },
    } as unknown as BattleScene);

    const makeLabel = () => {
      let text = "";
      return {
        get text() {
          return text;
        },
        setText: vi.fn((t: string) => {
          text = t;
          return;
        }),
        setColor: vi.fn().mockReturnThis(),
        setShadowColor: vi.fn().mockReturnThis(),
        setVisible: vi.fn().mockReturnThis(),
        clearTint: vi.fn().mockReturnThis(),
        setTint: vi.fn().mockReturnThis(),
        setStroke: vi.fn().mockReturnThis(),
        setStyle: vi.fn().mockReturnThis(),
      };
    };

    const candyText = makeLabel();
    const nameText = makeLabel();
    const numText = makeLabel();
    const eggMoveBgs = Array.from({ length: 4 }, () => ({ setFrame: vi.fn() }));
    const eggMoveLabels = Array.from({ length: 4 }, () => makeLabel());

    const container = Object.create(PokemonHatchInfoContainer.prototype) as Record<string, any>;
    container.displayToken = 0;
    container.currentPokemon = null;
    container.shinyLabFxOverlay = { hide: vi.fn() };
    container.shinyLabFxTimer = { remove: vi.fn() };
    container.currentPokemonSprite = {
      texture: { key: "pkmn__sub", has: () => true },
      anims: { stop: stopAnimMock },
      setVisible: vi.fn().mockReturnThis(),
      setTexture: setTextureMock.mockReturnThis(),
      setFrame: vi.fn().mockReturnThis(),
      play: playMock.mockReturnThis(),
      setTint: setTintMock.mockReturnThis(),
      clearTint: clearTintMock.mockReturnThis(),
      setPipelineData: vi.fn((k: string, v: unknown) => {
        pipelineData[k] = v;
      }),
    };
    container.pokemonEggMovesContainer = { setVisible: vi.fn() };
    container.pokemonCandyIcon = { setTint: vi.fn(), setVisible: vi.fn() };
    container.pokemonCandyOverlayIcon = { setTint: vi.fn(), setVisible: vi.fn() };
    container.pokemonCandyCountText = candyText;
    container.pokemonNumberText = numText;
    container.pokemonNameText = nameText;
    container.pokemonEggMoveBgs = eggMoveBgs;
    container.pokemonEggMoveLabels = eggMoveLabels;
    container.pokemonHatchedIcon = { setFrame: vi.fn() };
    container.refreshShinyLabFx = vi.fn();

    const superShowSpy = vi.spyOn(PokemonInfoContainer.prototype, "show").mockImplementation(() => Promise.resolve());

    const species = {
      speciesId: 70047,
      name: "Ponyta Redux",
      getRootSpeciesId: () => 70047,
      getSpriteKey: (_f: boolean, _fi: number, shiny: boolean, variant: number) =>
        shiny ? `pkmn__er__ponyta_redux_shiny${variant ? variant + 1 : ""}` : "pkmn__er__ponyta_redux",
      getSpriteAtlasPath: (_f: boolean, _fi: number, shiny: boolean) =>
        shiny ? "elite-redux/ponyta_redux/shiny-3" : "elite-redux/ponyta_redux/front",
      loadAssets: vi.fn(() => Promise.resolve()),
    };
    const pokemon = {
      species,
      gender: Gender.MALE,
      formIndex: 0,
      shiny: true,
      variant: 2,
      customPokemonData: { erBlackShiny: true },
    };
    const hatchInfo = {
      pokemon,
      starterDataEntryBeforeUpdate: { eggMoves: 0 },
      getDex: () => ({ caughtAttr: 0n, natureAttr: 0, ivs: [0, 0, 0, 0, 0, 0] }),
      getStarterEntry: () => ({ abilityAttr: 0, eggMoves: 0 }),
    };

    expect(() => (container as unknown as PokemonHatchInfoContainer).showHatchInfo(hatchInfo as never)).not.toThrow();
    expect(superShowSpy).toHaveBeenCalledTimes(1);
    expect(candyText.text).toBe("×12");
    expect(nameText.text).toBe("Ponyta Redux");

    await Promise.resolve();
    await Promise.resolve();

    expect(touchLruMock).toHaveBeenCalledWith("pkmn__er__ponyta_redux-erblack");
    expect(playMock).toHaveBeenCalledWith("pkmn__er__ponyta_redux-erblack");
    expect(pipelineData["spriteKey"]).toBe("pkmn__er__ponyta_redux-erblack");
    expect(pipelineData["shiny"]).toBe(false);
    expect(setTintMock).not.toHaveBeenCalled();

    // If a Black Shiny has no authored black atlas, fall back to normal shiny atlas + interim obsidian tint.
    const noBlackSpecies = {
      ...species,
      speciesId: 999999,
      getSpriteAtlasPath: () => "elite-redux/no_such_black_mon/front",
      getSpriteKey: () => "pkmn__er__no_such_black_mon_shiny3",
      loadAssets: vi.fn(() => Promise.resolve()),
    };
    (container as unknown as PokemonHatchInfoContainer).displayPokemon({
      ...pokemon,
      species: noBlackSpecies,
    } as never);
    await Promise.resolve();
    await Promise.resolve();
    expect(setTintMock).toHaveBeenCalledWith(ER_BLACK_SHINY_TINT);

    // hideDisplayPokemon stops animation and clears tint cleanly.
    (container as unknown as PokemonHatchInfoContainer).hideDisplayPokemon();
    expect(stopAnimMock).toHaveBeenCalledTimes(1);
    expect(clearTintMock).toHaveBeenCalled();
  });

  it("PokemonInfoContainer.show clears prior pointer listeners on shiny icon and form text", () => {
    const shinyOff = vi.fn().mockReturnThis();
    const shinyOn = vi.fn().mockReturnThis();
    const formOff = vi.fn().mockReturnThis();
    const formOn = vi.fn().mockReturnThis();

    initGlobalScene({
      hideEnemyModifierBar: vi.fn(),
      tweens: { add: vi.fn() },
      gameData: {
        dexData: { [SpeciesId.PONYTA]: { caughtAttr: 0n, natureAttr: 0, ivs: [0, 0, 0, 0, 0, 0] } },
        starterData: { [SpeciesId.PONYTA]: { abilityAttr: 0 } },
      },
    } as unknown as BattleScene);

    const makeText = (overrides: Record<string, unknown> = {}) => ({
      width: 40,
      height: 10,
      setText: vi.fn().mockReturnThis(),
      setColor: vi.fn().mockReturnThis(),
      setShadowColor: vi.fn().mockReturnThis(),
      setVisible: vi.fn().mockReturnThis(),
      setInteractive: vi.fn().mockReturnThis(),
      disableInteractive: vi.fn().mockReturnThis(),
      on: vi.fn().mockReturnThis(),
      off: vi.fn().mockReturnThis(),
      ...overrides,
    });

    const container = Object.create(PokemonInfoContainer.prototype) as Record<string, any>;
    container.numCharsBeforeCutoff = 5;
    container.pokemonGenderText = makeText();
    container.pokemonGenderNewText = makeText();
    container.pokemonFormLabelText = makeText();
    container.pokemonFormText = makeText({ on: formOn, off: formOff });
    container.pokemonAbilityLabelText = makeText();
    container.pokemonAbilityText = makeText();
    container.pokemonNatureLabelText = makeText();
    container.pokemonNatureText = makeText();
    container.pokemonShinyIcon = {
      x: 0,
      y: 0,
      visible: true,
      setTexture: vi.fn().mockReturnThis(),
      setVisible(v: boolean) {
        this.visible = v;
        return this;
      },
      setTint: vi.fn().mockReturnThis(),
      on: shinyOn,
      off: shinyOff,
    };
    container.pokemonShinyNewIcon = makeText();
    container.pokemonFusionShinyIcon = {
      setPosition: vi.fn().mockReturnThis(),
      setVisible: vi.fn().mockReturnThis(),
      setTint: vi.fn().mockReturnThis(),
    };
    container.statsContainer = { updateIvs: vi.fn() };
    container.pokemonMoveBgs = Array.from({ length: 4 }, () => ({ setFrame: vi.fn() }));
    container.pokemonMoveLabels = Array.from({ length: 4 }, () => makeText());
    container.pokemonMovesContainers = Array.from({ length: 4 }, () => ({ setVisible: vi.fn() }));
    container.setVisible = vi.fn();

    const pokemon = {
      species: {
        speciesId: SpeciesId.PONYTA,
        getRootSpeciesId: () => SpeciesId.PONYTA,
        getFormNameToDisplay: () => "VeryLongFormName",
      },
      gender: Gender.MALE,
      formIndex: 0,
      abilityIndex: 0,
      nature: Nature.ADAMANT,
      shiny: true,
      variant: 1,
      ivs: [10, 10, 10, 10, 10, 10],
      moveset: [{ getMove: () => ({ name: "Tackle", type: PokemonType.NORMAL, id: MoveId.TACKLE }) }],
      isFusion: () => false,
      isShiny: () => true,
      getVariant: () => 1,
      getAbility: () => ({ name: "Flash Fire" }),
      checkIfPlayerHasAbilityOfStarter: () => false,
      getNature: () => Nature.ADAMANT,
    };
    const dexEntry = { caughtAttr: 0n, natureAttr: 0, ivs: [0, 0, 0, 0, 0, 0] };
    const starterEntry = { abilityAttr: 0 };

    void (container as unknown as PokemonInfoContainer).show(
      pokemon as never,
      false,
      1,
      dexEntry as never,
      starterEntry as never,
      true,
    );
    void (container as unknown as PokemonInfoContainer).show(
      pokemon as never,
      false,
      1,
      dexEntry as never,
      starterEntry as never,
      true,
    );

    expect(shinyOff).toHaveBeenCalledWith("pointerover");
    expect(shinyOff).toHaveBeenCalledWith("pointerout");
    expect(shinyOff).toHaveBeenCalledTimes(4);
    expect(formOff).toHaveBeenCalledWith("pointerover");
    expect(formOff).toHaveBeenCalledWith("pointerout");
    expect(formOff).toHaveBeenCalledTimes(4);
  });
});
