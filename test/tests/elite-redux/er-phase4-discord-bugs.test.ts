import { SingleTypeChallenge } from "#data/challenge";
import { resetErEndlessContinuation, restoreErEndlessContinuation } from "#data/elite-redux/er-endless-continuation";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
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
});
