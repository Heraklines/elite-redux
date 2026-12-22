// Loading safety for editor-made mons, Move Studio assignments and Pokedex TM overrides.
// Run: ER_SCENARIO=1 npx vitest run test/tests/elite-redux/er-custom-content-loading.test.ts
import { speciesEggMoves } from "#balance/moves/egg-moves";
import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import { speciesTmMoves } from "#balance/tms";
import { applyErCustomMons } from "#data/elite-redux/init-elite-redux-custom-mons";
import { applyErPokedexOverrides } from "#data/elite-redux/init-elite-redux-pokedex-overrides";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import customMovesJson from "../../../src/data/elite-redux/er-custom-moves.json";

const mon = (id: number, extra: Record<string, unknown>) => ({
  id,
  name: `Loader ${id}`,
  slug: `editor-loader-${id}`,
  types: ["FIRE", null] as [string, null],
  baseStats: [50, 50, 50, 50, 50, 50],
  abilities: ["Blaze"],
  innates: [],
  ...extra,
});

describe("custom content loading", () => {
  afterEach(() => vi.restoreAllMocks());

  it("warns for unresolved names, resolves custom moves and still registers", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const [slug, custom] = Object.entries(customMovesJson as Record<string, { id: number }>)[0];
    const result = applyErCustomMons({
      SPECIES_EDITOR_LOADERA: mon(60101, {
        abilities: ["Blazee"],
        levelUpMoves: [{ level: 1, move: `ER_CUSTOM_MOVE_${slug.toUpperCase()}` }],
        eggMoves: ["EMBERR"],
      }),
    });
    expect(result.registered).toBe(1);
    expect((pokemonSpeciesLevelMoves as Record<number, unknown>)[60101]).toEqual([[1, custom.id]]);
    expect((speciesEggMoves as Record<number, unknown>)[60101]).toBeUndefined();
    expect(warn.mock.calls.join("\n")).toContain("Blazee");
    expect(warn.mock.calls.join("\n")).toContain("EMBERR");
  });

  it("skips entries with wrong list types instead of throwing", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = applyErCustomMons({
      SPECIES_EDITOR_LOADERB: mon(60102, { levelUpMoves: {} }),
      SPECIES_EDITOR_LOADERC: mon(60103, { eggMoves: [5] }),
      SPECIES_EDITOR_LOADERD: mon(60104, { innates: "Blaze" }),
    } as never);
    expect(result).toMatchObject({ registered: 0, skippedInvalid: 3 });
  });

  it("keeps TMs when an override only lists bad ids, and still clears on []", () => {
    const tms = speciesTmMoves as Record<number, unknown[]>;
    const before = tms[SpeciesId.BULBASAUR];
    tms[SpeciesId.BULBASAUR] = [MoveId.CUT];
    applyErPokedexOverrides({ tmLearnsets: { SPECIES_BULBASAUR: [9999999] } });
    expect(tms[SpeciesId.BULBASAUR]).toEqual([MoveId.CUT]);
    applyErPokedexOverrides({ tmLearnsets: { SPECIES_BULBASAUR: [] } });
    expect(tms[SpeciesId.BULBASAUR]).toEqual([]);
    tms[SpeciesId.BULBASAUR] = before;
  });

  // The init chain itself has no unit seam; pin the order it depends on.
  it("re-applies Move Studio assignments after the Pokedex overrides", () => {
    const init = readFileSync("src/init/init.ts", "utf8");
    expect(init.lastIndexOf("applyCustomMoveLearnsets()")).toBeGreaterThan(
      init.indexOf("initEliteReduxPokedexOverrides()"),
    );
  });
});
