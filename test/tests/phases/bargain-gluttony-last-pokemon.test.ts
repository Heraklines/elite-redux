import { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { TheBargainPhase } from "#phases/the-bargain-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Phases - Bargain Gluttony", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  /** The party filter Gluttony hands to the party screen: null accepts, a string refuses. */
  async function gluttonyFilter(): Promise<(pokemon: PlayerPokemon) => string | null> {
    let filter: ((pokemon: PlayerPokemon) => string | null) | undefined;
    const phase = new TheBargainPhase() as unknown as {
      pickPokemon: (f?: (pokemon: PlayerPokemon) => string | null) => Promise<null>;
      applySin: (key: string) => Promise<boolean>;
    };
    phase.pickPokemon = f => {
      filter = f;
      return Promise.resolve(null);
    };
    await phase.applySin("gluttony");
    return filter!;
  }

  it("refuses the only Pokemon that can still battle", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP, SpeciesId.FEEBAS);
    const [healthy, other] = game.scene.getPlayerParty();
    const filter = await gluttonyFilter();

    expect(filter(healthy)).toBeNull();
    expect(filter(other)).toBeNull();

    other.hp = 0;
    expect(filter(healthy)).not.toBeNull();
    expect(filter(other)).toBeNull();
  });
});
