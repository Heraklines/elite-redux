import { MoveChargeAnim } from "#data/battle-anims";
import { getMoodyCoordinatorSpectralPower } from "#data/elite-redux/moody/moody-coordinator-combat-state";
import { AbilityId } from "#enums/ability-id";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { WeatherType } from "#enums/weather-type";
import { MoodyCoordinatorEchoPhase } from "#phases/moody-coordinator-echo-phase";
import { MovePhase } from "#phases/move-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Moves - Moody echo power", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .moveset([MoveId.SPLASH, MoveId.TACKLE, MoveId.SOLAR_BEAM, MoveId.FLY])
      .ability(AbilityId.BALL_FETCH)
      .startingLevel(100)
      .enemyLevel(100)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .criticalHits(false);
  });

  /** Queue echoes of `move` ahead of the player's Splash and record the multiplier behind each hit. */
  async function playEchoTurn(move: MoveId, powers: number[]): Promise<number[]> {
    const user = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const used: number[] = [];
    const real = enemy.getAttackDamage.bind(enemy);
    vi.spyOn(enemy, "getAttackDamage").mockImplementation(params => {
      if (!params.simulated) {
        used.push(getMoodyCoordinatorSpectralPower(user.id));
      }
      return real(params);
    });
    game.move.select(MoveId.SPLASH);
    await game.phaseInterceptor.to("MovePhase", false);
    for (const power of powers) {
      game.scene.phaseManager.unshiftPhase(new MoodyCoordinatorEchoPhase(user.id, move, [enemy.id], power));
    }
    await game.toEndOfTurn();
    return used;
  }

  it("gives each queued echo its own power and leaves later moves at full damage", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const user = game.field.getPlayerPokemon();

    const used = await playEchoTurn(MoveId.TACKLE, [0.5, 0.25]);
    // The third hit is the player's own Splash (a damaging move in ER), at full power.
    expect([...used].sort()).toEqual([0.25, 0.5, 1]);
    expect(user.getMoveHistory().map(entry => entry.move)).not.toContain(MoveId.TACKLE);

    await game.toNextTurn();
    used.length = 0;
    game.move.select(MoveId.TACKLE);
    await game.toEndOfTurn();
    expect(used).toEqual([1]);
  });

  it("keeps the power on a charge move that fires at once", async () => {
    game.override.weather(WeatherType.SUNNY);
    // The charge animation cannot run headless.
    vi.spyOn(MoveChargeAnim.prototype, "play").mockImplementation((_onSubstitute, callback) => callback?.());
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);

    expect([...(await playEchoTurn(MoveId.SOLAR_BEAM, [0.5]))].sort()).toEqual([0.5, 1]);
  });

  /** Queue echoes right after the player's own move of this turn, as the coordinator does. */
  function echoAfterOwnMove(echoed: MoveId) {
    const user = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    let queued = false;
    const end = MovePhase.prototype.end;
    vi.spyOn(MovePhase.prototype, "end").mockImplementation(function (this: MovePhase) {
      if (!queued && this.pokemon === user) {
        queued = true;
        game.scene.phaseManager.unshiftPhase(new MoodyCoordinatorEchoPhase(user.id, echoed, [enemy.id], 0.5));
      }
      end.call(this);
    });
    const used: number[] = [];
    const real = enemy.getAttackDamage.bind(enemy);
    vi.spyOn(enemy, "getAttackDamage").mockImplementation(params => {
      if (!params.simulated) {
        used.push(getMoodyCoordinatorSpectralPower(user.id));
      }
      return real(params);
    });
    return { user, used };
  }

  it("fires an echoed charge move at once, without a charge turn of its own", async () => {
    vi.spyOn(MoveChargeAnim.prototype, "play").mockImplementation((_onSubstitute, callback) => callback?.());
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const { user, used } = echoAfterOwnMove(MoveId.SOLAR_BEAM);

    game.move.select(MoveId.SPLASH);
    await game.toEndOfTurn();

    expect([...used].sort()).toEqual([0.5, 1]);
    expect(user.getTag(BattlerTagType.CHARGING)).toBeUndefined();
    expect(user.getMoveQueue()).toHaveLength(0);
    expect(user.getMoveHistory().map(entry => entry.move)).not.toContain(MoveId.SOLAR_BEAM);
  });

  it("leaves a Pokemon that is flying in the air", async () => {
    vi.spyOn(MoveChargeAnim.prototype, "play").mockImplementation((_onSubstitute, callback) => callback?.());
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const { user, used } = echoAfterOwnMove(MoveId.TACKLE);

    game.move.select(MoveId.FLY);
    await game.toEndOfTurn();
    expect(used).toEqual([0.5]);
    expect(user.getTag(BattlerTagType.FLYING)).toBeDefined();

    used.length = 0;
    await game.toEndOfTurn();
    expect(used).toEqual([1]);
    expect(user.getTag(BattlerTagType.FLYING)).toBeUndefined();
  });

  it.each([
    ["the same charge move", MoveId.SOLAR_BEAM],
    ["another move", MoveId.TACKLE],
  ])("leaves the Pokemon's own charged move to release at full power after an echo of %s", async (_name, echoed) => {
    vi.spyOn(MoveChargeAnim.prototype, "play").mockImplementation((_onSubstitute, callback) => callback?.());
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const { user, used } = echoAfterOwnMove(echoed);

    game.move.select(MoveId.SOLAR_BEAM);
    await game.toEndOfTurn();
    expect(used).toEqual([0.5]);
    expect(user.getTag(BattlerTagType.CHARGING)).toBeDefined();
    expect(user.getMoveQueue().map(queued => queued.move)).toEqual([MoveId.SOLAR_BEAM]);

    used.length = 0;
    await game.toEndOfTurn();
    expect(used).toEqual([1]);
    expect(user.getTag(BattlerTagType.CHARGING)).toBeUndefined();
  });
});
