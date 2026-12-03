import { pokemonEvolutions } from "#data/balance/pokemon-evolutions";
import { ER_ACHIEVEMENT_REWARDS, grantErAchievementReward } from "#data/elite-redux/er-achievement-rewards";
import { buildInfernoEntry, getInfernoNuPool } from "#data/elite-redux/er-community-challenge-inferno";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { ErSpeciesId } from "#enums/er-species-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("Phase 4 Group 4 — Challenges, Achievements, and Redux Evolution Data", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Discord 3.1: Inferno challenge config defines its apex baseChallenges and excludes non-NU legendaries", () => {
    const inferno = buildInfernoEntry();
    const nuPool = getInfernoNuPool();
    expect(inferno.config.name).toBe("Inferno");
    expect(inferno.config.baseChallenges.length).toBeGreaterThan(0);
    // Non-NU legendaries like Mewtwo must not appear in the Inferno NU pool
    expect(nuPool).not.toContain(SpeciesId.MEWTWO);
  });

  it("Discord 4.2: Breeders in Space achievement reward maps to Solrock System and grants it on unlock", async () => {
    const spec = ER_ACHIEVEMENT_REWARDS.BREEDERS_IN_SPACE;
    expect(spec).toEqual({
      kind: "pokemon",
      species: ErSpeciesId.SOLROCK_SYSTEM as unknown as SpeciesId,
    });

    const game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.SQUIRTLE);

    const solrockId = ErSpeciesId.SOLROCK_SYSTEM as unknown as SpeciesId;
    grantErAchievementReward("BREEDERS_IN_SPACE");
    const dexAfter = game.scene.gameData.dexData[solrockId]?.caughtAttr ?? 0n;
    expect(dexAfter).not.toBe(0n);
  });

  it("Discord 5.5: reported Redux evolution chain (Dewpider Redux -> Araquanid Redux -> Frostula) matches ER evolution data", () => {
    const dewpiderReduxId = ER_ID_MAP.species[2636] as SpeciesId;
    const araquanidReduxId = ER_ID_MAP.species[2637] as SpeciesId;
    const frostulaId = ER_ID_MAP.species[1076] as SpeciesId;
    const excadrillReduxId = ER_ID_MAP.species[2281] as SpeciesId;

    expect(pokemonEvolutions[dewpiderReduxId]?.some(e => e.speciesId === araquanidReduxId)).toBe(true);
    expect(pokemonEvolutions[araquanidReduxId]?.some(e => e.speciesId === frostulaId)).toBe(true);
    // Excadrill Redux (ER 2281) is registered as a valid species
    expect(excadrillReduxId).toBeDefined();
  });
});
