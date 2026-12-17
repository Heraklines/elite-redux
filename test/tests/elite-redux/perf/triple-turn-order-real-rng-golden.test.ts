// Golden for the speed-order / ability-source performance work, with the REAL battle RNG. The test framework
// forces max rolls on randBattleSeedInt, which hides an extra or missing battle roll; here every roll goes
// through the battle's seeded generator and is traced. Three seeds, triple battle, speed ties, Agility, Trick
// Room and paralysis. Snapshot made on the base commit; any change in order, rolls, speeds or text fails.
import { BattlerIndex } from "#enums/battler-index";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { MovePhase } from "#phases/move-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const SEEDS = ["perf-real-iris-123", "perf-real-orange-456", "perf-real-zephyr-789"];

describe("Triple battle turn order golden (real battle RNG)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(SEEDS)("seed %s keeps order, battle rolls, speeds, messages and HP identical", async seed => {
    game = new GameManager(phaserGame);
    game.override
      .seed(seed)
      .battleStyle("triple")
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.AGILITY, MoveId.TACKLE, MoveId.TRICK_ROOM, MoveId.THUNDER_WAVE])
      .enemyMoveset([MoveId.TACKLE, MoveId.AGILITY, MoveId.SCREECH, MoveId.HARDEN]);

    // Real battle RNG instead of the framework's max-roll stub, with a trace of every call.
    const rolls: [number, number, number][] = [];
    const order: string[] = [];
    const realStart = MovePhase.prototype.start;
    vi.spyOn(MovePhase.prototype, "start").mockImplementation(function (this: MovePhase) {
      order.push(`${this.pokemon.getBattlerIndex()}:${MoveId[this.move.moveId]}`);
      return realStart.call(this);
    });

    await game.classicMode.startBattle(SpeciesId.PIKACHU, SpeciesId.RAICHU, SpeciesId.PICHU);
    // The seed override alone leaves the battle's own seed the same across seeds; pin it so each seed differs.
    game.scene.currentBattle.battleSeed = seed;
    game.scene.randBattleSeedInt = (range: number, min = 0) => {
      const out = game.scene.currentBattle.randSeedInt(range, min);
      rolls.push([range, min, out]);
      return out;
    };
    game.textInterceptor.clearLogs();

    const plans: [MoveId, MoveId, MoveId][] = [
      [MoveId.AGILITY, MoveId.TACKLE, MoveId.THUNDER_WAVE],
      [MoveId.TACKLE, MoveId.TRICK_ROOM, MoveId.AGILITY],
      [MoveId.TACKLE, MoveId.TACKLE, MoveId.TACKLE],
      [MoveId.THUNDER_WAVE, MoveId.AGILITY, MoveId.TRICK_ROOM],
    ];
    const field = () => [...game.scene.getPlayerField(), ...game.scene.getEnemyField()];
    const turns: { order: string[]; speeds: number[]; rolls: number }[] = [];
    for (const plan of plans) {
      order.length = 0;
      const rollsBefore = rolls.length;
      const speeds = field().map(p => (p.isActive() ? p.getEffectiveStat(Stat.SPD) : -1));
      plan.forEach((move, slot) => {
        const target = move === MoveId.TACKLE || move === MoveId.THUNDER_WAVE ? BattlerIndex.ENEMY_2 : undefined;
        game.move.select(move, slot, target);
      });
      await game.toNextTurn();
      turns.push({ order: [...order], speeds, rolls: rolls.length - rollsBefore });
    }

    const result = {
      turns,
      rolls,
      field: field().map(p => ({
        idx: p.getBattlerIndex(),
        hp: p.hp,
        status: p.status?.effect ?? 0,
        stages: [...p.getStatStages()],
      })),
      messages: game.textInterceptor.logs,
      battleRng: game.scene.currentBattle.captureDeterministicRngState(),
      rng: Phaser.Math.RND.state(),
    };
    expect(result).toMatchSnapshot();
  });
});
