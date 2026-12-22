import { SHOWDOWN_NAMES } from "#data/elite-redux/showdown/showdown-manifest";
import {
  type ShowdownMonManifest,
  type ShowdownNames,
  type UnlockSnapshot,
  validateShowdownTeam,
} from "#data/elite-redux/showdown/showdown-team";
import { Nature } from "#enums/nature";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { describe, expect, it } from "vitest";

const names: ShowdownNames = {
  species: id => ({ 1: "Bulbasaur", 2: "Ivysaur" })[id],
  ability: () => "Overgrow",
  nature: () => "Adamant",
};
const mon = (over: Partial<ShowdownMonManifest> = {}): ShowdownMonManifest => ({
  speciesId: 2,
  rootSpeciesId: 1,
  formIndex: 0,
  level: 100,
  shiny: false,
  variant: 0,
  abilityIndex: 0,
  nature: 1,
  item: "LEFTOVERS",
  ivs: [31, 31, 31, 31, 31, 31],
  moveset: [1],
  erBlackShiny: false,
  baseCost: 3,
  ...over,
});
const locked: UnlockSnapshot = {
  isRootUnlocked: () => false,
  isSpeciesInLine: () => false,
  isShinyUnlocked: () => false,
  isAbilityUnlocked: () => false,
  isNatureUnlocked: () => false,
  isMoveLegal: () => false,
};

describe("Showdown violation messages", () => {
  it("name the Pokemon, ability and nature instead of ids and slots", () => {
    const bad = mon({ level: 50, item: "nope", shiny: true, ivs: [], moveset: [], erBlackShiny: true, baseCost: 10 });
    const messages = [
      ...validateShowdownTeam([bad, mon()], locked, () => false, 1, names),
      ...validateShowdownTeam([mon({ moveset: [1, 1] })], locked, () => true, 1, names),
      ...validateShowdownTeam([mon({ ivs: null as never })], locked, () => false, 1, names),
    ].map(v => v.message);

    for (const message of messages) {
      expect(message).toMatch(/Bulbasaur|Ivysaur|Overgrow|Adamant/);
      expect(message).not.toMatch(/slot \d/);
    }
    expect(messages).toContain("Overgrow is not unlocked for Ivysaur.");
    expect(messages).toContain("The Adamant nature is not unlocked for Ivysaur.");
    expect(messages).toContain("The Bulbasaur line is not unlocked.");
  });

  it("the game supplies real names", () => {
    new GameManager(new Phaser.Game({ type: Phaser.HEADLESS }));
    expect(SHOWDOWN_NAMES.species(SpeciesId.BULBASAUR)).toBe("Bulbasaur");
    expect(SHOWDOWN_NAMES.ability(SpeciesId.BULBASAUR, 0, 0)).toBeTruthy();
    expect(SHOWDOWN_NAMES.nature(Nature.ADAMANT)).toBe("Adamant");
  });
});
