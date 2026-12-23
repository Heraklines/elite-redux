import { EncounterBattleAnim, encounterAnims } from "#data/battle-anims";
import { EncounterAnim } from "#enums/encounter-anims";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, describe, expect, it, vi } from "vitest";

describe("Encounter animations - not loaded", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  it("skips the animation and still runs the callback", async () => {
    const game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    encounterAnims.clear();
    const callback = vi.fn();
    const anim = new EncounterBattleAnim(EncounterAnim.MAGMA_BG, game.field.getPlayerPokemon());

    expect(() => anim.playWithoutTargets(0, 0, 1, undefined, callback)).not.toThrow();
    expect(callback).toHaveBeenCalledTimes(1);
  });
});
