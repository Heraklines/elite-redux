import { getGameMode } from "#app/game-mode";
import { FreshStartChallenge, HardcoreChallenge, LimitedCatchChallenge, PassivesChallenge } from "#data/challenge";
import { allAbilities, allMoves } from "#data/data-lists";
import { erRollBiomeLength, resetErBiomeStructure } from "#data/elite-redux/er-biome-structure";
import { resetErEndlessContinuation } from "#data/elite-redux/er-endless-continuation";
import { DEFAULT_FUN_MODE_CONFIG, resetFunModeConfig, setFunModeConfig } from "#data/elite-redux/er-fun-mode";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { BiomeId } from "#enums/biome-id";
import { Challenges } from "#enums/challenges";
import { FormChangeItem } from "#enums/form-change-item";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { PokeballType } from "#enums/pokeball";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import { Status } from "#data/status-effect";
import { EndlessContinuationPhase } from "#phases/endless-continuation-phase";
import { GameManager } from "#test/framework/game-manager";
import { BooleanHolder } from "#utils/common";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("Phase 4 Groups 1-3 behavior and reproduction coverage", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  afterEach(() => {
    resetErBiomeStructure();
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

  it("Discord 1.4 & 2.19: fainted ally in doubles is skipped by CommandPhase during a real turn while live ally acts", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("double")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(80)
      .moveset([MoveId.MEMENTO, MoveId.TACKLE, MoveId.CELEBRATE])
      .enemySpecies(SpeciesId.BLISSEY)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.SQUIRTLE, SpeciesId.PIKACHU);

    const [slot0, slot1] = game.scene.getPlayerField();

    // Turn 1: slot0 faints itself with Memento; slot1 uses Celebrate
    game.move.select(MoveId.MEMENTO, BattlerIndex.PLAYER, BattlerIndex.ENEMY);
    game.move.select(MoveId.CELEBRATE, BattlerIndex.PLAYER_2);
    await game.toNextTurn();

    expect(slot0.isFainted()).toBe(true);
    const slot0HistoryBefore = slot0.getMoveHistory().length;

    // Turn 2: CommandPhase must skip fainted slot0 and only prompt live slot1
    game.move.select(MoveId.TACKLE, BattlerIndex.PLAYER_2, BattlerIndex.ENEMY);
    await game.toEndOfTurn();

    expect(slot0.isFainted()).toBe(true);
    expect(slot0.getMoveHistory().length).toBe(slot0HistoryBefore);
    expect(slot1.getMoveHistory().map(m => m.move)).toContain(MoveId.TACKLE);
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

  it("Discord 3.3 (singles + Fresh Start): Limited Catch allows non-%10 biome-entry catch and Fresh Start strips unlocked innates", async () => {
    const game = new GameManager(phaserGame);
    game.challengeMode.addChallenge(Challenges.LIMITED_CATCH, 1, 1);
    game.override
      .battleStyle("single")
      .startingWave(13)
      .enemySpecies(SpeciesId.BARRASKEWDA)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset([MoveId.CELEBRATE])
      .startingModifier([{ name: "MASTER_BALL", count: 1 }]);

    await game.challengeMode.startBattle(SpeciesId.SQUIRTLE);
    erRollBiomeLength(BiomeId.METROPOLIS, 13, "limited-catch-wave13");
    const enemyStub = game.field.getEnemyPokemon();

    game.doThrowPokeball(PokeballType.MASTER_BALL);
    await game.toEndOfTurn();
    expect(game.scene.getPlayerParty()).toHaveLength(2);

    // Non-entry wave (wave 14 inside the same biome starting at 13) must still be rejected
    enemyStub.metWave = 14;
    const limitedCatch = new LimitedCatchChallenge();
    limitedCatch.value = 1;
    const validWave14 = new BooleanHolder(true);
    limitedCatch.applyPokemonAddToParty(enemyStub, validWave14);
    expect(validWave14.value).toBe(false);

    // Fresh Start strips unlocked innates & candy from a save that has them unlocked
    const squirtle = game.scene.getPlayerParty()[0];
    const starterEntry = game.scene.gameData.starterData[SpeciesId.SQUIRTLE];
    const prevPassiveAttr = starterEntry.passiveAttr;
    const prevCandy = starterEntry.candyCount;
    starterEntry.passiveAttr = 7; // all 3 innate slots unlocked
    starterEntry.candyCount = 50;

    expect(squirtle.innateSlotPassiveAttr(0)).toBe(7);

    const freshStart = new FreshStartChallenge();
    freshStart.value = 1;
    game.scene.gameMode.challenges.push(freshStart);
    expect(squirtle.innateSlotPassiveAttr(0)).toBe(0);
    game.scene.gameMode.challenges.pop();

    starterEntry.passiveAttr = prevPassiveAttr;
    starterEntry.candyCount = prevCandy;
  });

  it("Discord 3.3 (doubles): Limited Catch allows catching on non-%10 biome-entry wave in doubles", async () => {
    const game = new GameManager(phaserGame);
    game.challengeMode.addChallenge(Challenges.LIMITED_CATCH, 1, 1);
    game.override
      .battleStyle("double")
      .startingWave(13)
      .startingLevel(50)
      .enemyLevel(5)
      .enemySpecies(SpeciesId.ZIGZAGOON)
      .enemyAbility(AbilityId.BALL_FETCH)
      .moveset([MoveId.TACKLE, MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE])
      .startingModifier([{ name: "MASTER_BALL", count: 1 }]);

    await game.challengeMode.startBattle(SpeciesId.SQUIRTLE, SpeciesId.PIKACHU);
    erRollBiomeLength(BiomeId.METROPOLIS, 13, "limited-catch-wave13-double");

    const limitedCatch = new LimitedCatchChallenge();
    limitedCatch.value = 1;
    const foes = game.scene.getEnemyField();
    expect(foes.length).toBe(2);
    for (const foe of foes) {
      const canAdd = new BooleanHolder(true);
      limitedCatch.applyPokemonAddToParty(foe, canAdd);
      expect(canAdd.value).toBe(true);
    }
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
  // Item 3: 1.6 (doubles), 1.8 (foe Abomasnow), 2.3 (live innate), 2.5 (Fun Mode Mega-symbol evo), 2.8 (Doombringer triples)
  // ---------------------------------------------------------------------------
  it("Discord 1.6 (repro attempt): Chimecho Revival Blessing in doubles revives fainted ally and returns it to the field", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("double")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(50)
      .moveset([MoveId.REVIVAL_BLESSING, MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.CHIMECHO, SpeciesId.PIKACHU);

    const pikachu = game.scene.getPlayerParty()[1];
    pikachu.hp = 0;
    pikachu.status = new Status(StatusEffect.FAINT);

    game.move.select(MoveId.REVIVAL_BLESSING, BattlerIndex.PLAYER);
    game.doSelectPartyPokemon(1, "RevivalBlessingPhase");
    await game.toEndOfTurn();

    expect(pikachu.isFainted()).toBe(false);
    expect(pikachu.hp).toBeGreaterThan(0);
    expect(game.phaseInterceptor.log).toContain("SwitchSummonPhase");
    expect(pikachu.isOnField()).toBe(true);
  });

  it("Discord 1.8 (repro attempt): FOE Abomasnow does not block player from switching in Necrozma", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingWave(50)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.ABOMASNOW)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.SQUIRTLE, SpeciesId.NECROZMA);

    expect(game.field.getEnemyPokemon().species.speciesId).toBe(SpeciesId.ABOMASNOW);
    game.doSwitchPokemon(1);
    await game.toEndOfTurn();

    expect(game.field.getPlayerPokemon().species.speciesId).toBe(SpeciesId.NECROZMA);
  });

  it("Discord 2.3 (repro attempt): Raichu Ground Shock innate actually hits Ground-type Sandslash with Thunderbolt under Active Passives All", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(50)
      .moveset([MoveId.THUNDERBOLT])
      .enemySpecies(SpeciesId.SANDSLASH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.RAICHU);
    const enemy = game.field.getEnemyPokemon();
    const startHp = enemy.hp;

    const passivesAll = new PassivesChallenge();
    passivesAll.value = 2;
    game.scene.gameMode.challenges.push(passivesAll);

    game.move.use(MoveId.THUNDERBOLT);
    await game.toEndOfTurn();

    game.scene.gameMode.challenges.pop();

    // Ground Shock innate lets Electric moves hit Ground-types instead of dealing 0 damage
    expect(enemy.hp).toBeLessThan(startHp);
  });

  it("Discord 2.5: Lv 54 Fun Mode Deino with pseudo-Mega stone (1/1 + Mega symbol) still evolves into Zweilous", async () => {
    setFunModeConfig({
      ...DEFAULT_FUN_MODE_CONFIG,
      megaMixMode: true,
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
    // Simulate Fun Mode Mega Mix state (shows Mega symbol via isFunPseudoMega)
    deino.customPokemonData.erFunMegaStone = FormChangeItem.CHARIZARDITE_X;
    deino.customPokemonData.erFunPseudoMega = true;
    const { modifierTypes } = await import("#data/data-lists");
    const { initModifierTypes } = await import("#modifiers/modifier-type");
    const { PokemonFormChangeItemModifier } = await import("#modifiers/modifier");
    initModifierTypes();
    const stoneMod = new PokemonFormChangeItemModifier(
      modifierTypes.FORM_CHANGE_ITEM().withIdFromFunc(modifierTypes.FORM_CHANGE_ITEM) as never,
      deino.id,
      FormChangeItem.CHARIZARDITE_X,
      true,
    );
    game.scene.addModifier(stoneMod, true);

    expect(deino.isFunPseudoMega()).toBe(true);
    const evo = deino.getEvolution();
    expect(evo?.speciesId).toBe(SpeciesId.ZWEILOUS);
  });

  it("Discord 2.8 (repro attempt): Jirachi Doombringer ability in triples lands Doom Desire on foe without hitting allies", async () => {
    const doombringer = allAbilities.find(a => a?.name === "Doombringer");
    expect(doombringer).toBeDefined();

    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("triple")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(80)
      .ability(doombringer!.id)
      .moveset([MoveId.CELEBRATE])
      .enemySpecies(SpeciesId.BLISSEY)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.JIRACHI, SpeciesId.SQUIRTLE, SpeciesId.PIKACHU);

    const [jirachi, ally1, ally2] = game.scene.getPlayerField();
    const targetEnemy = game.scene.getEnemyField()[0];
    const targetStartHp = targetEnemy.hp;

    // Doombringer fires Doom Desire automatically on entry; wait 3 turns for it to strike
    for (let t = 0; t < 3; t++) {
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
  // Item 4: Suggestions 2.6 & 2.7 (Merrykarp real Aerilate innate, Gyarevelry Festivities/Two Step)
  // ---------------------------------------------------------------------------
  it("Suggestion 2.6: Merrykarp real Aerilate innate (no ability override) converts Normal Tackle to Flying type", async () => {
    const merrykarpId = ER_ID_MAP.species[2674] as SpeciesId;
    expect(merrykarpId).toBeDefined();

    const game = new GameManager(phaserGame);
    game.override
      .startingWave(31)
      .startingLevel(50)
      .moveset([MoveId.TACKLE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(merrykarpId);
    const passivesAll = new PassivesChallenge();
    passivesAll.value = 2;
    game.scene.gameMode.challenges.push(passivesAll);

    const merrykarp = game.field.getPlayerPokemon();
    expect(merrykarp.getMoveType(allMoves[MoveId.TACKLE])).toBe(PokemonType.FLYING);

    game.scene.gameMode.challenges.pop();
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
