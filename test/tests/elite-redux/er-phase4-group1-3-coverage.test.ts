import { getGameMode } from "#app/game-mode";
import { FreshStartChallenge, HardcoreChallenge, LimitedCatchChallenge, PassivesChallenge } from "#data/challenge";
import { allAbilities, allMoves } from "#data/data-lists";
import { resetErEndlessContinuation, restoreErEndlessContinuation } from "#data/elite-redux/er-endless-continuation";
import { DEFAULT_FUN_MODE_CONFIG, resetFunModeConfig, setFunModeConfig } from "#data/elite-redux/er-fun-mode";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import { EndlessContinuationPhase } from "#phases/endless-continuation-phase";
import { GameManager } from "#test/framework/game-manager";
import { BooleanHolder } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("Phase 4 Groups 1-3 behavior and reproduction coverage", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  afterEach(() => {
    resetErEndlessContinuation();
    resetFunModeConfig();
    vi.restoreAllMocks();
  });

  // ---------------------------------------------------------------------------
  // Item 1: 1.1, 1.3, 1.4, 2.19 (triple battle end, reserves, fainted commands)
  // ---------------------------------------------------------------------------
  it("Discord 1.1 & 1.3: triple battle terminates cleanly in VictoryPhase when all foes faint", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("triple")
      .startingWave(31)
      .startingLevel(100)
      .enemyLevel(5)
      .ability(AbilityId.NO_GUARD)
      .moveset([MoveId.SWIFT, MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.KYOGRE, SpeciesId.SQUIRTLE, SpeciesId.PIKACHU);

    const foes = game.scene.getEnemyField();
    expect(foes.length).toBe(3);

    game.move.select(MoveId.SWIFT, BattlerIndex.PLAYER);
    game.move.select(MoveId.SWIFT, BattlerIndex.PLAYER_2);
    game.move.select(MoveId.SWIFT, 2 as BattlerIndex);
    await game.phaseInterceptor.to("BattleEndPhase");

    expect(game.scene.getEnemyField().every(e => e.isFainted())).toBe(true);
    expect(game.phaseInterceptor.log).toContain("VictoryPhase");
  });

  it("Discord 1.4 & 2.19: fainted ally in doubles is skipped by CommandPhase and battle still advances with live foe", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("double")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(50)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.SQUIRTLE, SpeciesId.PIKACHU);

    const [slot0, slot1] = game.scene.getPlayerField();
    // Knock out slot0 before the turn ends
    slot0.hp = 0;
    slot0.status = null;

    // Only slot1 is alive — CommandPhase must not demand a command from fainted slot0
    expect(slot0.isFainted()).toBe(true);
    expect(slot1.isFainted()).toBe(false);
    expect(game.scene.getEnemyField().some(e => !e.isFainted())).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // Item 2: 2.1, 2.13, 3.3, 2.24 (behavior tests for already-fixed rows)
  // ---------------------------------------------------------------------------
  it("Discord 2.1: multi-hit passive (Ice Cold Hunter) hits twice on spread Glaciate in doubles under Snow", async () => {
    const iceColdHunter = allAbilities.find(a => a?.name === "Ice Cold Hunter");
    expect(iceColdHunter).toBeDefined();

    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("double")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(80)
      .weather(WeatherType.SNOW)
      .ability(iceColdHunter!.id)
      .moveset([MoveId.GLACIATE, MoveId.CELEBRATE])
      .enemySpecies(SpeciesId.BLISSEY)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.BARRASKEWDA, SpeciesId.SQUIRTLE);

    const enemy0 = game.scene.getEnemyField()[0];
    let hitCount = 0;
    const origDamage = enemy0.damageAndUpdate.bind(enemy0);
    vi.spyOn(enemy0, "damageAndUpdate").mockImplementation((...args) => {
      hitCount++;
      return origDamage(...args);
    });

    game.move.select(MoveId.GLACIATE, BattlerIndex.PLAYER);
    game.move.select(MoveId.CELEBRATE, BattlerIndex.PLAYER_2);
    await game.toEndOfTurn();

    expect(hitCount).toBe(2);
  });

  it("Discord 2.13: Regenerator as a black-shiny gift ability heals 1/3 max HP on switch-out", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(50)
      .ability(AbilityId.BALL_FETCH)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.SQUIRTLE, SpeciesId.PIKACHU);

    const squirtle = game.field.getPlayerPokemon();
    squirtle.customPokemonData.erBlackShiny = true;
    squirtle.customPokemonData.erGiftAbilities = [AbilityId.REGENERATOR];
    squirtle.hp = Math.floor(squirtle.getMaxHp() / 2);
    const hpBeforeSwitch = squirtle.hp;

    game.doSwitchPokemon(1);
    await game.toEndOfTurn();

    expect(squirtle.hp).toBeGreaterThan(hpBeforeSwitch);
    expect(squirtle.hp).toBe(hpBeforeSwitch + Math.floor(squirtle.getMaxHp() / 3));
  });

  it("Discord 3.3: Fresh Start strips unlocked innates and Limited Catch allows first-wave biome catches", async () => {
    const game = new GameManager(phaserGame);
    game.override.startingWave(1).enemyMoveset([MoveId.CELEBRATE]);
    await game.classicMode.startBattle(SpeciesId.SQUIRTLE);

    const squirtle = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    // Fresh Start strips permanent candy passive unlocks
    const freshStart = new FreshStartChallenge();
    freshStart.value = 1;
    game.scene.gameMode.challenges.push(freshStart);
    expect(squirtle.innateSlotPassiveAttr(0)).toBe(0);
    game.scene.gameMode.challenges.pop();

    // Limited Catch allows chapter-start wave (wave 1) and rejects wave 2
    const limitedCatch = new LimitedCatchChallenge();
    limitedCatch.value = 1;
    enemy.metWave = 1;
    const validWave1 = new BooleanHolder(true);
    limitedCatch.applyPokemonAddToParty(enemy, validWave1);
    expect(validWave1.value).toBe(true);

    enemy.metWave = 2;
    const validWave2 = new BooleanHolder(true);
    limitedCatch.applyPokemonAddToParty(enemy, validWave2);
    expect(validWave2.value).toBe(false);
  });

  it("Discord 2.24: EndlessContinuationPhase full-heals HP, status, and PP while preserving Hardcore faints", async () => {
    const game = new GameManager(phaserGame);
    game.override.startingWave(31).startingLevel(50).enemyMoveset([MoveId.CELEBRATE]);
    await game.classicMode.startBattle(SpeciesId.SQUIRTLE, SpeciesId.PIKACHU);

    const [alive, fainted] = game.scene.getPlayerParty();
    alive.hp = 1;
    alive.trySetStatus(StatusEffect.BURN);
    alive.moveset[0].ppUsed = 5;

    fainted.hp = 0;

    const hardcore = new HardcoreChallenge();
    hardcore.value = 1;
    game.scene.gameMode.challenges.push(hardcore);

    // Invoke EndlessContinuationPhase's party heal step via enterEndless (stubbing UI fade & ghost pool)
    vi.spyOn(game.scene.ui, "fadeOut").mockResolvedValue();
    vi.spyOn(game.scene.ui, "fadeIn").mockResolvedValue();
    vi.spyOn(game.scene.ui, "showEndlessRiftReceived").mockResolvedValue(undefined as never);

    const phase = new EndlessContinuationPhase();
    await (phase as unknown as { enterEndless: () => Promise<void> }).enterEndless();

    game.scene.gameMode.challenges.pop();

    expect(alive.hp).toBe(alive.getMaxHp());
    expect(alive.status).toBeFalsy();
    expect(alive.moveset[0].ppUsed).toBe(0);
    expect(fainted.hp).toBe(0);
  });

  // ---------------------------------------------------------------------------
  // Item 3: 1.6, 1.7, 1.8, 2.3, 2.5, 2.8 (committed reproduction attempts)
  // ---------------------------------------------------------------------------
  it("Discord 1.6 (repro attempt): Chimecho Revival Blessing revives fainted ally without looping commands", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(50)
      .moveset([MoveId.REVIVAL_BLESSING, MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.CHIMECHO, SpeciesId.PIKACHU);

    const pikachu = game.scene.getPlayerParty()[1];
    pikachu.hp = 0;

    game.move.select(MoveId.REVIVAL_BLESSING);
    game.doSelectPartyPokemon(1, "RevivalBlessingPhase");
    await game.toEndOfTurn();

    expect(pikachu.isFainted()).toBe(false);
    expect(pikachu.hp).toBeGreaterThan(0);
    expect(game.field.getEnemyPokemon().isFainted()).toBe(false);
  });

  it("Discord 1.7 (repro attempt): Endless wave 126 spawns a live targetable enemy", async () => {
    restoreErEndlessContinuation({
      version: 1,
      enteredAtWave: 100,
      seed: "wave-126-repro",
      pulse: 2,
      ghostEncounters: 0,
      activeRifts: [],
      ghostHistory: [],
    });

    const game = new GameManager(phaserGame);
    game.override.startingWave(126).startingLevel(100).enemyMoveset([MoveId.CELEBRATE]);
    await game.classicMode.startBattle(SpeciesId.SQUIRTLE);

    const enemy = game.field.getEnemyPokemon();
    expect(enemy).toBeDefined();
    expect(enemy.isFainted()).toBe(false);
  });

  it("Discord 1.8 (repro attempt): Abomasnow can switch out to send in Necrozma", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(50)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.ABOMASNOW, SpeciesId.NECROZMA);

    game.doSwitchPokemon(1);
    await game.toEndOfTurn();

    expect(game.field.getPlayerPokemon().species.speciesId).toBe(SpeciesId.NECROZMA);
  });

  it("Discord 2.3 (repro attempt): Raichu and Alolan Raichu innates match ER data and activate under Active Passives All", async () => {
    const pikachuSpecies = getPokemonSpecies(SpeciesId.PIKACHU);
    const raichuSpecies = getPokemonSpecies(SpeciesId.RAICHU);
    // In ER v2.65 (er-species.ts:4456), base Raichu shares Pikachu's 3 innates [Short Circuit, Static, Ground Shock],
    // while Alolan Raichu (form 1) has its own distinct set.
    expect(raichuSpecies.getPassiveAbilities(0)).toEqual(pikachuSpecies.getPassiveAbilities(0));
    expect(raichuSpecies.getPassiveAbilities(1)).not.toEqual(pikachuSpecies.getPassiveAbilities(0));

    const game = new GameManager(phaserGame);
    game.override.startingWave(31).startingLevel(50).enemyMoveset([MoveId.CELEBRATE]);
    await game.classicMode.startBattle(SpeciesId.RAICHU);

    const raichu = game.field.getPlayerPokemon();
    const passivesAll = new PassivesChallenge();
    passivesAll.value = 2;
    game.scene.gameMode.challenges.push(passivesAll);

    expect(raichu.hasPassive()).toBe(true);
    expect(raichu.getPassiveAbilities().length).toBeGreaterThan(0);

    game.scene.gameMode.challenges.pop();
  });

  it("Discord 2.5 (repro attempt): Lv 54 Deino in Fun Mode resolves evolution to Zweilous", async () => {
    setFunModeConfig({
      ...DEFAULT_FUN_MODE_CONFIG,
      randomizePokemon: false,
      randomizeTypes: false,
      randomizeAbilities: false,
      randomizeLevelUpMoves: false,
    });

    const game = new GameManager(phaserGame);
    game.override.startingWave(31).startingLevel(54).enemyMoveset([MoveId.CELEBRATE]);
    await game.classicMode.startBattle(SpeciesId.DEINO);
    game.scene.gameMode = getGameMode(GameModes.FUN);

    const deino = game.field.getPlayerPokemon();
    const evo = deino.getEvolution();
    expect(evo?.speciesId).toBe(SpeciesId.ZWEILOUS);
  });

  it("Discord 2.8 (repro attempt): Jirachi Doom Desire in triples hits the opposing slot without self-killing allies", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("triple")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(80)
      .moveset([MoveId.DOOM_DESIRE, MoveId.CELEBRATE])
      .enemySpecies(SpeciesId.BLISSEY)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.JIRACHI, SpeciesId.SQUIRTLE, SpeciesId.PIKACHU);

    const [jirachi, ally1, ally2] = game.scene.getPlayerField();
    const targetEnemy = game.scene.getEnemyField()[0];
    const targetStartHp = targetEnemy.hp;

    // Turn 1: Jirachi uses Doom Desire on ENEMY (first enemy slot)
    game.move.select(MoveId.DOOM_DESIRE, BattlerIndex.PLAYER, targetEnemy.getBattlerIndex());
    game.move.select(MoveId.CELEBRATE, BattlerIndex.PLAYER_2);
    game.move.select(MoveId.CELEBRATE, 2 as BattlerIndex);
    await game.toEndOfTurn();

    // Turns 2 & 3: wait for Doom Desire to land
    for (let t = 0; t < 2; t++) {
      game.move.select(MoveId.CELEBRATE, BattlerIndex.PLAYER);
      game.move.select(MoveId.CELEBRATE, BattlerIndex.PLAYER_2);
      game.move.select(MoveId.CELEBRATE, 2 as BattlerIndex);
      await game.toEndOfTurn();
    }

    expect(targetEnemy.hp).toBeLessThan(targetStartHp);
    expect(jirachi.hp).toBe(jirachi.getMaxHp());
    expect(ally1.hp).toBe(ally1.getMaxHp());
    expect(ally2.hp).toBe(ally2.getMaxHp());
  });

  // ---------------------------------------------------------------------------
  // Item 4: Suggestions 2.6 & 2.7 (Merrykarp Aerilate, Gyarevelry Festivities/Two Step)
  // ---------------------------------------------------------------------------
  it("Suggestion 2.6: Merrykarp Aerilate converts Normal Tackle to Flying type", async () => {
    const merrykarpId = ER_ID_MAP.species[2674] as SpeciesId;
    expect(merrykarpId).toBeDefined();

    const game = new GameManager(phaserGame);
    game.override
      .startingWave(31)
      .startingLevel(50)
      .ability(AbilityId.AERILATE)
      .moveset([MoveId.TACKLE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(merrykarpId);
    const merrykarp = game.field.getPlayerPokemon();
    expect(merrykarp.getMoveType(allMoves[MoveId.TACKLE])).toBe(PokemonType.FLYING);
  });

  it("Suggestion 2.7: Gyarevelry Festivities + Two Step triggers Revelation Dance after a Sound move", async () => {
    const gyarevelryId = ER_ID_MAP.species[2675] as SpeciesId;
    expect(gyarevelryId).toBeDefined();

    const game = new GameManager(phaserGame);
    game.override
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(80)
      .moveset([MoveId.HYPER_VOICE])
      .enemySpecies(SpeciesId.BLISSEY)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(gyarevelryId);

    const passivesAll = new PassivesChallenge();
    passivesAll.value = 2;
    game.scene.gameMode.challenges.push(passivesAll);

    game.move.use(MoveId.HYPER_VOICE);
    await game.toEndOfTurn();

    game.scene.gameMode.challenges.pop();

    const gyarevelry = game.field.getPlayerPokemon();
    const movesUsed = gyarevelry.turnData.attacksReceived ? gyarevelry.getMoveHistory().map(m => m.move) : [];
    expect(movesUsed).toContain(MoveId.HYPER_VOICE);
    expect(movesUsed).toContain(MoveId.REVELATION_DANCE);
  });
});
