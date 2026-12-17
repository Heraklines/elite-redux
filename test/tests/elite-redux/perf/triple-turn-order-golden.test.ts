// Golden for the speed-order / ability-source performance work: a fixed-seed triple battle with speed ties,
// mid-turn speed changes (Agility) and Trick Room. Turn order, messages, HP, stat stages and the RNG state
// must stay byte-identical across any caching or memoization of speed / ability lookups.
import { BattlerIndex } from "#enums/battler-index";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { MovePhase } from "#phases/move-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Triple battle turn order golden", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .seed("perf-golden-triple-1")
      .battleStyle("triple")
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.AGILITY, MoveId.TACKLE, MoveId.TRICK_ROOM, MoveId.GROWL])
      .enemyMoveset([MoveId.TACKLE, MoveId.AGILITY, MoveId.SCREECH, MoveId.HARDEN]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps move order, messages, HP, stat stages and RNG state identical", async () => {
    const order: string[] = [];
    // Passthrough spy: record who moves with what, then run the real start.
    const realStart = MovePhase.prototype.start;
    vi.spyOn(MovePhase.prototype, "start").mockImplementation(function (this: MovePhase) {
      order.push(`${this.pokemon.getBattlerIndex()}:${MoveId[this.move.moveId]}`);
      return realStart.call(this);
    });

    await game.classicMode.startBattle(SpeciesId.PIKACHU, SpeciesId.PIKACHU, SpeciesId.PIKACHU);
    expect(game.scene.getPlayerField()).toHaveLength(3);
    expect(game.scene.getEnemyField()).toHaveLength(3);
    game.textInterceptor.clearLogs();

    const plans: [MoveId, MoveId, MoveId][] = [
      [MoveId.AGILITY, MoveId.TACKLE, MoveId.GROWL],
      [MoveId.TACKLE, MoveId.TRICK_ROOM, MoveId.AGILITY],
      [MoveId.TACKLE, MoveId.TACKLE, MoveId.TACKLE],
      [MoveId.GROWL, MoveId.AGILITY, MoveId.TRICK_ROOM],
    ];
    const turns: string[][] = [];
    for (const plan of plans) {
      order.length = 0;
      plan.forEach((move, slot) => {
        const single = move === MoveId.TACKLE;
        game.move.select(move, slot, single ? BattlerIndex.ENEMY_2 : undefined);
      });
      await game.toNextTurn();
      turns.push([...order]);
    }

    const field = [...game.scene.getPlayerField(), ...game.scene.getEnemyField()].map(p => ({
      idx: p.getBattlerIndex(),
      hp: p.hp,
      stages: [...p.getStatStages()],
    }));
    const result = {
      turns,
      field,
      messages: game.textInterceptor.logs,
      rng: Phaser.Math.RND.state(),
    };
    expect(result).toMatchSnapshot();
  });
});
