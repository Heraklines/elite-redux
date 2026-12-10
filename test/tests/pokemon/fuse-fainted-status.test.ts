import { Status } from "#data/status-effect";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Pokemon - fuse with a fainted donor", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.battleStyle("single");
  });

  it("a living receiver does not inherit the FNT status of a fainted donor", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.GASTLY);
    const [receiver, donor] = game.scene.getPlayerParty();
    donor.hp = 0;
    donor.status = new Status(StatusEffect.FAINT);
    expect(donor.isFainted()).toBe(true);

    receiver.fuse(donor);

    expect(receiver.hp).toBeGreaterThan(0);
    expect(receiver.isFainted()).toBe(false);
    expect(receiver.status?.effect ?? StatusEffect.NONE).not.toBe(StatusEffect.FAINT);
  });
});
