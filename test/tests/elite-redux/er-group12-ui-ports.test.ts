/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { timedEventManager } from "#app/global-event-manager";
import { preventDoubleTapZoom } from "#app/touch-controls";
import { getDailyRunStarter } from "#data/daily-seed/daily-seed-utils";
import { allMoves, modifierTypes } from "#data/data-lists";
import { SpeciesFormChangeItemTrigger } from "#data/form-change-triggers";
import { BugTypeSuperfanEncounter } from "#data/mystery-encounters/encounters/bug-type-superfan-encounter";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { BattlerIndex } from "#enums/battler-index";
import { BattlerTagType } from "#enums/battler-tag-type";
import { Button } from "#enums/buttons";
import { Challenges } from "#enums/challenges";
import { DexAttr } from "#enums/dex-attr";
import { FormChangeItem } from "#enums/form-change-item";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { TrainerType } from "#enums/trainer-type";
import { UiMode } from "#enums/ui-mode";
import { GameOverPhase } from "#phases/game-over-phase";
import { VictoryPhase } from "#phases/victory-phase";
import { PokemonFormChangeItemModifier } from "#app/modifier/modifier";
import type { FormChangeItemModifierType } from "#app/modifier/modifier-type";
import * as RibbonMethods from "#system/ribbons/ribbon-methods";
import { SettingGamepad, setSettingGamepad, settingGamepadOptions } from "#system/settings/settings-gamepad";
import type { ModifierSelectUiHandler } from "#ui/handlers/modifier-select-ui-handler";
import type { StarterSelectUiHandler } from "#ui/handlers/starter-select-ui-handler";
import { Page, SummaryUiMode } from "#ui/handlers/summary-ui-handler";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonNameWithAffix } from "#app/messages";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import i18next from "i18next";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("PokeRogue Group 12 UI & cleanup ports", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows prevolutions on default formIndex 0 for Silvally, Cherrim, Aegislash, and Palafin (2bdee9cb6)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const handler = game.scene.ui.handlers[UiMode.POKEDEX_PAGE] as unknown as {
      species: ReturnType<typeof getPokemonSpecies>;
      formIndex: number;
      starterId: SpeciesId;
      starterSetup: () => void;
      preEvolutions: { speciesId: SpeciesId }[];
    };

    for (const speciesId of [SpeciesId.SILVALLY, SpeciesId.CHERRIM, SpeciesId.AEGISLASH, SpeciesId.PALAFIN]) {
      const species = getPokemonSpecies(speciesId);
      handler.species = species;
      handler.formIndex = 0;
      handler.starterId = species.getRootSpeciesId();
      handler.starterSetup();
      expect(handler.preEvolutions.length, `Species ${species.name} should list its prevolution`).toBeGreaterThanOrEqual(
        1,
      );
      expect(handler.preEvolutions[0].speciesId).toBe(speciesId);
    }
  });

  it("falls back to unlocked opposite gender in Starter Select when preferred gender is restricted (bd370ec42)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const ssui = game.scene.ui.handlers[UiMode.STARTER_SELECT] as StarterSelectUiHandler;
    const snorunt = getPokemonSpecies(SpeciesId.SNORUNT);
    const dexEntry = game.scene.gameData.dexData[SpeciesId.SNORUNT];
    const origCaught = dexEntry.caughtAttr;
    dexEntry.caughtAttr = BigInt(DexAttr.NON_SHINY | DexAttr.FEMALE | DexAttr.DEFAULT_VARIANT);

    try {
      const prefs = { [SpeciesId.SNORUNT]: { female: false } };
      const sanitized = ssui.initStarterPrefs(snorunt, prefs, true);
      expect(sanitized.female).toBe(true);
    } finally {
      dexEntry.caughtAttr = origCaught;
    }
  });

  it("destroys current and previous trainers in BattleScene.reset() (b47a4b8b7)", async () => {
    game.override.battleType(BattleType.TRAINER).randomTrainer({ trainerType: TrainerType.ACE_TRAINER });
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);

    const trainer = game.scene.currentBattle.trainer!;
    game.scene.lastEnemyTrainer = trainer;
    const destroySpy = vi.spyOn(trainer, "destroy");

    game.scene.reset();

    expect(destroySpy).toHaveBeenCalled();
    expect(game.scene.lastEnemyTrainer).toBeNull();
  });

  it("clears message name text when ModifierSelectUiHandler clears after reward selection (918bc3140)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const modUi = game.scene.ui.handlers[UiMode.MODIFIER_SELECT] as ModifierSelectUiHandler;
    const hideSpy = vi.spyOn(game.scene.ui.getMessageHandler(), "hideNameText");

    modUi.clear();

    expect(hideSpy).toHaveBeenCalled();
  });

  it("allows Daily Run starters without fixed variant to roll shiny (3bf045960)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const addSpy = vi.spyOn(game.scene, "addPlayerPokemon");

    getDailyRunStarter(getPokemonSpecies(SpeciesId.PIKACHU));

    // 6th arg (index 5) is `shiny` — must be `undefined` (roll naturally), NOT forced `false`.
    expect(addSpy).toHaveBeenCalled();
    expect(addSpy.mock.calls[0][5]).toBeUndefined();
  });

  it("awards challenge ribbons using battle validity (POKEMON_IN_BATTLE) instead of base species check (42d0afb8b)", async () => {
    // Mono-Fire challenge: add a Magikarp fused with Charmander (Water/Fire -> valid in battle, invalid by base species!).
    game.challengeMode.addChallenge(Challenges.SINGLE_TYPE, PokemonType.FIRE + 1, 1);
    await game.challengeMode.startBattle(SpeciesId.CHARMANDER);
    const fused = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.MAGIKARP), 10);
    fused.fusionSpecies = getPokemonSpecies(SpeciesId.CHARMANDER);
    fused.fusionFormIndex = 0;
    game.scene.getPlayerParty().push(fused);

    const ribbonSpy = vi.spyOn(RibbonMethods, "awardRibbonsToSpeciesLine").mockImplementation(() => {});
    const phase = new GameOverPhase(true) as unknown as { awardRibbons: () => void };
    phase.awardRibbons();

    expect(ribbonSpy).toHaveBeenCalledWith(SpeciesId.MAGIKARP, expect.any(BigInt));
  });

  it("reloads assets in resetSummonData when reverting a transformed Pokemon (b0de57b08)", async () => {
    await game.classicMode.startBattle(SpeciesId.DITTO);
    const ditto = game.field.getPlayerPokemon();
    ditto.summonData.speciesForm = getPokemonSpecies(SpeciesId.PIKACHU);
    const loadAssetsSpy = vi.spyOn(ditto, "loadAssets");

    ditto.resetSummonData();

    expect(loadAssetsSpy).toHaveBeenCalledWith(false);
  });

  it("disables gamepad support by index even when UI options are localized (8555c08c8)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const origDisabled = settingGamepadOptions[SettingGamepad.GAMEPAD_SUPPORT][1];
    settingGamepadOptions[SettingGamepad.GAMEPAD_SUPPORT][1] = "비활성화";
    const setSupportSpy = vi.spyOn(game.scene.inputController, "setGamepadSupport");

    try {
      setSettingGamepad(SettingGamepad.GAMEPAD_SUPPORT, 1);
      expect(setSupportSpy).toHaveBeenCalledWith(false);
    } finally {
      settingGamepadOptions[SettingGamepad.GAMEPAD_SUPPORT][1] = origDisabled;
    }
  });

  it("triggers modal FormChangePhase for Arceus Plates and Silvally Memories (a3937cece)", async () => {
    await game.classicMode.startBattle(SpeciesId.ARCEUS);
    const arceus = game.field.getPlayerPokemon();
    arceus.abilityIndex = 0;
    const plate = new PokemonFormChangeItemModifier(
      modifierTypes.FORM_CHANGE_ITEM() as unknown as FormChangeItemModifierType,
      arceus.id,
      FormChangeItem.FLAME_PLATE,
      true,
    );
    game.scene.addModifier(plate, true, false, false, true);

    const overrideSpy = vi.spyOn(game.scene.phaseManager, "overridePhase").mockImplementation(() => true);
    game.scene.triggerPokemonFormChange(arceus, SpeciesFormChangeItemTrigger, false, true);

    expect(arceus.hasAbility(AbilityId.MULTITYPE)).toBe(true);
    expect(overrideSpy).toHaveBeenCalledTimes(1);
    expect(overrideSpy.mock.calls[0][0].phaseName).toBe("FormChangePhase");
  });

  it("places held item icons beneath titles and stats on Summary STATS page (296beb249)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const mon = game.field.getPlayerPokemon();
    const leftoversMod = modifierTypes.LEFTOVERS().withIdFromFunc(modifierTypes.LEFTOVERS).newModifier(mon);
    game.scene.addModifier(leftoversMod, true, false, false, true);

    const summaryUi = game.scene.ui.handlers[UiMode.SUMMARY] as unknown as {
      show: (args: unknown[]) => boolean;
      statsContainer: Phaser.GameObjects.Container;
      permStatsContainer: Phaser.GameObjects.Container;
    };
    summaryUi.show([mon, SummaryUiMode.DEFAULT, Page.STATS]);

    const children = summaryUi.statsContainer.list;
    const permIdx = children.indexOf(summaryUi.permStatsContainer);
    expect(permIdx).toBeGreaterThan(0);
    const itemIconsContainer = children[0] as Phaser.GameObjects.Container;
    expect(itemIconsContainer.list.length).toBeGreaterThanOrEqual(1);
  });

  it("guards empty challenge menu scrolling and removes 1px container offset (cee0f65cd, 1136dc8a0)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const challengeUi = game.scene.ui.handlers[UiMode.CHALLENGE_SELECT] as unknown as {
      challengesContainer: Phaser.GameObjects.Container;
      cursorObj: Phaser.GameObjects.NineSlice;
      startCursor: Phaser.GameObjects.NineSlice;
      setCursor: (cursor: number) => boolean;
      processInput: (button: Button) => boolean;
    };
    expect(challengeUi.challengesContainer.x).toBe(0);

    const origChallenges = game.scene.gameMode.challenges;
    game.scene.gameMode.challenges = [];
    challengeUi.cursorObj.setVisible(true);
    challengeUi.startCursor.setVisible(false);
    const setCursorSpy = vi.spyOn(challengeUi, "setCursor");
    try {
      challengeUi.processInput(Button.UP);
      expect(setCursorSpy).not.toHaveBeenCalledWith(-1);
    } finally {
      game.scene.gameMode.challenges = origChallenges;
    }
  });

  it("installs document-level double-tap zoom suppression (79b91dbcf)", () => {
    const addListenerSpy = vi.spyOn(document, "addEventListener");
    preventDoubleTapZoom();

    const call = addListenerSpy.mock.calls.find(([type]) => type === "touchstart");
    expect(call).toBeDefined();
    const handler = call![1] as (event: TouchEvent) => void;
    const preventFirst = vi.fn();
    const preventSecond = vi.fn();

    handler({ timeStamp: 1000, touches: { length: 1 }, preventDefault: preventFirst, target: null } as unknown as TouchEvent);
    handler({ timeStamp: 1200, touches: { length: 1 }, preventDefault: preventSecond, target: null } as unknown as TouchEvent);

    expect(preventFirst).not.toHaveBeenCalled();
    expect(preventSecond).toHaveBeenCalledTimes(1);
  });

  it("shows Stellar tera icon for Terapagos in starter select (ec6b82d71)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const starterUi = game.scene.ui.handlers[UiMode.STARTER_SELECT] as unknown as {
      lastSpecies: ReturnType<typeof getPokemonSpecies> | undefined;
      teraCursor: PokemonType;
      teraIcon: Phaser.GameObjects.Sprite;
      setSpeciesDetails: (species: ReturnType<typeof getPokemonSpecies>) => void;
    };
    const terapagos = getPokemonSpecies(SpeciesId.TERAPAGOS);
    const dex = game.scene.gameData.dexData[SpeciesId.TERAPAGOS];
    const origCaught = dex.caughtAttr;
    const origLast = starterUi.lastSpecies;
    dex.caughtAttr = DexAttr.NON_SHINY | DexAttr.MALE | DexAttr.DEFAULT_FORM;
    starterUi.lastSpecies = terapagos;
    const setFrameSpy = vi.spyOn(starterUi.teraIcon, "setFrame");
    starterUi.teraCursor = PokemonType.NORMAL;
    try {
      starterUi.setSpeciesDetails(terapagos);
      expect(setFrameSpy).toHaveBeenCalledWith("stellar");
    } finally {
      dex.caughtAttr = origCaught;
      starterUi.lastSpecies = origLast;
    }
  });

  it("checks fixed battle event rewards on non-rival Classic waves (ed8e7deda)", async () => {
    game.override.startingWave(15);
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const enemy = game.field.getEnemyPokemon();
    vi.spyOn(enemy, "isOnField").mockReturnValue(false);
    const rewardSpy = vi
      .spyOn(timedEventManager, "getFixedBattleEventRewards")
      .mockReturnValue(["EXP_CHARM"]);
    const pushSpy = vi.spyOn(game.scene.phaseManager, "pushNew");

    const phase = new VictoryPhase(2);
    phase.start();

    expect(rewardSpy).toHaveBeenCalledWith(15);
    const queuedExpCharm = pushSpy.mock.calls.some(
      ([name, modType]) => name === "ModifierRewardPhase" && modType === modifierTypes.EXP_CHARM,
    );
    expect(queuedExpCharm).toBe(true);
  });

  it("shows moveDisabledHealBlock message when Pollen Puff fails on Heal Blocked ally (d93d5fa2f)", async () => {
    game.override
      .battleStyle("double")
      .startingLevel(100)
      .enemyLevel(100)
      .enemySpecies(SpeciesId.MUNCHLAX)
      .enemyAbility(AbilityId.RUN_AWAY)
      .enemyMoveset(MoveId.CELEBRATE)
      .moveset([MoveId.POLLEN_PUFF]);
    await game.classicMode.startBattle(SpeciesId.BLISSEY, SpeciesId.SNORLAX);
    const [blissey, snorlax] = game.scene.getPlayerField();
    snorlax.hp = 1;

    game.move.use(MoveId.POLLEN_PUFF, BattlerIndex.PLAYER, BattlerIndex.PLAYER_2);
    game.move.use(MoveId.POLLEN_PUFF, BattlerIndex.PLAYER_2, BattlerIndex.ENEMY);
    await game.phaseInterceptor.to("EnemyCommandPhase", false);
    snorlax.addTag(BattlerTagType.HEAL_BLOCK);
    await game.toEndOfTurn();

    expect(game).toHaveShownMessage(
      i18next.t("battle:moveDisabledHealBlock", {
        pokemonNameWithAffix: getPokemonNameWithAffix(blissey),
        moveName: allMoves[MoveId.POLLEN_PUFF].name,
      }),
    );
  });

  it("excludes fainted or disallowed mons by default in ME party size requirements (b551ababf)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP, SpeciesId.PIDGEY);
    const party = game.scene.getPlayerParty();
    const extra = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 5);
    party.push(extra);
    extra.hp = 0;

    const sizeReq = BugTypeSuperfanEncounter.requirements.find(
      req => req.constructor.name === "PartySizeRequirement",
    );
    expect(sizeReq).toBeDefined();
    expect(sizeReq!.meetsRequirement()).toBe(false);
  });

  it("CandyBar.hide resolves cleanly instead of throwing when scene/tweens are torn down", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const candyBar = game.scene.candyBar as unknown as {
      shown: boolean;
      scene: unknown;
      hide: () => Promise<void>;
    };
    const sceneTweens = game.scene as unknown as { tweens: unknown };
    const origScene = candyBar.scene;
    const origTweens = sceneTweens.tweens;
    const origShown = candyBar.shown;
    candyBar.shown = true;
    candyBar.scene = undefined;
    sceneTweens.tweens = undefined;
    try {
      await expect(candyBar.hide()).resolves.toBeUndefined();
      expect(candyBar.shown).toBe(false);
    } finally {
      candyBar.scene = origScene;
      sceneTweens.tweens = origTweens;
      candyBar.shown = origShown;
    }
  });

  it("DamageAnimPhase.end does not throw when currentBattle is null after teardown", async () => {
    const { DamageAnimPhase } = await import("#phases/damage-anim-phase");
    const { HitResult } = await import("#enums/hit-result");
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    const phase = new DamageAnimPhase(game.field.getPlayerPokemon().getBattlerIndex(), 10, HitResult.EFFECTIVE);
    const origBattle = game.scene.currentBattle;
    const shiftSpy = vi.spyOn(game.scene.phaseManager, "shiftPhase").mockImplementation(() => {});
    (game.scene as unknown as { currentBattle: unknown }).currentBattle = null;
    try {
      expect(() => phase.end()).not.toThrow();
      expect(shiftSpy).toHaveBeenCalledWith(phase);
    } finally {
      (game.scene as unknown as { currentBattle: unknown }).currentBattle = origBattle;
    }
  });
});
