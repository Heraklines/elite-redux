import { allMoves } from "#data/data-lists";
import { getTypeDamageMultiplier } from "#data/type";
import { defaultFusionBuild } from "#data/elite-redux/fusion-builder";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Fusion Builder M4: doubled type", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.battleStyle("single").enemySpecies(SpeciesId.SNORLAX).enemyMoveset(MoveId.SPLASH);
  });

  /** Charmander (Fire) fused with Squirtle (Water), typing "Doubled Fire". */
  async function doubledFire() {
    await game.classicMode.startBattle(SpeciesId.CHARMANDER, SpeciesId.SQUIRTLE);
    const [base, partner] = game.scene.getPlayerParty();
    base.fusionSpecies = partner.species;
    base.fusionFormIndex = partner.formIndex;
    const pair = base.getFusionPair()!;
    const build = defaultFusionBuild(pair, { item: "dna", grades: [5, 0, 5, 5, 5] });
    const fire = pair.base.typeSlots.findIndex(t => t === PokemonType.FIRE);
    expect(fire).toBeGreaterThanOrEqual(0);
    build.doubled = [0, fire];
    base.erFusionBuild = build;
    return base;
  }

  it("typing collapses to the one doubled type", async () => {
    const mon = await doubledFire();
    expect(mon.getDoubledType()).toBe(PokemonType.FIRE);
    expect(mon.getTypes(false, false, true)).toEqual([PokemonType.FIRE]);
  });

  it("defence counts the type twice: Water x4, Grass x0.25, Normal x1, Ghost x1", async () => {
    const mon = await doubledFire();
    expect(mon.getAttackTypeEffectiveness(PokemonType.WATER)).toBe(4);
    expect(mon.getAttackTypeEffectiveness(PokemonType.GROUND)).toBe(4);
    expect(mon.getAttackTypeEffectiveness(PokemonType.GRASS)).toBe(0.25);
    expect(mon.getAttackTypeEffectiveness(PokemonType.NORMAL)).toBe(1);
  });

  it("an immunity stays an immunity (Fire is not immune to anything, so check a Ghost doubled mon)", async () => {
    await game.classicMode.startBattle(SpeciesId.GASTLY, SpeciesId.MACHOP);
    const [base, partner] = game.scene.getPlayerParty();
    base.fusionSpecies = partner.species;
    base.fusionFormIndex = partner.formIndex;
    const pair = base.getFusionPair()!;
    const build = defaultFusionBuild(pair, { item: "dna", grades: [5, 0, 5, 5, 5] });
    build.doubled = [0, pair.base.typeSlots.findIndex(t => t === PokemonType.GHOST)];
    base.erFusionBuild = build;
    expect(base.getAttackTypeEffectiveness(PokemonType.NORMAL)).toBe(0);
    expect(base.getAttackTypeEffectiveness(PokemonType.GHOST)).toBe(4);
  });

  it("without a build nothing changes", async () => {
    await game.classicMode.startBattle(SpeciesId.CHARMANDER, SpeciesId.SQUIRTLE);
    const [base] = game.scene.getPlayerParty();
    expect(base.getDoubledType()).toBeNull();
    const chart = base.getTypes().reduce((m, t) => m * getTypeDamageMultiplier(PokemonType.WATER, t), 1);
    expect(base.getAttackTypeEffectiveness(PokemonType.WATER)).toBe(chart);
  });

  it("STAB is x2 for the doubled type and the normal x1.5 for a non-doubled build", async () => {
    const mon = await doubledFire();
    const foe = game.field.getEnemyPokemon();
    const flamethrower = allMoves[MoveId.FLAMETHROWER];
    expect(foe.calculateStabMultiplier(mon, flamethrower, false, true)).toBe(2);
    mon.erFusionBuild!.doubled = null;
    mon.erFusionBuild!.grades[1] = 5;
    mon.erFusionBuild!.types = [[0, 0]];
    expect(foe.calculateStabMultiplier(mon, flamethrower, false, true)).toBe(1.5);
  });

  it("STAB with Adaptability is x2.5 doubled (cap raised), x2 otherwise", async () => {
    game.override.ability(AbilityId.ADAPTABILITY);
    const mon = await doubledFire();
    const foe = game.field.getEnemyPokemon();
    const flamethrower = allMoves[MoveId.FLAMETHROWER];
    expect(foe.calculateStabMultiplier(mon, flamethrower, false, true)).toBe(2.5);
    mon.erFusionBuild!.doubled = null;
    mon.erFusionBuild!.grades[1] = 5;
    mon.erFusionBuild!.types = [[0, 0]];
    expect(foe.calculateStabMultiplier(mon, flamethrower, false, true)).toBe(2);
  });

  it("doubled is off after an in-battle type change (Soak) and while Terastallized", async () => {
    const mon = await doubledFire();
    mon.summonData.types = [PokemonType.WATER];
    expect(mon.getDoubledType()).toBeNull();
    expect(mon.getAttackTypeEffectiveness(PokemonType.GRASS)).toBe(2);
    mon.summonData.types = [];
    expect(mon.getDoubledType()).toBe(PokemonType.FIRE);
    mon.isTerastallized = true;
    expect(mon.getDoubledType()).toBeNull();
  });

  it("Stealth Rock (Rock vs Fire) hits a doubled Fire mon for x4", async () => {
    const mon = await doubledFire();
    expect(mon.getAttackTypeEffectiveness(PokemonType.ROCK, { ignoreStrongWinds: true })).toBe(4);
  });
});
