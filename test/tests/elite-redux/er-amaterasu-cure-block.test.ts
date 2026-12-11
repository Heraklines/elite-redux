import { getPokemonNameWithAffix } from "#app/messages";
import { getStatusEffectHealText } from "#data/status-effect";
import { AbilityId } from "#enums/ability-id";
import { BerryType } from "#enums/berry-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const AMATERASU = 6106 as AbilityId;

// An Amaterasu burn cannot be cured, so nothing may announce a cure or spend a berry on one.
describe("Amaterasu - uncurable burn shows no cure", () => {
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
      .weather(WeatherType.RAIN)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.HYDRATION)
      .enemyPassiveAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.CELEBRATE)
      .enemyHeldItems([{ name: "BERRY", type: BerryType.LUM, count: 1 }]);
  });

  async function burnFoe(ability: AbilityId) {
    game.override.ability(ability).passiveAbility(AbilityId.BALL_FETCH);
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const foe = game.field.getEnemyPokemon();
    game.move.use(MoveId.WILL_O_WISP);
    await game.move.forceHit();
    await game.toEndOfTurn();
    return foe;
  }

  it("keeps the burn, keeps the Lum Berry and prints no heal message", async () => {
    const foe = await burnFoe(AMATERASU);
    expect(foe.status?.effect).toBe(StatusEffect.BURN);
    expect(foe.getHeldItems().length).toBe(1);
    expect(game.textInterceptor.logs).not.toContain(
      getStatusEffectHealText(StatusEffect.BURN, getPokemonNameWithAffix(foe)),
    );
  });

  it("control: an ordinary burn is cured with a message", async () => {
    const foe = await burnFoe(AbilityId.BALL_FETCH);
    expect(foe.status?.effect).toBeUndefined();
    expect(game.textInterceptor.logs).toContain(
      getStatusEffectHealText(StatusEffect.BURN, getPokemonNameWithAffix(foe)),
    );
  });
});
