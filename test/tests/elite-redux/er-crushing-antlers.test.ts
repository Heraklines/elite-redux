import { allAbilities, allMoves } from "#data/data-lists";
import { RapierFlagInjectionAbAttr } from "#data/elite-redux/abilities/barbaracle-mechanics";
import { ER_CRUSHING_ANTLERS_ABILITY_ID } from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

// Crushing Antlers is Hunter's Horn + Rapier: slicing moves count as horn moves, so Hunter's Horn boosts both.
describe("Crushing Antlers", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .criticalHits(false)
      .startingLevel(100)
      .ability(AbilityId.BALL_FETCH)
      .passiveAbility(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyLevel(100)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyPassiveAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.CELEBRATE);
  });

  it("boosts horn moves and slicing moves alike", async () => {
    await game.classicMode.startBattle(SpeciesId.MACHAMP);
    const user = game.field.getPlayerPokemon();
    const foe = game.field.getEnemyPokemon();
    const dmg = (move: MoveId) => foe.getAttackDamage({ source: user, move: allMoves[move], simulated: true }).damage;
    const base = { horn: dmg(MoveId.HORN_ATTACK), slash: dmg(MoveId.SLASH) };
    user.setTempAbility(allAbilities[ER_CRUSHING_ANTLERS_ABILITY_ID]);
    const horn = dmg(MoveId.HORN_ATTACK) / base.horn;
    const slash = dmg(MoveId.SLASH) / base.slash;
    expect(horn).toBeGreaterThan(1.15);
    expect(slash).toBeCloseTo(horn, 1);
  });

  it("carries Rapier's horn/slicing link, not Keen Edge", () => {
    const attrs = allAbilities[ER_CRUSHING_ANTLERS_ABILITY_ID].attrs;
    expect(attrs.some(a => a instanceof RapierFlagInjectionAbAttr)).toBe(true);
    expect(allAbilities[ER_CRUSHING_ANTLERS_ABILITY_ID].description).toBe("Hunter's Horn + Rapier.");
  });
});
