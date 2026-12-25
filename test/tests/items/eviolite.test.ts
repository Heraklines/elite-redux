import { pokemonEvolutions, SpeciesFormEvolution } from "#balance/pokemon-evolutions";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { EvolutionStatBoosterModifier, StatBoosterModifier } from "#modifiers/modifier";
import { GameManager } from "#test/framework/game-manager";
import { NumberHolder, randItem } from "#utils/common";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Items - Eviolite", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  beforeAll(() => {
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
    });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);

    game.override.battleStyle("single").startingHeldItems([{ name: "EVIOLITE" }]);
  });

  it("should provide 50% boost to DEF and SPDEF for unevolved, unfused pokemon", async () => {
    await game.classicMode.startBattle(SpeciesId.PICHU);

    const partyMember = game.field.getPlayerPokemon();

    vi.spyOn(partyMember, "getEffectiveStat").mockImplementation((stat, _opponent?, _move?, _isCritical?) => {
      const statValue = new NumberHolder(partyMember.getStat(stat, false));
      game.scene.applyModifiers(StatBoosterModifier, partyMember.isPlayer(), partyMember, stat, statValue);

      // Ignore other calculations for simplicity

      return Math.floor(statValue.value);
    });

    const defStat = partyMember.getStat(Stat.DEF, false);
    const spDefStat = partyMember.getStat(Stat.SPDEF, false);

    expect(partyMember.getEffectiveStat(Stat.DEF)).toBe(Math.floor(defStat * 1.5));
    expect(partyMember.getEffectiveStat(Stat.SPDEF)).toBe(Math.floor(spDefStat * 1.5));
  });

  it("should not provide a boost for fully evolved, unfused pokemon", async () => {
    await game.classicMode.startBattle(SpeciesId.RAICHU);

    const partyMember = game.field.getPlayerPokemon();

    vi.spyOn(partyMember, "getEffectiveStat").mockImplementation((stat, _opponent?, _move?, _isCritical?) => {
      const statValue = new NumberHolder(partyMember.getStat(stat, false));
      game.scene.applyModifiers(StatBoosterModifier, partyMember.isPlayer(), partyMember, stat, statValue);

      // Ignore other calculations for simplicity

      return Math.floor(statValue.value);
    });

    const defStat = partyMember.getStat(Stat.DEF, false);
    const spDefStat = partyMember.getStat(Stat.SPDEF, false);

    expect(partyMember.getEffectiveStat(Stat.DEF)).toBe(defStat);
    expect(partyMember.getEffectiveStat(Stat.SPDEF)).toBe(spDefStat);
  });

  it("should provide 50% boost to DEF and SPDEF for completely unevolved, fused pokemon", async () => {
    await game.classicMode.startBattle(SpeciesId.PICHU, SpeciesId.CLEFFA);

    const [partyMember, ally] = game.scene.getPlayerParty();

    // Fuse party members (taken from PlayerPokemon.fuse(...) function)
    partyMember.fusionSpecies = ally.species;
    partyMember.fusionFormIndex = ally.formIndex;
    partyMember.fusionAbilityIndex = ally.abilityIndex;
    partyMember.fusionShiny = ally.shiny;
    partyMember.fusionVariant = ally.variant;
    partyMember.fusionGender = ally.gender;
    partyMember.fusionLuck = ally.luck;

    vi.spyOn(partyMember, "getEffectiveStat").mockImplementation((stat, _opponent?, _move?, _isCritical?) => {
      const statValue = new NumberHolder(partyMember.getStat(stat, false));
      game.scene.applyModifiers(StatBoosterModifier, partyMember.isPlayer(), partyMember, stat, statValue);

      // Ignore other calculations for simplicity

      return Math.floor(statValue.value);
    });

    const defStat = partyMember.getStat(Stat.DEF, false);
    const spDefStat = partyMember.getStat(Stat.SPDEF, false);

    expect(partyMember.getEffectiveStat(Stat.DEF)).toBe(Math.floor(defStat * 1.5));
    expect(partyMember.getEffectiveStat(Stat.SPDEF)).toBe(Math.floor(spDefStat * 1.5));
  });

  it("should provide 25% boost to DEF and SPDEF for partially unevolved (base), fused pokemon", async () => {
    await game.classicMode.startBattle(SpeciesId.PICHU, SpeciesId.CLEFABLE);

    const [partyMember, ally] = game.scene.getPlayerParty();

    // Fuse party members (taken from PlayerPokemon.fuse(...) function)
    partyMember.fusionSpecies = ally.species;
    partyMember.fusionFormIndex = ally.formIndex;
    partyMember.fusionAbilityIndex = ally.abilityIndex;
    partyMember.fusionShiny = ally.shiny;
    partyMember.fusionVariant = ally.variant;
    partyMember.fusionGender = ally.gender;
    partyMember.fusionLuck = ally.luck;

    vi.spyOn(partyMember, "getEffectiveStat").mockImplementation((stat, _opponent?, _move?, _isCritical?) => {
      const statValue = new NumberHolder(partyMember.getStat(stat, false));
      game.scene.applyModifiers(StatBoosterModifier, partyMember.isPlayer(), partyMember, stat, statValue);

      // Ignore other calculations for simplicity

      return Math.floor(statValue.value);
    });

    const defStat = partyMember.getStat(Stat.DEF, false);
    const spDefStat = partyMember.getStat(Stat.SPDEF, false);

    expect(partyMember.getEffectiveStat(Stat.DEF)).toBe(Math.floor(defStat * 1.25));
    expect(partyMember.getEffectiveStat(Stat.SPDEF)).toBe(Math.floor(spDefStat * 1.25));
  });

  it("should provide 25% boost to DEF and SPDEF for partially unevolved (fusion), fused pokemon", async () => {
    await game.classicMode.startBattle(SpeciesId.RAICHU, SpeciesId.CLEFFA);

    const [partyMember, ally] = game.scene.getPlayerParty();

    // Fuse party members (taken from PlayerPokemon.fuse(...) function)
    partyMember.fusionSpecies = ally.species;
    partyMember.fusionFormIndex = ally.formIndex;
    partyMember.fusionAbilityIndex = ally.abilityIndex;
    partyMember.fusionShiny = ally.shiny;
    partyMember.fusionVariant = ally.variant;
    partyMember.fusionGender = ally.gender;
    partyMember.fusionLuck = ally.luck;

    vi.spyOn(partyMember, "getEffectiveStat").mockImplementation((stat, _opponent?, _move?, _isCritical?) => {
      const statValue = new NumberHolder(partyMember.getStat(stat, false));
      game.scene.applyModifiers(StatBoosterModifier, partyMember.isPlayer(), partyMember, stat, statValue);

      // Ignore other calculations for simplicity

      return Math.floor(statValue.value);
    });

    const defStat = partyMember.getStat(Stat.DEF, false);
    const spDefStat = partyMember.getStat(Stat.SPDEF, false);

    expect(partyMember.getEffectiveStat(Stat.DEF)).toBe(Math.floor(defStat * 1.25));
    expect(partyMember.getEffectiveStat(Stat.SPDEF)).toBe(Math.floor(spDefStat * 1.25));
  });

  it("should not provide a boost for fully evolved, fused pokemon", async () => {
    await game.classicMode.startBattle(SpeciesId.RAICHU, SpeciesId.CLEFABLE);

    const [partyMember, ally] = game.scene.getPlayerParty();

    // Fuse party members (taken from PlayerPokemon.fuse(...) function)
    partyMember.fusionSpecies = ally.species;
    partyMember.fusionFormIndex = ally.formIndex;
    partyMember.fusionAbilityIndex = ally.abilityIndex;
    partyMember.fusionShiny = ally.shiny;
    partyMember.fusionVariant = ally.variant;
    partyMember.fusionGender = ally.gender;
    partyMember.fusionLuck = ally.luck;

    vi.spyOn(partyMember, "getEffectiveStat").mockImplementation((stat, _opponent?, _move?, _isCritical?) => {
      const statValue = new NumberHolder(partyMember.getStat(stat, false));
      game.scene.applyModifiers(StatBoosterModifier, partyMember.isPlayer(), partyMember, stat, statValue);

      // Ignore other calculations for simplicity

      return Math.floor(statValue.value);
    });

    const defStat = partyMember.getStat(Stat.DEF, false);
    const spDefStat = partyMember.getStat(Stat.SPDEF, false);

    expect(partyMember.getEffectiveStat(Stat.DEF)).toBe(defStat);
    expect(partyMember.getEffectiveStat(Stat.SPDEF)).toBe(spDefStat);
  });

  it("should not provide a boost for Gigantamax Pokémon", async () => {
    game.override.starterForms({
      [SpeciesId.PIKACHU]: 8,
      [SpeciesId.EEVEE]: 2,
      [SpeciesId.DURALUDON]: 1,
      [SpeciesId.MEOWTH]: 1,
    });

    const gMaxablePokemon = [SpeciesId.PIKACHU, SpeciesId.EEVEE, SpeciesId.DURALUDON, SpeciesId.MEOWTH];

    await game.classicMode.startBattle(randItem(gMaxablePokemon));

    const partyMember = game.field.getPlayerPokemon();

    vi.spyOn(partyMember, "getEffectiveStat").mockImplementation((stat, _opponent?, _move?, _isCritical?) => {
      const statValue = new NumberHolder(partyMember.getStat(stat, false));
      game.scene.applyModifiers(StatBoosterModifier, partyMember.isPlayer(), partyMember, stat, statValue);

      // Ignore other calculations for simplicity

      return Math.floor(statValue.value);
    });

    const defStat = partyMember.getStat(Stat.DEF, false);
    const spDefStat = partyMember.getStat(Stat.SPDEF, false);

    expect(partyMember.getEffectiveStat(Stat.DEF)).toBe(defStat);
    expect(partyMember.getEffectiveStat(Stat.SPDEF)).toBe(spDefStat);
  });

  it("should not provide a boost for Mega Pokémon", async () => {
    await game.classicMode.startBattle(SpeciesId.PICHU);

    const partyMember = game.field.getPlayerPokemon();
    vi.spyOn(partyMember, "isMega").mockReturnValue(true);
    vi.spyOn(partyMember, "isFunPseudoMega").mockReturnValue(false);

    const statValue = new NumberHolder(100);
    game.scene.applyModifiers(StatBoosterModifier, true, partyMember, Stat.DEF, statValue);

    expect(statValue.value).toBe(100);
  });

  it("should preserve EvolutionStatBoosterModifier and NOT boost a fully evolved pokemon after transfer", async () => {
    await game.classicMode.startBattle(SpeciesId.PICHU, SpeciesId.RAICHU);

    const [pichu, raichu] = game.scene.getPlayerParty();
    const eviolite = pichu.getHeldItems().find(item => item.type.id === "EVIOLITE");
    expect(eviolite).toBeInstanceOf(EvolutionStatBoosterModifier);

    const transferred = game.scene.tryTransferHeldItemModifier(eviolite!, raichu, false, 1, true, false, true);
    expect(transferred).toBe(true);

    const raichuEviolite = raichu.getHeldItems().find(item => item.type.id === "EVIOLITE");
    expect(raichuEviolite).toBeInstanceOf(EvolutionStatBoosterModifier);

    const defVal = new NumberHolder(100);
    const spDefVal = new NumberHolder(100);
    game.scene.applyModifiers(StatBoosterModifier, true, raichu, Stat.DEF, defVal);
    game.scene.applyModifiers(StatBoosterModifier, true, raichu, Stat.SPDEF, spDefVal);

    expect(defVal.value).toBe(100);
    expect(spDefVal.value).toBe(100);
  });

  it("should still boost an unevolved pokemon after transferring Eviolite to it", async () => {
    await game.classicMode.startBattle(SpeciesId.PICHU, SpeciesId.CLEFFA);

    const [pichu, cleffa] = game.scene.getPlayerParty();
    const eviolite = pichu.getHeldItems().find(item => item.type.id === "EVIOLITE");
    expect(eviolite).toBeInstanceOf(EvolutionStatBoosterModifier);

    const transferred = game.scene.tryTransferHeldItemModifier(eviolite!, cleffa, false, 1, true, false, true);
    expect(transferred).toBe(true);

    const defVal = new NumberHolder(100);
    const spDefVal = new NumberHolder(100);
    game.scene.applyModifiers(StatBoosterModifier, true, cleffa, Stat.DEF, defVal);
    game.scene.applyModifiers(StatBoosterModifier, true, cleffa, Stat.SPDEF, spDefVal);

    expect(defVal.value).toBe(150);
    expect(spDefVal.value).toBe(150);
  });

  it("should not boost a terminal vanilla form merely because another form of that species evolves", async () => {
    const original = pokemonEvolutions[SpeciesId.RAICHU];
    pokemonEvolutions[SpeciesId.RAICHU] = [new SpeciesFormEvolution(SpeciesId.PIKACHU, "redux", null, 50, null, null)];
    try {
      await game.classicMode.startBattle(SpeciesId.RAICHU);
      const raichu = game.field.getPlayerPokemon();

      const defVal = new NumberHolder(100);
      const spDefVal = new NumberHolder(100);
      game.scene.applyModifiers(StatBoosterModifier, true, raichu, Stat.DEF, defVal);
      game.scene.applyModifiers(StatBoosterModifier, true, raichu, Stat.SPDEF, spDefVal);

      expect(defVal.value).toBe(100);
      expect(spDefVal.value).toBe(100);

      // The form that actually matches preFormKey ("redux") DOES receive the 1.5x boost.
      vi.spyOn(raichu, "getFormKey").mockReturnValue("redux");
      const reduxDefVal = new NumberHolder(100);
      const reduxSpDefVal = new NumberHolder(100);
      game.scene.applyModifiers(StatBoosterModifier, true, raichu, Stat.DEF, reduxDefVal);
      game.scene.applyModifiers(StatBoosterModifier, true, raichu, Stat.SPDEF, reduxSpDefVal);

      expect(reduxDefVal.value).toBe(150);
      expect(reduxSpDefVal.value).toBe(150);
    } finally {
      if (original == null) {
        delete pokemonEvolutions[SpeciesId.RAICHU];
      } else {
        pokemonEvolutions[SpeciesId.RAICHU] = original;
      }
    }
  });
});
