import { AddSecondStrikeAbAttr, ForceSwitchOutHelper } from "#abilities/ab-attrs";
import { speciesEggMoves } from "#balance/moves/egg-moves";
import { setBypassLoginForTesting } from "#constants/app-constants";
import { CrosscutSecondStrikeAbAttr } from "#data/elite-redux/abilities/crosscut";
import { HitMultiplierAbAttr } from "#data/elite-redux/archetypes/hit-multiplier";
import { ErMultiHeadedAbAttr } from "#data/elite-redux/archetypes/multi-headed";
import { PartyCountMultiHitAbAttr } from "#data/elite-redux/archetypes/party-count-multi-hit";
import {
  applyErFakemonPitchEggMoves,
  ER_FAKEMON_PITCH_SPECIES,
} from "#data/elite-redux/er-fakemon-pitch-species";
import { getErDifficulty, setErDifficulty } from "#data/elite-redux/er-run-difficulty";
import { getErTrainerForTrainer } from "#data/elite-redux/er-trainer-runtime-hook";
import { ER_TRAINER_REGISTRY } from "#data/elite-redux/init-elite-redux-trainers";
import { BattleType } from "#enums/battle-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { Challenges } from "#enums/challenges";
import { MoveId } from "#enums/move-id";
import { PartyMemberStrength } from "#enums/party-member-strength";
import { SpeciesId } from "#enums/species-id";
import { SwitchType } from "#enums/switch-type";
import { TrainerType } from "#enums/trainer-type";
import { TrainerVariant } from "#enums/trainer-variant";
import { Trainer } from "#field/trainer";
import { installAuthoredTeam } from "#system/llm-director/install-authored-team";
import { GameManager } from "#test/framework/game-manager";
import { trainerConfigs } from "#trainers/trainer-config";
import { TrainerPartyTemplate } from "#trainers/trainer-party-template";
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
    expect(new ErMultiHeadedAbAttr().showAbility).toBe(true);
    expect(new PartyCountMultiHitAbAttr().showAbility).toBe(true);
  });

  it("ForceSwitchOutHelper blocks switch-out when target is commanded", () => {
    const helper = new ForceSwitchOutHelper(SwitchType.FORCE_SWITCH);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    expect(helper.getSwitchOutCondition(player, enemy)).toBe(true);
    vi.spyOn(player, "getTag").mockImplementation(t => (t === BattlerTagType.COMMANDED ? ({} as any) : undefined));
    expect(helper.getSwitchOutCondition(player, enemy)).toBe(false);
  });

  it("applyErFakemonPitchEggMoves preserves explicit editor egg moves instead of overwriting them", () => {
    const pitchWithSource = ER_FAKEMON_PITCH_SPECIES.find(d => d.eggMoveSource !== undefined);
    expect(pitchWithSource).toBeDefined();
    const table = speciesEggMoves as Record<number, MoveId[]>;
    const prev = table[pitchWithSource!.id];
    const sentinel: MoveId[] = [MoveId.TACKLE, MoveId.CELEBRATE, MoveId.HARDEN, MoveId.PROTECT];
    table[pitchWithSource!.id] = sentinel;
    try {
      applyErFakemonPitchEggMoves();
      expect(table[pitchWithSource!.id]).toBe(sentinel);
    } finally {
      if (prev === undefined) {
        delete table[pitchWithSource!.id];
      } else {
        table[pitchWithSource!.id] = prev;
      }
    }
  });

  it("guest GameData.getSession returns undefined for an empty slot without contacting cloud CAS", async () => {
    const gd = game.scene.gameData;
    const readCasSpy = vi.spyOn(gd as any, "readCoopCas");
    setBypassLoginForTesting(true);
    localStorage.clear();
    try {
      const result = await gd.getSession(4);
      expect(result).toBeUndefined();
      expect(readCasSpy).not.toHaveBeenCalled();
    } finally {
      setBypassLoginForTesting(null);
    }
  });

  it("getErTrainerForTrainer respects forced-double effective size (enemyLevels.length >= 2)", () => {
    const prevDiff = getErDifficulty();
    setErDifficulty("elite");
    try {
      // Pick a TrainerType that has registered ER rosters with >= 2 mons, then give
      // this trainer a size-1 template while enemyLevels.length is 2 (forced double).
      const erEntry = ER_TRAINER_REGISTRY.find(
        e => trainerConfigs[e.trainerType as TrainerType] != null && e.party.length >= 2,
      );
      expect(erEntry).toBeDefined();
      const trainer = new Trainer(erEntry!.trainerType as TrainerType, TrainerVariant.DEFAULT, 0);
      trainer.getPartyTemplate = () => new TrainerPartyTemplate(1, PartyMemberStrength.AVERAGE);
      game.scene.currentBattle.enemyLevels = [10, 10];

      const picked = getErTrainerForTrainer(trainer);
      expect(picked).not.toBeNull();
      const maxRosterLen = Math.max(
        picked!.party.length,
        picked!.insaneParty?.length ?? 0,
        picked!.hellParty?.length ?? 0,
      );
      expect(maxRosterLen).toBeGreaterThanOrEqual(2);
    } finally {
      setErDifficulty(prevDiff);
    }
  });
});
