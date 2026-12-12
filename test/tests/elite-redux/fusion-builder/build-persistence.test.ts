import {
  decodeErFusionBuild,
  FUSION_BUILD_RELAY_TAG,
  encodeErFusionBuild,
  type ErFusionBuild,
  sanitizeErFusionBuild,
} from "#data/elite-redux/fusion-builder";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const BUILD: ErFusionBuild = {
  v: 1,
  item: "dna",
  grades: [3, 0, 2, 5, 5],
  innates: [
    [0, 0],
    [1, 1],
  ],
  types: null,
  doubled: [1, 0],
  ability: [1, 2],
  moves: [MoveId.TACKLE],
};

describe("Fusion Builder M1: sanitizeErFusionBuild", () => {
  it("deep-copies a valid build", () => {
    const copy = sanitizeErFusionBuild(BUILD)!;
    expect(copy).toEqual(BUILD);
    expect(copy).not.toBe(BUILD);
    expect(copy.innates).not.toBe(BUILD.innates);
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a string", "x"],
    ["a newer version", { ...BUILD, v: 2 }],
    ["an unknown item", { ...BUILD, item: "gold" }],
    ["a grade out of range", { ...BUILD, grades: [0, 0, 0, 0, 6] }],
    ["wrong grade count", { ...BUILD, grades: [0, 0, 0, 0] }],
    ["non-array innates", { ...BUILD, innates: 3 }],
  ])("returns null for %s (the mon plays as legacy)", (_n, raw) => {
    expect(sanitizeErFusionBuild(raw)).toBeNull();
  });

  it("drops malformed refs instead of throwing", () => {
    const copy = sanitizeErFusionBuild({ ...BUILD, innates: [[0, 1], [2, 1], "x"], doubled: [9, 9], ability: null })!;
    expect(copy.innates).toEqual([[0, 1]]);
    expect(copy.doubled).toBeNull();
    expect(copy.ability).toBeNull();
  });
});

describe("Fusion Builder M1: persistence on Pokemon", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("a build survives PokemonData serialize + JSON + load", async () => {
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY);
    const [base, partner] = game.scene.getPlayerParty();
    base.fusionSpecies = partner.species;
    base.erFusionBuild = sanitizeErFusionBuild(BUILD);

    const json = JSON.parse(JSON.stringify(new PokemonData(base)));
    expect(json.erFusionBuild).toEqual(BUILD);

    const loaded = new PokemonData(json).toPokemon();
    expect(loaded.fusionSpecies?.speciesId).toBe(SpeciesId.GASTLY);
    expect(loaded.erFusionBuild).toEqual(BUILD);
  });

  it("an old save with no field loads as legacy", async () => {
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY);
    const [base, partner] = game.scene.getPlayerParty();
    base.fusionSpecies = partner.species;
    const json = JSON.parse(JSON.stringify(new PokemonData(base)));
    delete json.erFusionBuild;
    expect(new PokemonData(json).toPokemon().erFusionBuild).toBeNull();
  });

  it("a build without a fusion partner is dropped on load", async () => {
    await game.classicMode.startBattle(SpeciesId.MACHOP);
    const [base] = game.scene.getPlayerParty();
    const json = JSON.parse(JSON.stringify(new PokemonData(base)));
    json.erFusionBuild = BUILD;
    expect(new PokemonData(json).toPokemon().erFusionBuild).toBeNull();
  });

  it("clearFusionSpecies (unfuse) clears the build", async () => {
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY);
    const [base, partner] = game.scene.getPlayerParty();
    base.fusionSpecies = partner.species;
    base.erFusionBuild = sanitizeErFusionBuild(BUILD);
    base.clearFusionSpecies();
    expect(base.erFusionBuild).toBeNull();
  });

  it("fuse() with no build is the legacy path; with a build it stores a copy", async () => {
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY, SpeciesId.GENGAR);
    const [a, b, c] = game.scene.getPlayerParty();
    a.fuse(b as never);
    expect(a.fusionSpecies?.speciesId).toBe(SpeciesId.GASTLY);
    expect(a.erFusionBuild).toBeNull();
    a.clearFusionSpecies();
    a.fuse(c as never, BUILD);
    expect(a.fusionSpecies?.speciesId).toBe(SpeciesId.GENGAR);
    expect(a.erFusionBuild).toEqual(BUILD);
    expect(a.erFusionBuild).not.toBe(BUILD);
    expect(getPokemonSpecies(SpeciesId.GENGAR)).toBeTruthy();
  });
});

describe("Fusion Builder M9: relay encoding", () => {
  it("round-trips, including after other numbers and a cost tag", () => {
    const wire = [1, 4, 2, ...encodeErFusionBuild(BUILD), 0x434f, 300];
    expect(decodeErFusionBuild(wire, 3)).toEqual(BUILD);
  });
  it("round-trips null types / ability / doubled", () => {
    const b: ErFusionBuild = { ...BUILD, types: [[0, 0]], doubled: null, ability: null, moves: [] };
    expect(decodeErFusionBuild(encodeErFusionBuild(b), 0)).toEqual(b);
  });
  it("a money or cost equal to the tag in the prefix does not move the decode start", () => {
    // Biome market relay: [partySlot, resultingMoney, option, cost, ...build], money = cost = the tag value.
    const wire = [2, FUSION_BUILD_RELAY_TAG, 1, FUSION_BUILD_RELAY_TAG, ...encodeErFusionBuild(BUILD)];
    expect(decodeErFusionBuild(wire, 4)).toEqual(BUILD);
    // No build sent (older host): the tag-valued money is not read as one.
    expect(decodeErFusionBuild([2, FUSION_BUILD_RELAY_TAG, 1, 300], 4)).toBeNull();
    expect(decodeErFusionBuild([2, 5, 1, FUSION_BUILD_RELAY_TAG, ...encodeErFusionBuild(BUILD)], 4)).toEqual(BUILD);
  });
  it("a corrupt huge count is clamped to the numbers actually sent instead of allocating billions", () => {
    const t0 = Date.now();
    const innates = [FUSION_BUILD_RELAY_TAG, 0, 5, 5, 5, 5, 5, 2e9, 0, 0];
    expect(decodeErFusionBuild(innates, 0)?.innates.length ?? 0).toBeLessThanOrEqual(2);
    const moves = [...encodeErFusionBuild({ ...BUILD, moves: [] }).slice(0, -1), 2e9];
    expect(decodeErFusionBuild(moves, 0)?.moves.length ?? 0).toBeLessThanOrEqual(4);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
  it("returns null with no tag or a truncated build", () => {
    expect(decodeErFusionBuild([1, 2], 0)).toBeNull();
    expect(decodeErFusionBuild(encodeErFusionBuild(BUILD).slice(0, 5), 0)).toBeNull();
  });
});
