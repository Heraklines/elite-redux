import { ABILITY_STUDIO_RUNTIME_CAPABILITIES } from "#data/elite-redux/ability-studio/runtime-capabilities";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagType } from "#enums/arena-tag-type";
import { MoveId } from "#enums/move-id";
import { MoveResult } from "#enums/move-result";
import { MoveUseMode } from "#enums/move-use-mode";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Moves - blocked moves really fail", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .moveset([MoveId.SPORE, MoveId.TACKLE, MoveId.HIGH_JUMP_KICK])
      .ability(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .startingLevel(100)
      .enemyLevel(20);
  });

  it.each([
    { name: "Sleeping In", move: MoveId.SPORE, capability: "SLEEPING_IN_REPEAT_BLOCK" as const },
    { name: "burn fatigue", move: MoveId.TACKLE, capability: "BURN_FATIGUE_ACTION_FAILURE" as const },
    { name: "Gravity", move: MoveId.HIGH_JUMP_KICK, capability: undefined },
  ])("$name stops the move without spending PP", async ({ move, capability }) => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const user = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    if (capability) {
      vi.spyOn(user, "hasAbilityStudioCapability").mockImplementation(
        value => value === ABILITY_STUDIO_RUNTIME_CAPABILITIES[capability],
      );
    }

    game.move.select(move);
    // The command menu refuses a move Gravity bans, so apply each block once the move is already chosen.
    await game.phaseInterceptor.to("MovePhase", false);
    if (move === MoveId.SPORE) {
      user.pushMoveHistory({ move, targets: [enemy.getBattlerIndex()], useMode: MoveUseMode.NORMAL });
    } else if (move === MoveId.TACKLE) {
      user.doSetStatus(StatusEffect.BURN);
      vi.spyOn(user, "randBattleSeedInt").mockReturnValue(0);
    } else {
      game.scene.arena.addTag(ArenaTagType.GRAVITY, 5, MoveId.GRAVITY, user.id);
    }
    const queueMessage = vi.spyOn(game.scene.phaseManager, "queueMessage");
    // Magikarp outspeeds, so this is its move; stopping here also skips the headless burn animation.
    await game.phaseInterceptor.to("MoveEndPhase");

    expect(user.getLastXMoves()[0]?.result).toBe(MoveResult.FAIL);
    expect(user.getMoveset().find(m => m.moveId === move)!.ppUsed).toBe(0);
    expect(enemy.hp).toBe(enemy.getMaxHp());
    expect(enemy.status?.effect).toBeUndefined();
    expect(queueMessage.mock.calls.filter(([text]) => /failed|fatigue|gravity/i.test(String(text)))).toHaveLength(1);
  });
});
