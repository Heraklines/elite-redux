import { AddSecondStrikeAbAttr } from "#abilities/ab-attrs";
import { CrosscutSecondStrikeAbAttr } from "#data/elite-redux/abilities/crosscut";
import { HitMultiplierAbAttr } from "#data/elite-redux/archetypes/hit-multiplier";
import { PartyCountMultiHitAbAttr } from "#data/elite-redux/archetypes/party-count-multi-hit";
import { BattleType } from "#enums/battle-type";
import { Challenges } from "#enums/challenges";
import { SpeciesId } from "#enums/species-id";
import { TrainerType } from "#enums/trainer-type";
import { TrainerVariant } from "#enums/trainer-variant";
import { Trainer } from "#field/trainer";
import { installAuthoredTeam } from "#system/llm-director/install-authored-team";
import { GameManager } from "#test/framework/game-manager";
import { trainerConfigs } from "#trainers/trainer-config";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("ER - TrainerPartyTemplate isolation & AddSecondStrikeAbAttr flyouts", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
    });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
  });

  it("installAuthoredTeam shadows getPartyTemplate per instance without mutating shared trainerConfigs", () => {
    const sharedConfig = trainerConfigs[TrainerType.YOUNGSTER];
    const origTemplateFunc = sharedConfig.partyTemplateFunc;
    const trainerA = new Trainer(TrainerType.YOUNGSTER, TrainerVariant.DEFAULT, 0);
    const origSize = trainerA.getPartyTemplate().size;

    const fakeBattle = {
      battleType: BattleType.TRAINER,
      trainer: trainerA,
      enemyLevels: [5, 5, 5],
    } as any;

    const err = installAuthoredTeam(fakeBattle, [
      { speciesId: SpeciesId.PIKACHU, level: 5 },
      { speciesId: SpeciesId.EEVEE, level: 5 },
      { speciesId: SpeciesId.MEOWTH, level: 5 },
    ]);

    expect(err).toBeNull();
    expect(trainerA.getPartyTemplate().size).toBe(3);
    // Shared config must remain untouched for subsequent trainers of the same type.
    expect(sharedConfig.partyTemplateFunc).toBe(origTemplateFunc);
    const trainerB = new Trainer(TrainerType.YOUNGSTER, TrainerVariant.DEFAULT, 0);
    expect(trainerB.getPartyTemplate().size).toBe(origSize);
  });

  it("forced-double trainer bumps instance party template to 2 without mutating shared template for later singles", () => {
    // Pick a TrainerType with a size-1 party template at index 0
    const singleType = (Object.keys(trainerConfigs) as unknown as TrainerType[]).find(
      t => trainerConfigs[t]?.partyTemplates?.[0]?.size === 1 && !trainerConfigs[t].partyTemplateFunc,
    );
    expect(singleType).toBeDefined();

    const hasChallengeSpy = vi
      .spyOn(game.scene.gameMode, "hasChallenge")
      .mockImplementation(c => c === Challenges.DOUBLES_ONLY);

    const doubleTrainer = new Trainer(singleType!, TrainerVariant.DEFAULT, 0);
    const levels = doubleTrainer.getPartyLevels(5);
    expect(levels).toHaveLength(2);
    // Instance getter caches the bumped template so ER roster selection sees size 2.
    expect(doubleTrainer.getPartyTemplate().size).toBe(2);

    hasChallengeSpy.mockRestore();

    // A later single-battle trainer of the same type must still see size 1.
    const singleTrainer = new Trainer(singleType!, TrainerVariant.DEFAULT, 0);
    expect(singleTrainer.getPartyTemplate().size).toBe(1);
    expect(singleTrainer.getPartyLevels(5)).toHaveLength(1);
  });

  it("keeps vanilla AddSecondStrikeAbAttr silent while ER multi-hit subclasses retain showAbility=true", () => {
    expect(new AddSecondStrikeAbAttr().showAbility).toBe(false);
    expect(new HitMultiplierAbAttr({ extraStrikes: 1 }).showAbility).toBe(true);
    expect(new CrosscutSecondStrikeAbAttr().showAbility).toBe(true);
    expect(new PartyCountMultiHitAbAttr().showAbility).toBe(true);
  });
});
