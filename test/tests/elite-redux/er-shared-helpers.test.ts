import type { BattleScene } from "#app/battle-scene";
import { globalScene, initGlobalScene } from "#app/global-scene";
import { loadErAtlasOnce } from "#data/elite-redux/er-form-sprite-redirect";
import { mapErType } from "#data/elite-redux/er-type-map";
import { PokemonType } from "#enums/pokemon-type";
import type { ErShinyLabSpriteSourceRef } from "#sprites/er-shiny-lab-sprite-fx";
import { PokemonHatchInfoContainer } from "#ui/pokemon-hatch-info-container";
import { SummaryUiHandler } from "#ui/summary-ui-handler";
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
      vi.advanceTimersByTime(10_000);
    }
    await first;
    expect(listeners.size).toBe(0);
  });

  it("refreshes a hatch card whose atlas lands after the load gave up", async () => {
    vi.useFakeTimers();
    let landed = false;
    const late = new Map<string, () => void>();
    initGlobalScene({
      textures: { exists: () => landed, get: () => ({ getFrameNames: () => [] }) },
      anims: { exists: () => false, generateFrameNames: () => [] },
      loadPokemonAtlas: vi.fn(),
      load: { on: vi.fn(), off: vi.fn(), once: (e: string, fn: () => void) => late.set(e, fn), isLoading: () => true },
    } as unknown as BattleScene);
    const card = { currentPokemon: {}, shinyLabSpriteLoadKey: null, refreshShinyLabFx: vi.fn() };
    const proto = PokemonHatchInfoContainer.prototype as unknown as {
      ensureShinyLabHatchSpriteLoaded(source: ErShinyLabSpriteSourceRef): void;
    };

    proto.ensureShinyLabHatchSpriteLoaded.call(card, { key: "late", atlasPath: "path" } as ErShinyLabSpriteSourceRef);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(card.refreshShinyLabFx).not.toHaveBeenCalled();

    landed = true;
    late.get("filecomplete-atlasjson-late")?.();
    expect(card.refreshShinyLabFx).toHaveBeenCalledTimes(1);
  });

  it.each([
    { moved: false, plays: 1 },
    { moved: true, plays: 0 },
  ])("a late summary atlas only draws on the Pokémon it was asked for (moved on: $moved)", async ({ moved, plays }) => {
    vi.useFakeTimers();
    let landed = false;
    const late = new Map<string, () => void>();
    initGlobalScene({
      textures: { exists: () => landed, get: () => ({ getFrameNames: () => [] }) },
      anims: { exists: () => landed, generateFrameNames: () => [] },
      loadPokemonAtlas: vi.fn(),
      load: { on: vi.fn(), off: vi.fn(), once: (e: string, fn: () => void) => late.set(e, fn), isLoading: () => true },
    } as unknown as BattleScene);
    const summary = {
      pokemon: {},
      shinyLabSummarySpriteLoadKey: null,
      summaryContainer: { visible: true },
      pokemonSprite: { play: vi.fn(), setTexture: vi.fn() },
      startLivingSummaryIdle: vi.fn(),
      refreshShinyLabSummaryFx: vi.fn(),
    };
    const proto = SummaryUiHandler.prototype as unknown as {
      ensureShinyLabSummarySpriteLoaded(source: ErShinyLabSpriteSourceRef): void;
    };
    const key = `summary-${moved}`;

    proto.ensureShinyLabSummarySpriteLoaded.call(summary, { key, atlasPath: "path" } as ErShinyLabSpriteSourceRef);
    await vi.advanceTimersByTimeAsync(10_000);
    if (moved) {
      summary.pokemon = {};
    }
    landed = true;
    late.get(`filecomplete-atlasjson-${key}`)?.();
    expect(summary.pokemonSprite.play).toHaveBeenCalledTimes(plays);
  });
});
