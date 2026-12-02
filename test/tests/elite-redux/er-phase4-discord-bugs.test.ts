import { SingleTypeChallenge } from "#data/challenge";
import { resetErEndlessContinuation, restoreErEndlessContinuation } from "#data/elite-redux/er-endless-continuation";
import { trainerConfigs } from "#data/trainers/trainer-config";
import { BattleType } from "#enums/battle-type";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { TrainerType } from "#enums/trainer-type";
import type { EnemyPokemon } from "#field/pokemon";
import { Trainer } from "#field/trainer";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import { BooleanHolder } from "#utils/common";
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
    // Pick a seed/type mismatch check: rift overrides active types, while ignoreOverride keeps canonical Water
    const canonicalTypes = squirtle.getTypes(false, false, true);
    expect(canonicalTypes).toContain(PokemonType.WATER);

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
    const reloaded = savedTeam.map(
      (data, index) => data.toPokemon(BattleType.TRAINER, index, false) as EnemyPokemon,
    );
    (game.scene as unknown as { currentBattle: unknown }).currentBattle = savedCurrentBattle;

    const ivy = new Trainer(TrainerType.RIVAL_4, 1);
    const teraFlags = reloaded.map(mon => ivy.shouldTera(mon));
    // RIVAL_4 (wave 95 Ivy) only sets instant Tera on slot 0, never on slots 1-4
    expect(teraFlags).toEqual([true, false, false, false, false]);

    // Also verify setRandomTeraModifiers does not accumulate extra Tera slots across repeated battles
    const gymConfig = trainerConfigs[TrainerType.BROCK];
    const prevTeras = [...gymConfig.trainerAI.instantTeras];
    gymConfig.genAIFuncs.forEach(fn => fn(reloaded));
    gymConfig.genAIFuncs.forEach(fn => fn(reloaded));
    gymConfig.genAIFuncs.forEach(fn => fn(reloaded));
    expect(gymConfig.trainerAI.instantTeras.length).toBeLessThanOrEqual(1);
    // Clean up any test-created sprites
    reloaded.forEach(m => m.destroy());
    ivy.destroy();
    void prevTeras;
  });
});
