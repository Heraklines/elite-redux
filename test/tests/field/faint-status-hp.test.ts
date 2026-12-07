import { Status } from "#data/status-effect";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { GameManager } from "#test/framework/game-manager";
import { beforeAll, beforeEach, describe, expect, test } from "vitest";

describe("Pokemon - FAINT status never sits on a living mon", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.battleStyle("single");
  });

  test("writing hp above 0 clears a leftover FAINT status, hp 0 keeps it", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const mon = game.field.getPlayerPokemon();

    mon.hp = 0;
    mon.status = new Status(StatusEffect.FAINT);
    expect(mon.isFainted(true)).toBe(true);

    mon.hp = 1;
    expect(mon.status).toBeNull();
    expect(mon.isFainted()).toBe(false);
  });

  test("other statuses survive an hp write", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const mon = game.field.getPlayerPokemon();
    mon.status = new Status(StatusEffect.BURN);
    mon.hp = mon.getMaxHp() - 1;
    expect(mon.status?.effect).toBe(StatusEffect.BURN);
  });
});
