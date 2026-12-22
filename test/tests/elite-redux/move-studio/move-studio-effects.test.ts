import { initCustomMoves } from "#data/elite-redux/move-studio/init-custom-moves";
import { applyMoveAuraToSide, getActiveMoveAuras } from "#data/elite-redux/move-studio/move-aura-hook";
import type { CustomMoveBlueprintV1 } from "#data/elite-redux/move-studio/move-blueprint";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const EXO_RAILGUN = 7002 as MoveId;
const BOOSTED = [Stat.ATK, Stat.DEF, Stat.SPATK, Stat.SPDEF, Stat.SPD] as const;

describe("Move Studio knockout, crit and follow-up effects", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });


  beforeEach(() => {
    game = new GameManager(phaserGame);
    initCustomMoves();
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .passiveAbility(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyPassiveAbility(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.BLISSEY)
      .enemyMoveset(MoveId.SPLASH)
      .startingLevel(100);
  });

  it("raises five stats by one on a knockout", async () => {
    game.override.enemyLevel(1);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();

    game.move.use(EXO_RAILGUN);
    await game.phaseInterceptor.to("BattleEndPhase");

    expect(BOOSTED.map(s => player.getStatStage(s))).toEqual([1, 1, 1, 1, 1]);
  });

  it("gives nothing for a hit that does not knock out", async () => {
    game.override.enemyLevel(200);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();

    game.move.use(EXO_RAILGUN);
    await game.toEndOfTurn();

    expect(BOOSTED.map(s => player.getStatStage(s))).toEqual([0, 0, 0, 0, 0]);
  });

  it("fires a crit hook on a crit, and a self-referencing follow-up once", async () => {
    initCustomMoves({
      crit_echo: {
        version: 1,
        id: 7099,
        slug: "crit_echo",
        name: "Crit Echo",
        description: "Test move.",
        mode: "custom",
        moveClass: "AttackMove",
        type: "NORMAL",
        category: "PHYSICAL",
        power: 10,
        accuracy: 100,
        pp: 10,
        priority: 0,
        chance: -1,
        target: "NEAR_OTHER",
        flags: [],
        nativeBlocks: [
          { block: "move.always-crit" },
          { block: "move.echo-followup", params: { moveId: 7099, chance: 100 } },
        ],
        abilityHooks: [
          {
            moment: "move.on-crit",
            do: [{ block: "effect.stat-stages", params: { pick: "all", stages: 1, stats: "Attack", target: "me" } }],
          },
        ],
      } satisfies CustomMoveBlueprintV1,
    });
    game.override.enemyLevel(200);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();

    game.move.use(7099 as MoveId);
    await game.toEndOfTurn();

    // The move and its one follow-up each crit once.
    expect(player.getStatStage(Stat.ATK)).toBe(2);
  });

  it("drops side and field auras on reset", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.field.getPlayerPokemon();
    applyMoveAuraToSide("field", {
      name: "Leftover",
      target: "field",
      duration: "rest-of-battle",
      trigger: "on-hit",
      rules: [
        {
          key: "boost",
          when: { block: "calc.move-power" },
          do: [{ block: "effect.multiply-power", params: { multiplier: 1.5 } }],
          chance: 100,
        },
      ],
    });
    expect(getActiveMoveAuras(player)).toHaveLength(1);

    game.scene.reset();

    expect(getActiveMoveAuras(player)).toHaveLength(0);
  });
});
