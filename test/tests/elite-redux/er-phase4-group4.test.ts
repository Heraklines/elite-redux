import { SingleTypeChallenge } from "#data/challenge";
import { allAbilities } from "#data/data-lists";
import { getErAbilityDescription } from "#data/elite-redux/er-ability-descriptions";
import { ER_ACHIEVEMENT_REWARDS, grantErAchievementReward } from "#data/elite-redux/er-achievement-rewards";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { pokemonEvolutions } from "#data/balance/pokemon-evolutions";
import { ErSpeciesId } from "#enums/er-species-id";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { SettingGamepad, settingGamepadDefaults, settingGamepadOptions } from "#system/settings/settings-gamepad";
import { GameManager } from "#test/framework/game-manager";
import { BooleanHolder } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("Phase 4 Group 4 — UI, sprites, achievements, and settings", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Discord 3.1: SingleTypeChallenge starter choice accepts ER species whose matching type is a native extra type", () => {
    // Stunfisk gains native Water via er-type-nativization.ts:93
    const stunfisk = getPokemonSpecies(SpeciesId.STUNFISK);
    const monoWater = new SingleTypeChallenge();
    monoWater.value = PokemonType.WATER + 1;
    const isValid = new BooleanHolder(true);
    monoWater.applyStarterChoice(stunfisk, isValid, { formIndex: 0 } as never);
    expect(isValid.value).toBe(true);
  });

  it("Discord 4.2: Breeders in Space achievement reward maps to Solrock System and unlocks it in dexData", async () => {
    const spec = ER_ACHIEVEMENT_REWARDS.BREEDERS_IN_SPACE;
    expect(spec).toEqual({
      kind: "pokemon",
      species: ErSpeciesId.SOLROCK_SYSTEM as unknown as SpeciesId,
    });

    const game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.SQUIRTLE);

    const solrockId = ErSpeciesId.SOLROCK_SYSTEM as unknown as SpeciesId;
    const dexBefore = game.scene.gameData.dexData[solrockId]?.caughtAttr ?? 0n;
    grantErAchievementReward("BREEDERS_IN_SPACE");
    const dexAfter = game.scene.gameData.dexData[solrockId]?.caughtAttr ?? 0n;
    expect(dexAfter).not.toBe(0n);
    void dexBefore;
  });

  it("Discord 5.1 & 5.4 (repro attempt): Pidgey, Oshawott, and Solrock System keep distinct species sprite keys", () => {
    const pidgey = getPokemonSpecies(SpeciesId.PIDGEY);
    const bulbasaur = getPokemonSpecies(SpeciesId.BULBASAUR);
    const oshawott = getPokemonSpecies(SpeciesId.OSHAWOTT);
    const solrockSystem = getPokemonSpecies(ErSpeciesId.SOLROCK_SYSTEM as unknown as SpeciesId);

    expect(pidgey.getSpriteKey(false, 0, false, 0)).not.toBe(bulbasaur.getSpriteKey(false, 0, true, 1));
    expect(pidgey.getSpriteKey(false, 0, true, 1)).not.toBe(bulbasaur.getSpriteKey(false, 0, true, 1));
    expect(oshawott.getSpriteKey(false, 0, true, 0)).not.toBe(solrockSystem.getSpriteKey(false, 0, false, 0));
  });

  it("Discord 5.2 (repro attempt): Shiny Lab effect state persists on a mon across an attack turn", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(50)
      .moveset([MoveId.TACKLE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.SQUIRTLE);
    const squirtle = game.field.getPlayerPokemon();
    squirtle.customPokemonData.erShinyLabEffects = ["cosmos"];

    game.move.use(MoveId.TACKLE);
    await game.toEndOfTurn();

    expect(squirtle.customPokemonData.erShinyLabEffects).toEqual(["cosmos"]);
  });

  it("Discord 5.3: Dreamcatcher ability description resolves in full for the scrollable BattleInfoOverlay", () => {
    const dreamcatcher = allAbilities.find(a => a?.name === "Dreamcatcher");
    expect(dreamcatcher).toBeDefined();
    const desc = getErAbilityDescription(dreamcatcher!.id) ?? dreamcatcher!.description;
    expect(desc.length).toBeGreaterThan(20);
  });

  it("Discord 5.5 (repro attempt): Excadrill and Exeggutor evolution tables contain valid registered targets", () => {
    const drilburEvos = pokemonEvolutions[SpeciesId.DRILBUR] ?? [];
    expect(drilburEvos.some(e => e.speciesId === SpeciesId.EXCADRILL)).toBe(true);
    const exeggcuteEvos = pokemonEvolutions[SpeciesId.EXEGGCUTE] ?? [];
    expect(exeggcuteEvos.some(e => e.speciesId === SpeciesId.EXEGGUTOR)).toBe(true);
    expect(ER_ID_MAP.species[1093]).toBeDefined();
  });

  it("Discord 5.6 (repro attempt): Touch controls stay disabled on non-touch desktop environments", async () => {
    const game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.SQUIRTLE);
    expect(game.scene.enableTouchControls).toBe(false);
  });

  it("Discord 5.7 (repro attempt): Gamepad settings registry exposes GAMEPAD_SUPPORT and button bindings", () => {
    expect(settingGamepadOptions[SettingGamepad.GAMEPAD_SUPPORT]).toBeDefined();
    expect(settingGamepadOptions[SettingGamepad.GAMEPAD_SUPPORT].length).toBeGreaterThanOrEqual(2);
    expect(settingGamepadDefaults[SettingGamepad.GAMEPAD_SUPPORT]).toBe(0);
    expect(settingGamepadOptions[SettingGamepad.BUTTON_ACTION]).toBeDefined();
  });
});
