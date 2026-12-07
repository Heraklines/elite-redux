import { generateMoveset } from "#app/ai/ai-moveset-gen";
import { getGameMode } from "#app/game-mode";
import { globalScene } from "#app/global-scene";
import { loadMoveAnimAssets } from "#data/battle-anims";
import { allSpecies } from "#data/data-lists";
import { getFunModeConfig, setFunModeConfig } from "#data/elite-redux/er-fun-mode";
import { getErEffectiveLineTierLabel } from "#data/elite-redux/er-usage-tiers";
import { MOODY_BOONS, MOODY_CURSES } from "#data/elite-redux/moody/moody-catalog.generated";
import { FortuneTellerEncounter } from "#data/mystery-encounters/encounters/fortune-teller-encounter";
import { Status } from "#data/status-effect";
import { trainerConfigs } from "#data/trainers/trainer-config";
import { Button } from "#enums/buttons";
import { FormChangeItem } from "#enums/form-change-item";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { PokeballType } from "#enums/pokeball";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { TrainerSlot } from "#enums/trainer-slot";
import { TrainerType } from "#enums/trainer-type";
import { TrainerVariant } from "#enums/trainer-variant";
import { UiMode } from "#enums/ui-mode";
import { EnemyPokemon } from "#field/pokemon";
import { FormChangeItemModifierType } from "#modifiers/modifier-type";
import { TrainerSwapPhase } from "#phases/trainer-swap-phase";
import { variantColorCache, variantData } from "#sprites/variant";
import { Setting, SettingKeys, setSetting } from "#system/settings/settings";
import { GameManager } from "#test/framework/game-manager";
import type { BattleMessageUiHandler } from "#ui/battle-message-ui-handler";
import type { GameChallengesUiHandler } from "#ui/challenges-select-ui-handler";
import { FUN_MODE_OPTION_COUNT, type FunModeSelectUiHandler } from "#ui/fun-mode-select-ui-handler";
import { MOODY_DRAFT_TITLE, type MoodyBoonSelectUiHandler } from "#ui/moody-boon-select-ui-handler";
import { PartyOption, type PartyUiHandler } from "#ui/party-ui-handler";
import type { StarterSelectUiHandler } from "#ui/starter-select-ui-handler";
import * as fetchUtils from "#utils/fetch-utils";
import {
  formatPerfDiagnosticsReport,
  getAssetDiagSnapshot,
  getHitchSnapshot,
  measureSyncSpan,
  recordAssetDiag,
  resetPerfDiagnosticsForTests,
  startAsyncSpan,
} from "#utils/perf-diagnostics";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { buildDiagnosticLogReport, saveLogReportToDisk } from "#utils/send-logs-button";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("ER playtest regressions (ss1-ss14)", () => {
  let game: GameManager;

  beforeAll(async () => {
    const phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
    game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.SNOM);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (globalThis as { __prrHitchThresholdMs?: number }).__prrHitchThresholdMs;
    setSetting(SettingKeys.Battle_Text_Box_Size, 0);
  });

  // ---------------------------------------------------------------------------
  // ss3 / ss4 / ss5: Empty moveset fixes
  // ---------------------------------------------------------------------------
  it("ss3/ss4/ss5: generateMoveset never leaves an empty moveset even on throw or useless-only level pool", () => {
    const pikachu = new EnemyPokemon(getPokemonSpecies(SpeciesId.PIKACHU), 18, TrainerSlot.NONE, false);

    // Case 1: getLevelMoves throws unexpectedly -> fallback must still populate real moves
    pikachu.moveset = [];
    vi.spyOn(pikachu, "getLevelMoves").mockImplementation(() => {
      throw new Error("simulated level-move lookup failure");
    });
    generateMoveset(pikachu);
    expect(pikachu.moveset.length).toBeGreaterThan(0);

    vi.restoreAllMocks();

    // Case 2: pool only contains low-utility moves that filterUselessMoves would strip
    pikachu.moveset = [];
    vi.spyOn(pikachu, "getLevelMoves").mockReturnValue([
      [1, MoveId.SPLASH],
      [1, MoveId.CELEBRATE],
      [1, MoveId.HOLD_HANDS],
    ]);
    generateMoveset(pikachu);
    expect(pikachu.moveset.length).toBeGreaterThan(0);
  });

  it("ss3/ss4/ss5: EnemyPokemon.addToParty repairs an empty moveset before joining the party", () => {
    const wildPikachu = new EnemyPokemon(getPokemonSpecies(SpeciesId.PIKACHU), 18, TrainerSlot.NONE, false);
    wildPikachu.moveset = [];
    wildPikachu.addToParty(PokeballType.POKEBALL);
    const joined = globalScene.getPlayerParty().find(p => p.species.speciesId === SpeciesId.PIKACHU);
    expect(joined).toBeDefined();
    expect(joined!.moveset.length).toBeGreaterThan(0);
    const idx = globalScene.getPlayerParty().indexOf(joined!);
    if (idx >= 0) {
      globalScene.getPlayerParty().splice(idx, 1);
    }
  });

  // ---------------------------------------------------------------------------
  // ss1: Battle Text Box Size setting (Normal / Compact)
  // ---------------------------------------------------------------------------
  it("ss1: Battle Text Box Size setting toggles battle box height live between 48px and 36px", () => {
    const setting = Setting.find(s => s.key === SettingKeys.Battle_Text_Box_Size);
    expect(setting).toBeDefined();
    expect(setting!.options.map(o => o.value)).toEqual(["Normal", "Compact"]);

    const msgHandler = globalScene.ui.getMessageHandler() as BattleMessageUiHandler;
    const scaleSpy = vi.spyOn(msgHandler.bg, "setScale");

    expect(setSetting(SettingKeys.Battle_Text_Box_Size, 0)).toBe(true);
    expect(globalScene.battleTextBoxSize).toBe(0);
    expect(msgHandler.getBattleBoxHeight()).toBe(48);
    expect(scaleSpy).toHaveBeenCalledWith(1, 1);

    scaleSpy.mockClear();
    expect(setSetting(SettingKeys.Battle_Text_Box_Size, 1)).toBe(true);
    expect(globalScene.battleTextBoxSize).toBe(1);
    expect(msgHandler.getBattleBoxHeight()).toBe(36);
    expect(scaleSpy).toHaveBeenCalledWith(1, 0.75);
  });

  // ---------------------------------------------------------------------------
  // Sprite caching, retries, Sheldon (ss2), Shiny Ho-Oh (ss11/13/14), Blipbug (ss14)
  // ---------------------------------------------------------------------------
  it("caching: real cachedFetch retries retryable HTTP statuses (503) and succeeds on retry", async () => {
    const actualFetchUtils = await vi.importActual<typeof import("#utils/fetch-utils")>("#utils/fetch-utils");
    let calls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      calls++;
      if (calls === 1) {
        return new Response("Service Unavailable", { status: 503 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const res = await actualFetchUtils.cachedFetch("https://example.test/sprite-retry-check.json");
    expect(calls).toBe(2);
    expect(res.ok).toBe(true);
  });

  it("caching: loadMoveAnimAssets skips re-loading already-cached move animations", async () => {
    const loadStartSpy = vi.spyOn(globalScene.load, "start");
    vi.spyOn(globalScene.textures, "exists").mockReturnValue(true);
    vi.spyOn(globalScene.cache.audio, "exists").mockReturnValue(true);
    vi.spyOn(globalScene.load, "isLoading").mockReturnValue(false);

    await loadMoveAnimAssets([MoveId.TACKLE], true);
    expect(loadStartSpy).not.toHaveBeenCalled();
  });

  it("ss2: TrainerConfig.loadAssets does not register a 0-frame animation when texture is missing", async () => {
    const cfg = trainerConfigs[TrainerType.SCHOOL_KID];
    expect(cfg).toBeDefined();
    const key = cfg.getKey();
    if (globalScene.anims.exists(key)) {
      globalScene.anims.remove(key);
    }
    const onceCallbacks: Array<() => void> = [];
    vi.spyOn(globalScene.textures, "exists").mockReturnValue(false);
    vi.spyOn(globalScene.load, "atlas").mockImplementation(() => globalScene.load);
    vi.spyOn(globalScene.load, "once").mockImplementation(((event: string, cb: () => void) => {
      if (event === Phaser.Loader.Events.COMPLETE) {
        onceCallbacks.push(cb);
      }
      return globalScene.load;
    }) as never);
    vi.spyOn(globalScene.load, "start").mockImplementation(() => {
      while (onceCallbacks.length > 0) {
        onceCallbacks.shift()!();
      }
      return globalScene.load;
    });

    await cfg.loadAssets(TrainerVariant.DEFAULT);
    // Must NOT poison the anim registry with a 0-frame animation!
    expect(globalScene.anims.exists(key)).toBe(false);
  });

  it("ss11/13/14: PokemonSpecies.loadVariantColors hits variantColorCache with pkmn__ prefix and normalizes all __ separators", async () => {
    const hoOh = getPokemonSpecies(SpeciesId.HO_OH);
    const cacheKey = `pkmn__back__${hoOh.getBaseSpriteKey(false, 0)}`;
    const prev = (variantColorCache as Record<string, unknown>)[cacheKey];
    (variantColorCache as Record<string, unknown>)[cacheKey] = { 1: { "000000": "111111" } };

    const cachedFetchSpy = vi.spyOn(fetchUtils, "cachedFetch");
    await hoOh.loadVariantColors(cacheKey, false, 1, true, 0);
    expect(cachedFetchSpy).not.toHaveBeenCalled();

    if (prev === undefined) {
      delete (variantColorCache as Record<string, unknown>)[cacheKey];
    } else {
      (variantColorCache as Record<string, unknown>)[cacheKey] = prev;
    }

    // Verify female back sprite path uses "/" for BOTH separators (back/female/25.json)
    const pikachu = getPokemonSpecies(SpeciesId.PIKACHU);
    const femaleBackKey = `pkmn__back__${pikachu.getBaseSpriteKey(true, 0)}`;
    const prevFemale = (variantColorCache as Record<string, unknown>)[femaleBackKey];
    delete (variantColorCache as Record<string, unknown>)[femaleBackKey];
    const prevBack = variantData.back;
    variantData.back = { ...(prevBack ?? {}), female: { ...(prevBack?.female ?? {}), 25: [0, 1, 1] } };

    let requestedUrl = "";
    cachedFetchSpy.mockImplementation(async (input: string) => {
      requestedUrl = String(input);
      return new Response(JSON.stringify({ "1": { "000000": "222222" } }), { status: 200 });
    });

    await pikachu.loadVariantColors(femaleBackKey, true, 1, true, 0);
    expect(requestedUrl).toContain("back/female/25.json");
    expect(requestedUrl).not.toContain("__");

    if (prevFemale === undefined) {
      delete (variantColorCache as Record<string, unknown>)[femaleBackKey];
    } else {
      (variantColorCache as Record<string, unknown>)[femaleBackKey] = prevFemale;
    }
    variantData.back = prevBack;
  });

  // ---------------------------------------------------------------------------
  // ss12: Frametime / hitch logging + universal Send Logs with directory picker
  // ---------------------------------------------------------------------------
  it("ss12: perf-diagnostics logs hitches & asset events and Send Logs writes via showSaveFilePicker", async () => {
    resetPerfDiagnosticsForTests();
    let fakeNow = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => fakeNow);

    measureSyncSpan(
      "test-save-encrypt",
      () => {
        fakeNow += 175;
        return 42;
      },
      "unit-test",
    );

    const endSpan = startAsyncSpan("test-sprite-load", "pkmn__824");
    endSpan("loaded");
    recordAssetDiag("retry", "pkmn__824", "HTTP 503 retry #1");

    expect(getHitchSnapshot().some(h => h.label === "test-save-encrypt" && h.kind === "sync-span")).toBe(true);
    expect(getAssetDiagSnapshot().some(a => a.key === "pkmn__824" && a.kind === "retry")).toBe(true);

    const perfReport = formatPerfDiagnosticsReport();
    expect(perfReport).toContain("FRAMETIME & ASSET DIAGNOSTICS");
    expect(perfReport).toContain("test-save-encrypt");
    expect(perfReport).toContain("pkmn__824");

    const fullReport = buildDiagnosticLogReport("playtest hitch note");
    expect(fullReport).toContain("playtest hitch note");
    expect(fullReport).toContain("FRAMETIME & ASSET DIAGNOSTICS");

    let written = "";
    let closed = false;
    const prevPicker = (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    (window as { showSaveFilePicker?: unknown }).showSaveFilePicker = vi.fn(async () => ({
      createWritable: async () => ({
        write: async (data: string) => {
          written = data;
        },
        close: async () => {
          closed = true;
        },
      }),
    }));

    const outcome = await saveLogReportToDisk(fullReport, "prr-test.txt");
    expect(outcome).toBe("picked");
    expect(written).toBe(fullReport);
    expect(closed).toBe(true);

    if (prevPicker === undefined) {
      delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    } else {
      (window as { showSaveFilePicker?: unknown }).showSaveFilePicker = prevPicker;
    }
  });

  // ---------------------------------------------------------------------------
  // ss6 & Right->Start in Fun Mode / Challenge Select
  // ---------------------------------------------------------------------------
  it("ss6 & navigation: Colorful Mons text omits Primal Regigigas and Right jumps straight to Start", () => {
    const prevCfg = { ...getFunModeConfig() };
    const prevIsFun = globalScene.gameMode.isFun;
    setFunModeConfig({ ...prevCfg, colorfulMons: true });
    Object.defineProperty(globalScene.gameMode, "isFun", { value: true, configurable: true });
    try {
      const flamePlate = new FormChangeItemModifierType(FormChangeItem.FLAME_PLATE);
      const desc = flamePlate.getDescription();
      expect(desc).toContain("Adds Fire typing");
      expect(desc).not.toContain("Primal Regigigas");
    } finally {
      setFunModeConfig(prevCfg);
      Object.defineProperty(globalScene.gameMode, "isFun", { value: prevIsFun, configurable: true });
    }

    const funHandler = globalScene.ui.handlers[UiMode.FUN_MODE_SELECT] as FunModeSelectUiHandler;
    funHandler.show([() => {}]);
    const descTextObj = (funHandler as unknown as { descriptionText: Phaser.GameObjects.Text }).descriptionText;
    const setDescSpy = vi.spyOn(descTextObj, "setText");
    funHandler.setCursor(FUN_MODE_OPTION_COUNT - 1);
    const lastDesc = String(setDescSpy.mock.calls.at(-1)?.[0] ?? "");
    expect(lastDesc).toContain("All 17 type Plates");
    expect(lastDesc).not.toContain("Primal Regigigas");

    const startIdx = FUN_MODE_OPTION_COUNT;
    funHandler.setCursor(0);
    for (let i = 0; i < 6 && funHandler.getCursor() !== startIdx; i++) {
      funHandler.processInput(Button.RIGHT);
    }
    expect(funHandler.getCursor()).toBe(startIdx);
    funHandler.processInput(Button.LEFT);
    expect(funHandler.getCursor()).toBe(0);
    funHandler.clear();

    const prevGameMode = globalScene.gameMode;
    globalScene.gameMode = getGameMode(GameModes.CHALLENGE);
    try {
      const chalHandler = globalScene.ui.handlers[UiMode.CHALLENGE_SELECT] as GameChallengesUiHandler;
      chalHandler.show([]);
      // Headless mock sprites do not mutate `.visible` automatically on `setVisible()`,
      // so wire lightweight visibility tracking on cursorObj / startCursor for this handler check.
      const cursorObj = (chalHandler as unknown as { cursorObj: { visible: boolean; setVisible: (v: boolean) => unknown } })
        .cursorObj;
      const startCursor = (
        chalHandler as unknown as { startCursor: { visible: boolean; setVisible: (v: boolean) => unknown } }
      ).startCursor;
      cursorObj.visible = true;
      startCursor.visible = false;
      vi.spyOn(cursorObj, "setVisible").mockImplementation((v: boolean) => {
        cursorObj.visible = v;
        return cursorObj;
      });
      vi.spyOn(startCursor, "setVisible").mockImplementation((v: boolean) => {
        startCursor.visible = v;
        return startCursor;
      });

      // Pick a challenge and press Right past its max value -> jumps straight to START
      chalHandler.setCursor(0);
      for (let i = 0; i < 30 && !startCursor.visible; i++) {
        chalHandler.processInput(Button.RIGHT);
      }
      expect(startCursor.visible).toBe(true);
      expect(cursorObj.visible).toBe(false);

      // Pressing Left from START returns cleanly to the challenge list
      chalHandler.processInput(Button.LEFT);
      expect(startCursor.visible).toBe(false);
      expect(cursorObj.visible).toBe(true);
      chalHandler.clear();
    } finally {
      globalScene.gameMode = prevGameMode;
    }
  });

  // ---------------------------------------------------------------------------
  // ss7 & ss10: Starter Select stuck candy bounce + usage tier badge
  // ---------------------------------------------------------------------------
  it("ss7 & ss10: StarterSelect stops candy bounce after candy spend and renders usage tier badge", () => {
    const starterHandler = globalScene.ui.handlers[UiMode.STARTER_SELECT] as StarterSelectUiHandler;
    const bulbasaur = getPokemonSpecies(SpeciesId.BULBASAUR);

    const prevDisplay = globalScene.candyUpgradeDisplay;
    const prevNotif = globalScene.candyUpgradeNotification;
    globalScene.candyUpgradeDisplay = 1;
    globalScene.candyUpgradeNotification = 2;

    const containers = (starterHandler as unknown as {
      starterContainers: Array<{ species: typeof bulbasaur; icon: Phaser.GameObjects.Sprite }>;
    }).starterContainers;
    const bulbContainer = containers.find(c => c.species.speciesId === SpeciesId.BULBASAUR)!;
    expect(bulbContainer).toBeDefined();

    const chainSpy = vi.spyOn(globalScene.tweens, "chain");
    const killSpy = vi.spyOn(globalScene.tweens, "killTweensOf");

    const starterData = globalScene.gameData.getStarterDataEntry(SpeciesId.BULBASAUR);
    const prevCandy = starterData.candyCount;
    starterData.candyCount = 999;
    bulbContainer.icon.y = -3;
    starterHandler.setUpgradeAnimation(bulbContainer.icon, bulbasaur, false);
    expect(chainSpy).toHaveBeenCalled();

    // Spend candy down to 0 (as Cost Reduction does) and refresh via updateCandyUpgradeDisplay
    chainSpy.mockClear();
    killSpy.mockClear();
    starterData.candyCount = 0;
    bulbContainer.icon.y = -4;
    starterHandler.updateCandyUpgradeDisplay(bulbContainer as never);
    expect(killSpy).toHaveBeenCalledWith(bulbContainer.icon);
    expect(chainSpy).not.toHaveBeenCalled();
    expect(bulbContainer.icon.y).toBe(2);

    // ss10: Usage tier badge shows valid tier label on portrait card
    const tierLabel = getErEffectiveLineTierLabel(SpeciesId.SOBBLE);
    expect(["OU", "UU", "RU", "PU", "NU"]).toContain(tierLabel);
    const tierText = (starterHandler as unknown as { pokemonTierText: Phaser.GameObjects.Text }).pokemonTierText;
    const setTextSpy = vi.spyOn(tierText, "setText");
    const setVisSpy = vi.spyOn(tierText, "setVisible");
    (starterHandler as unknown as { updateTierBadge: (sp: typeof bulbasaur | null) => void }).updateTierBadge(
      getPokemonSpecies(SpeciesId.SOBBLE),
    );
    expect(setTextSpy).toHaveBeenCalledWith(`Tier: ${tierLabel}`);
    expect(setVisSpy).toHaveBeenCalledWith(true);
    setVisSpy.mockClear();
    (starterHandler as unknown as { updateTierBadge: (sp: typeof bulbasaur | null) => void }).updateTierBadge(null);
    expect(setVisSpy).toHaveBeenCalledWith(false);

    starterData.candyCount = prevCandy;
    globalScene.candyUpgradeDisplay = prevDisplay;
    globalScene.candyUpgradeNotification = prevNotif;
  });

  // ---------------------------------------------------------------------------
  // ss8 & ss9: Boons & Curses title + zero markdown bold / tables in catalog
  // ---------------------------------------------------------------------------
  it("ss8 & ss9: Boons & Curses title is updated and catalog has zero raw markdown bold, tables, or broken grammar", () => {
    const moodyHandler = globalScene.ui.handlers[UiMode.MOODY_BOON_SELECT] as MoodyBoonSelectUiHandler;
    const titleObj = (moodyHandler as unknown as { titleText?: Phaser.GameObjects.Text }).titleText;
    expect(titleObj).toBeDefined();
    expect(MOODY_DRAFT_TITLE).toBe("BOONS & CURSES");

    const allTexts: string[] = [];
    for (const b of MOODY_BOONS) {
      if (b.base) allTexts.push(b.base);
      if (b.rankTwo) allTexts.push(b.rankTwo);
      for (const e of b.evolutions) {
        if (e.description) allTexts.push(e.description);
      }
    }
    for (const c of MOODY_CURSES) {
      if (c.description) allTexts.push(c.description);
    }
    for (const text of allTexts) {
      expect(text).not.toContain("**");
      expect(text).not.toMatch(/\|\s*---+\s*\|/);
      expect(text).not.toContain("HP HP");
      expect(text).not.toMatch(/\bit \+\d+%/i);
    }
    const weatherWake = MOODY_BOONS.find(b => b.id === "weather-wake");
    expect(weatherWake).toBeDefined();
    expect(weatherWake!.base).not.toContain("chance +20% chance");
    expect(weatherWake!.base).toContain("- Sun:");
    expect(weatherWake!.base).toContain("- Fog:");
  });

  // ---------------------------------------------------------------------------
  // Xatu Mystery Encounter rework
  // ---------------------------------------------------------------------------
  it("Xatu rework: ER_FORTUNE_TELLER exposes 3 meaningful choices (Future, Past, Challenge Xatu)", () => {
    expect(FortuneTellerEncounter.options.length).toBe(3);
    expect(FortuneTellerEncounter.localizationKey).toBe("mysteryEncounters/fortuneTeller");
    expect(allSpecies.some(s => s?.speciesId === SpeciesId.XATU)).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // Trainer Swap: clear FAINT status synchronously + switch slots to player party
  // ---------------------------------------------------------------------------
  it("Trainer Swap: fainted enemy mons display healthy (no FNT) and selecting one switches Party UI to player party", async () => {
    const origParty = [...globalScene.getPlayerParty()];
    const poochyena = new EnemyPokemon(getPokemonSpecies(SpeciesId.POOCHYENA), 4, TrainerSlot.TRAINER, false);
    const sentret = new EnemyPokemon(getPokemonSpecies(SpeciesId.SENTRET), 4, TrainerSlot.TRAINER, false);
    poochyena.hp = 0;
    poochyena.status = new Status(StatusEffect.FAINT);
    sentret.hp = 0;
    sentret.status = new Status(StatusEffect.FAINT);

    const phase = new TrainerSwapPhase([poochyena, sentret], "Youngster");
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    // Flush setMode(UiMode.PARTY) microtask
    await new Promise(r => setTimeout(r, 50));

    const partyHandler = globalScene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    const getDisplayedSpecies = () =>
      (partyHandler as unknown as { partySlots: Array<{ pokemon: { species: { speciesId: number }; status: unknown; hp: number; getMaxHp: () => number } }> }).partySlots.map(
        slot => slot.pokemon,
      );

    // Step 1: Trainer team shown with full HP and status === null (NO FNT badge!)
    const step1Mons = getDisplayedSpecies();
    expect(step1Mons.map(m => m.species.speciesId)).toEqual([SpeciesId.POOCHYENA, SpeciesId.SENTRET]);
    for (const m of step1Mons) {
      expect(m.status).toBeNull();
      expect(m.hp).toBe(m.getMaxHp());
    }

    // Select Poochyena (slot 0) via PartyUiHandler's real selectCallback
    const invokeSelect = (slotIdx: number, opt: PartyOption) => {
      const cb = (partyHandler as unknown as { selectCallback?: (i: number, o: PartyOption) => void }).selectCallback;
      expect(cb).toBeTypeOf("function");
      (partyHandler as unknown as { selectCallback: null }).selectCallback = null;
      cb!(slotIdx, opt);
    };

    invokeSelect(0, PartyOption.SELECT);

    // Step 2: Party UI must immediately rebuild with the player's own party (SNOM)!
    const step2Mons = getDisplayedSpecies();
    expect(step2Mons.map(m => m.species.speciesId)).toEqual(origParty.map(m => m.species.speciesId));

    // Pressing Cancel on Step 2 switches back to the trainer's team
    invokeSelect(6, PartyOption.CANCEL);
    expect(getDisplayedSpecies().map(m => m.species.speciesId)).toEqual([SpeciesId.POOCHYENA, SpeciesId.SENTRET]);

    // Complete swap: select Poochyena -> swap out player slot 0
    invokeSelect(0, PartyOption.SELECT);
    invokeSelect(0, PartyOption.SELECT);
    expect(globalScene.getPlayerParty()[0].species.speciesId).toBe(SpeciesId.POOCHYENA);
    expect(globalScene.getPlayerParty()[0].status).toBeNull();
    expect(globalScene.getPlayerParty()[0].hp).toBe(globalScene.getPlayerParty()[0].getMaxHp());

    // Restore original party
    const liveParty = globalScene.getPlayerParty();
    liveParty.splice(0, liveParty.length, ...origParty);
    partyHandler.clear();
  });
});
