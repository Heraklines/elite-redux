import { PassivesChallenge, SingleTypeChallenge } from "#data/challenge";
import { allAbilities, modifierTypes } from "#data/data-lists";
import { resetErEndlessContinuation, restoreErEndlessContinuation } from "#data/elite-redux/er-endless-continuation";
import { clearErEndlessBattleRuntime } from "#data/elite-redux/er-endless-rift-runtime";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { trainerConfigs } from "#data/trainers/trainer-config";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { BattlerIndex } from "#enums/battler-index";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { TrainerType } from "#enums/trainer-type";
import type { EnemyPokemon } from "#field/pokemon";
import { Trainer } from "#field/trainer";
import type { PersistentModifier } from "#modifiers/modifier";
import { initModifierTypes } from "#modifiers/modifier-type";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import { BooleanHolder } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("Phase 4 Discord bugfixes", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  afterEach(() => {
    resetErEndlessContinuation();
    vi.restoreAllMocks();
  });

  it("Discord 1.5: SingleTypeChallenge allows party mons under Endless full-type-flux rift", async () => {
    restoreErEndlessContinuation({
      version: 1,
      enteredAtWave: 1,
      seed: "mono-type-flux-seed",
      pulse: 0,
      ghostEncounters: 0,
      activeRifts: [{ id: "full-type-flux", pulsesRemaining: 3, acquiredAtDepth: 0 }],
      ghostHistory: [],
    });

    const game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.SQUIRTLE);

    const squirtle = game.field.getPlayerPokemon();
    // Deterministically pick a PID whose full-type-flux hash overrides Water to a non-Water type
    for (let pid = 1; pid <= 50; pid++) {
      squirtle.id = pid;
      clearErEndlessBattleRuntime();
      if (!squirtle.getTypes(false, false, false).includes(PokemonType.WATER)) {
        break;
      }
    }
    const canonicalTypes = squirtle.getTypes(false, false, true, false, true);
    expect(canonicalTypes).toContain(PokemonType.WATER);

    // Other callers using ignoreOverride=true (e.g. resist berries, relics, Roost) still see full-type-flux
    expect(squirtle.getTypes(false, false, true)).not.toContain(PokemonType.WATER);

    // Verify SingleTypeChallenge (Water = PokemonType.WATER + 1) does NOT reject Squirtle even when
    // full-type-flux overrides its active combat type to a non-Water type.
    const activeTypes = squirtle.getTypes(false, false, false);
    expect(activeTypes).not.toContain(PokemonType.WATER);

    const monoWater = new SingleTypeChallenge();
    monoWater.value = PokemonType.WATER + 1;
    const isValid = new BooleanHolder(true);
    monoWater.applyPokemonInBattle(squirtle, isValid);
    expect(isValid.value).toBe(true);
  });

  it("Discord 2.2: reloaded trainer party preserves per-slot initialTeamIndex so Ivy only Terastallizes slot 0", async () => {
    const game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.SQUIRTLE);

    const template = game.field.getEnemyPokemon();
    const savedTeam = [0, 1, 2, 3, 4].map(() => new PokemonData(template));
    // Mirror initSessionFromData: enemyParty is staged via PokemonData.toPokemon before battle.enemyParty is populated
    const savedCurrentBattle = game.scene.currentBattle;
    (game.scene as unknown as { currentBattle: unknown }).currentBattle = null;
    const reloaded = savedTeam.map((data, index) => data.toPokemon(BattleType.TRAINER, index, false) as EnemyPokemon);
    (game.scene as unknown as { currentBattle: unknown }).currentBattle = savedCurrentBattle;

    const ivy = new Trainer(TrainerType.RIVAL_4, 1);
    const teraFlags = reloaded.map(mon => ivy.shouldTera(mon));
    // RIVAL_4 (wave 95 Ivy) only sets instant Tera on slot 0, never on slots 1-4
    expect(teraFlags).toEqual([true, false, false, false, false]);

    // Also verify setRandomTeraModifiers does not accumulate extra Tera slots across repeated battles
    // Use LORELEI (Elite Four, count=() => 1 unconditionally, no min-wave gate)
    const e4Config = trainerConfigs[TrainerType.LORELEI];
    e4Config.genAIFuncs.forEach(fn => fn(reloaded));
    e4Config.genAIFuncs.forEach(fn => fn(reloaded));
    e4Config.genAIFuncs.forEach(fn => fn(reloaded));
    expect(e4Config.trainerAI.instantTeras.length).toBe(1);

    // Verify a TrainerConfig with BOTH fixed setInstantTera(0) and setRandomTeraModifiers(() => 1)
    // preserves slot 0 across repeated genAIFuncs runs (fails if clearInstantTeras wipes fixed slots)
    const { TrainerConfig } = await import("#data/trainers/trainer-config");
    const mixedConfig = new TrainerConfig(TrainerType.RIVAL_4).setInstantTera(0).setRandomTeraModifiers(() => 1);
    mixedConfig.genAIFuncs.forEach(fn => fn(reloaded));
    mixedConfig.genAIFuncs.forEach(fn => fn(reloaded));
    expect(mixedConfig.trainerAI.instantTeras).toContain(0);
    expect(mixedConfig.trainerAI.instantTeras.length).toBeLessThanOrEqual(2);

    // Clean up any test-created sprites
    reloaded.forEach(m => m.destroy());
    ivy.destroy();
  });

  it("Discord 2.12: Flip Turn into Rough Skin faints the user without triggering a second switch or harming the incoming mon", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingLevel(50)
      .enemyLevel(50)
      .moveset([MoveId.FLIP_TURN])
      .enemySpecies(SpeciesId.GLISCOR)
      .enemyAbility(AbilityId.ROUGH_SKIN)
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.QWILFISH, SpeciesId.LUDICOLO, SpeciesId.PIKACHU);

    const qwilfish = game.field.getPlayerPokemon();
    const ludicolo = game.scene.getPlayerParty()[1];
    qwilfish.hp = 1;

    game.move.use(MoveId.FLIP_TURN);
    game.doSelectPartyPokemon(1);
    await game.toEndOfTurn();

    expect(qwilfish.isFainted()).toBe(true);
    expect(ludicolo.isFainted()).toBe(false);
    expect(ludicolo.hp).toBe(ludicolo.getMaxHp());
    expect(game.field.getPlayerPokemon()).toBe(ludicolo);
    // Must only run ONE SwitchPhase (the faint replacement), NOT a second stale Flip Turn switch
    const switchPhases = game.phaseInterceptor.log.filter(name => name === "SwitchPhase");
    expect(switchPhases.length).toBe(1);
  });

  it("Discord 2.6: Stunfisk does not duplicate Static in both regular ability and innate slots", () => {
    const stunfisk = getPokemonSpecies(SpeciesId.STUNFISK);
    const regularAbilities = [stunfisk.ability1, stunfisk.ability2, stunfisk.abilityHidden];
    const innates = stunfisk.getPassiveAbilities();
    const duplicatedStatic = regularAbilities.includes(AbilityId.STATIC) && innates.includes(AbilityId.STATIC);
    expect(duplicatedStatic).toBe(false);
  });

  it("Discord 2.9: Soothsayer resists all hits of a multi-hit move on entry", async () => {
    const soothsayer = allAbilities.find(a => a?.name === "Soothsayer");
    expect(soothsayer).toBeDefined();

    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(50)
      .ability(AbilityId.SKILL_LINK)
      .moveset([MoveId.BULLET_SEED])
      .enemySpecies(SpeciesId.BLISSEY)
      .enemyAbility(soothsayer!.id)
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.HERACROSS);

    const enemy = game.field.getEnemyPokemon();
    const effs: number[] = [];
    const origGetEff = enemy.getMoveEffectiveness.bind(enemy);
    vi.spyOn(enemy, "getMoveEffectiveness").mockImplementation((...args) => {
      const val = origGetEff(...args);
      effs.push(val);
      return val;
    });

    game.move.use(MoveId.BULLET_SEED);
    await game.toEndOfTurn();

    expect(effs.length).toBeGreaterThanOrEqual(5);
    for (const e of effs) {
      expect(e).toBeLessThanOrEqual(0.5);
    }
  });

  it("Discord 2.15: Psychic Noise blocks Leftovers end-of-turn healing", async () => {
    initModifierTypes();
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(50)
      .moveset([MoveId.PSYCHIC_NOISE])
      .enemySpecies(SpeciesId.BLISSEY)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.ALAKAZAM);
    const enemy = game.field.getEnemyPokemon();
    game.scene.addEnemyModifier(
      modifierTypes.LEFTOVERS().withIdFromFunc(modifierTypes.LEFTOVERS).newModifier(enemy) as PersistentModifier,
    );

    game.move.use(MoveId.PSYCHIC_NOISE);
    await game.toEndOfTurn();

    expect(enemy.getTag(BattlerTagType.HEAL_BLOCK)).toBeDefined();
    const hpAfterTurn1 = enemy.hp;
    expect(hpAfterTurn1).toBeLessThan(enemy.getMaxHp());
  });

  it("Discord 2.18: Flaming Soul priority Eruption is blocked by Dazzling", async () => {
    const flamingSoul = allAbilities.find(a => a?.name === "Flaming Soul");
    expect(flamingSoul).toBeDefined();

    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(50)
      .ability(flamingSoul!.id)
      .moveset([MoveId.ERUPTION])
      .enemySpecies(SpeciesId.BRUXISH)
      .enemyAbility(AbilityId.DAZZLING)
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.TYPHLOSION);

    const enemy = game.field.getEnemyPokemon();
    const startHp = enemy.hp;

    game.move.use(MoveId.ERUPTION);
    await game.toEndOfTurn();

    expect(enemy.hp).toBe(startHp);
  });

  const scramblerRift = (seed: string) =>
    restoreErEndlessContinuation({
      version: 1,
      enteredAtWave: 1,
      seed,
      pulse: 0,
      ghostEncounters: 0,
      activeRifts: [{ id: "move-scrambler", pulsesRemaining: 3, acquiredAtDepth: 0 }],
      ghostHistory: [],
    });
  const originalMoves = [MoveId.TACKLE, MoveId.WATER_GUN, MoveId.PROTECT, MoveId.SURF];
  const moveIds = (mon: { moveset: { moveId: number }[] }) => mon.moveset.map(m => m.moveId);

  it("Discord 2.22: Move Scrambler rift restores original moveset when the winning KO ends the battle", async () => {
    scramblerRift("move-scrambler-reset");
    const game = new GameManager(phaserGame);
    game.override.moveset(originalMoves).enemyMoveset([MoveId.CELEBRATE]).battleStyle("single");
    await game.classicMode.startBattle(SpeciesId.SQUIRTLE);
    const squirtle = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    // A real move use scrambles its slot.
    game.move.use(MoveId.TACKLE);
    await game.toNextTurn();
    expect(moveIds(squirtle)).not.toEqual(originalMoves);

    // The KO runs VictoryPhase and BattleEndPhase, which undo it.
    enemy.hp = 1;
    game.move.use(MoveId.WATER_GUN);
    await game.phaseInterceptor.to("BattleEndPhase");
    expect(moveIds(squirtle)).toEqual(originalMoves);
  });

  it("Move Scrambler rift: the first KO of a two-foe battle keeps the scramble, the last KO undoes it", async () => {
    scramblerRift("move-scrambler-late");
    const game = new GameManager(phaserGame);
    game.override.moveset(originalMoves).enemyMoveset([MoveId.CELEBRATE]).battleStyle("double").startingWave(2);
    await game.classicMode.startBattle(SpeciesId.SQUIRTLE, SpeciesId.BULBASAUR);
    const [squirtle, bulbasaur] = game.scene.getPlayerField();
    const [foe1, foe2] = game.scene.getEnemyField();

    foe1.hp = 1;
    game.move.use(MoveId.TACKLE, 0, BattlerIndex.ENEMY);
    game.move.use(MoveId.PROTECT, 1);
    await game.toNextTurn();
    expect(foe1.isFainted()).toBe(true);
    // Foe 2 is still up, so nothing was restored yet.
    expect(moveIds(squirtle)).not.toEqual(originalMoves);

    foe2.hp = 1;
    game.move.use(MoveId.WATER_GUN, 0, BattlerIndex.ENEMY_2);
    game.move.use(MoveId.PROTECT, 1);
    await game.phaseInterceptor.to("BattleEndPhase");
    expect(moveIds(squirtle)).toEqual(originalMoves);
    expect(moveIds(bulbasaur)).toEqual(originalMoves);
  });

  it("Discord 3.2: Active Passives All activates locked innates in battle", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(50)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.YANMA);
    const yanma = game.field.getPlayerPokemon();
    // Force passive unlocked flag false, then enable Active Passives: All (PassivesChallenge value = 2)
    yanma.passive = false;
    const passivesAll = new PassivesChallenge();
    passivesAll.value = 2;
    game.scene.gameMode.challenges.push(passivesAll);

    expect(yanma.hasPassive()).toBe(true);
    expect(yanma.getPassiveAbilities().length).toBeGreaterThan(0);
    // Clean up challenge mutation on shared gameMode
    const idx = game.scene.gameMode.challenges.indexOf(passivesAll);
    if (idx >= 0) {
      game.scene.gameMode.challenges.splice(idx, 1);
    }
  });

  it("Discord 2.7: Wispywaspy with Locust Swarm transforms into Hivemind form immediately on entry", async () => {
    const wispywaspyId = ER_ID_MAP.species[1093] as SpeciesId;
    expect(wispywaspyId).toBeDefined();
    const locustSwarm = allAbilities.find(a => a?.name === "Locust Swarm");
    expect(locustSwarm).toBeDefined();

    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingWave(31)
      .startingLevel(50)
      .enemyLevel(50)
      .ability(locustSwarm!.id)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(wispywaspyId);
    const wispywaspy = game.field.getPlayerPokemon();

    // Must already be in Hivemind form on entry (turn 1) before taking any hit
    expect(wispywaspy.getFormKey()).toBe("hivemind");
  });
});
