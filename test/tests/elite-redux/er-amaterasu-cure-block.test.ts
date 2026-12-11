import { getPokemonNameWithAffix } from "#app/messages";
import { modifierTypes } from "#data/data-lists";
import { getStatusEffectHealText } from "#data/status-effect";
import { AbilityId } from "#enums/ability-id";
import { BattlerTagType } from "#enums/battler-tag-type";
import { BerryType } from "#enums/berry-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import { GameManager } from "#test/framework/game-manager";
import { PartyUiHandler } from "#ui/party-ui-handler";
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
  it("a cure that also clears confusion still clears it, and the burn stays", async () => {
    const foe = await burnFoe(AMATERASU);
    foe.addTag(BattlerTagType.CONFUSED, 3);
    foe.resetStatus(true, true, false, false);
    expect(foe.getTag(BattlerTagType.CONFUSED)).toBeUndefined();
    expect(foe.status?.effect).toBe(StatusEffect.BURN);
  });

  it("Rest cannot swap the burn for sleep", async () => {
    const foe = await burnFoe(AMATERASU);
    expect(foe.trySetStatus(StatusEffect.SLEEP, foe, 3, null, true)).toBe(false);
    expect(foe.status?.effect).toBe(StatusEffect.BURN);
  });

  it("Full Heal can't be picked for a Pokemon whose only status is the uncurable burn", async () => {
    const foe = await burnFoe(AMATERASU);
    const filter = modifierTypes.FULL_HEAL().selectFilter!;
    expect(filter(foe as never)).toBe(PartyUiHandler.NoEffectMessage);
    foe.addTag(BattlerTagType.CONFUSED, 3);
    expect(filter(foe as never)).toBeNull();
  });
});
