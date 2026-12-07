import { TYPE_BOOST_ITEM_BOOST_PERCENT } from "#app/constants";
import { allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import { toDmgValue } from "#utils/common";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Abilities - Normalize", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
    });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    // ER scales wave 1..29 move power from 40% to 100% (er-run-pacing.ts:106);
    // start at wave 31 for full 100% power and use Celebrate as no-op (ER Splash deals damage).
    game.override
      .moveset([MoveId.TACKLE])
      .ability(AbilityId.NORMALIZE)
      .battleStyle("single")
      .startingWave(31)
      .criticalHits(false)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.LIMBER)
      .enemyMoveset(MoveId.CELEBRATE);
  });

  it("should boost the power of normal type moves by 10% in ER 2.65", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const powerSpy = vi.spyOn(allMoves[MoveId.TACKLE], "calculateBattlePower");

    game.move.select(MoveId.TACKLE);
    await game.phaseInterceptor.to("BerryPhase");
    // ER 2.65 Normalize (init-elite-redux-vanilla-rebalance.ts:1392-1398) uses 1.1x (not 1.2x).
    expect(powerSpy).toHaveLastReturnedWith(allMoves[MoveId.TACKLE].power * 1.1);
  });

  it("should boost variable power moves by 10% in ER 2.65", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const magikarp = game.field.getPlayerPokemon();
    magikarp.friendship = 255;

    const powerSpy = vi.spyOn(allMoves[MoveId.RETURN], "calculateBattlePower");

    game.move.use(MoveId.RETURN);
    await game.toEndOfTurn();
    expect(powerSpy).toHaveLastReturnedWith(102 * 1.1);
  });

  it("should not apply the old type boost item after changing a move's type", async () => {
    game.override
      .startingHeldItems([{ name: "ATTACK_TYPE_BOOSTER", count: 1, type: PokemonType.GRASS }])
      .moveset([MoveId.LEAFAGE]);

    const powerSpy = vi.spyOn(allMoves[MoveId.LEAFAGE], "calculateBattlePower");
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    game.move.select(MoveId.LEAFAGE);
    await game.phaseInterceptor.to("BerryPhase");

    // ER 2.65 Normalize checks base move.type === NORMAL for the 1.1x boost (Leafage is Grass -> 1.0x),
    // and Grass booster does not apply because MoveTypeChangeAbAttr converted Leafage to Normal.
    expect(powerSpy).toHaveLastReturnedWith(allMoves[MoveId.LEAFAGE].power);
  });

  it("should apply silk scarf's power boost after changing a move's type", async () => {
    game.override
      .startingHeldItems([{ name: "ATTACK_TYPE_BOOSTER", count: 1, type: PokemonType.NORMAL }])
      .moveset([MoveId.LEAFAGE]);

    const powerSpy = vi.spyOn(allMoves[MoveId.LEAFAGE], "calculateBattlePower");
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    game.move.select(MoveId.LEAFAGE);
    await game.phaseInterceptor.to("BerryPhase");

    // Silk Scarf (1.2x) applies after Normalize converts Leafage to Normal.
    expect(powerSpy).toHaveLastReturnedWith(
      toDmgValue(allMoves[MoveId.LEAFAGE].power * (1 + TYPE_BOOST_ITEM_BOOST_PERCENT / 100)),
    );
  });

  it.each([
    { moveName: "Revelation Dance", move: MoveId.REVELATION_DANCE },
    { moveName: "Judgement", move: MoveId.JUDGMENT, expected_ty: PokemonType.NORMAL },
    { moveName: "Terrain Pulse", move: MoveId.TERRAIN_PULSE },
    { moveName: "Weather Ball", move: MoveId.WEATHER_BALL },
    { moveName: "Multi Attack", move: MoveId.MULTI_ATTACK },
    { moveName: "Techno Blast", move: MoveId.TECHNO_BLAST },
    { moveName: "Hidden Power", move: MoveId.HIDDEN_POWER },
  ])("applies ER 2.65 1.1x Normalize boost to Normal-base $moveName", async ({ move }) => {
    game.override.moveset([move]);
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const powerSpy = vi.spyOn(allMoves[move], "calculateBattlePower");

    game.move.select(move);
    await game.phaseInterceptor.to("BerryPhase");
    expect(powerSpy).toHaveLastReturnedWith(allMoves[move].power * 1.1);
  });
});
