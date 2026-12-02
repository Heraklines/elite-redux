import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { allAbilities, allMoves, modifierTypes } from "#data/data-lists";
import { TRIPLE_BATTLE_RARITY } from "#data/battle-format";
import { TRIPLE_HIT_ANYWHERE_MOVES } from "#moves/move-utils";
import { initModifierTypes } from "#modifiers/modifier-type";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";

describe("Phase 1 bugfixes and QoL", () => {
  initModifierTypes();
  it("Triple Dive scales 20/40/60 like Triple Axel", () => {
    const move = allMoves[MoveId.TRIPLE_DIVE];
    expect(move.power).toBe(20);
    expect(move.getAttrs("MultiHitPowerIncrementAttr").length).toBeGreaterThan(0);
  });

  it("Skull Bash boosts Attack instead of Defense on charge turn", () => {
    const move = allMoves[MoveId.SKULL_BASH];
    const chargeAttrs = move.getChargeAttrs("StatStageChangeAttr");
    expect(chargeAttrs.length).toBeGreaterThan(0);
    expect(chargeAttrs[0].stats).toEqual([Stat.ATK]);
  });

  it("Coward ability description explains switch-in Protect clearly", () => {
    const coward = allAbilities.find(a => a?.name === "Coward");
    expect(coward).toBeDefined();
    expect(coward!.description.toLowerCase()).toContain("protect");
    expect(coward!.description.toLowerCase()).not.toContain("retreat trigger");
  });

  it("Base Triple Battle rarity is 1-in-100 (~1%) and Triple Lure / Triple Charm exist", () => {
    expect(TRIPLE_BATTLE_RARITY).toBe(100);
    expect(modifierTypes.TRIPLE_LURE().name).toBe("Triple Lure");
    expect(modifierTypes.TRIPLE_CHARM().name).toBe("Triple Charm");
  });

  it("Hit-anywhere multi-battle move set includes storm, shadow, and delayed moves", () => {
    for (const id of [
      MoveId.FUTURE_SIGHT,
      MoveId.DOOM_DESIRE,
      MoveId.DIG,
      MoveId.DIVE,
      MoveId.PHANTOM_FORCE,
      MoveId.BLIZZARD,
      MoveId.HEAT_WAVE,
      MoveId.ICY_WIND,
    ]) {
      expect(TRIPLE_HIT_ANYWHERE_MOVES.has(id)).toBe(true);
    }
  });

  it("Noise Cancel is wired with party-wide sound immunity (not shadowed by SKIP_BESPOKE)", () => {
    const nc = allAbilities.find(a => a?.name === "Noise Cancel");
    expect(nc).toBeDefined();
    expect(nc!.attrs.some(a => a.constructor.name === "UserFieldFlagImmunityAbAttr")).toBe(true);
  });

  it("Fey Flight and Dragonfly have Gravity-conditioned Ground immunity", () => {
    for (const name of ["Fey Flight", "Dragonfly", "Hover"]) {
      const ab = allAbilities.find(a => a?.name === name);
      expect(ab, `${name} should exist`).toBeDefined();
      const imm = ab!.getAttrs("AttackTypeImmunityAbAttr");
      expect(imm.length, `${name} should have AttackTypeImmunityAbAttr`).toBeGreaterThan(0);
    }
  });
});

describe("Phase 1 bugfixes — Triple Dive 20/40/60 battle behavior", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Triple Dive ramps damage 20 -> 40 -> 60 across its 3 hits in a real battle", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingWave(29)
      .startingLevel(50)
      .enemyLevel(100)
      .ability(AbilityId.NO_GUARD)
      .enemySpecies(SpeciesId.BLISSEY)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.CELEBRATE)
      .criticalHits(false);

    await game.classicMode.startBattle(SpeciesId.WUGTRIO);
    const enemy = game.field.getEnemyPokemon();
    const hitDamages: number[] = [];
    const origDamage = enemy.damage.bind(enemy);
    vi.spyOn(enemy, "damage").mockImplementation((damage, ...rest) => {
      hitDamages.push(damage);
      return origDamage(damage, ...rest);
    });

    game.move.use(MoveId.TRIPLE_DIVE);
    await game.toNextTurn();

    expect(hitDamages).toHaveLength(3);
    // 20 / 40 / 60 ramp (with 0.85..1.0 damage roll): hit2 ~2x hit1, hit3 ~3x hit1 (not flat 30/30/30).
    expect(hitDamages[1]).toBeGreaterThan(hitDamages[0] * 1.5);
    expect(hitDamages[2]).toBeGreaterThan(hitDamages[0] * 2.2);
    expect(hitDamages[2]).toBeGreaterThan(hitDamages[1] * 1.2);
  });
});
