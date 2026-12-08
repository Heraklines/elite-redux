import { formatStarterFormLabel, getStarterFormPip } from "#data/elite-redux/er-starter-form-pip";
import type { PokemonSpecies, PokemonSpeciesForm } from "#data/pokemon-species";
import { AbilityId } from "#enums/ability-id";
import { PokemonType } from "#enums/pokemon-type";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function makeForm(overrides: Partial<PokemonSpeciesForm> = {}): PokemonSpeciesForm {
  return {
    formName: "",
    formKey: "",
    type1: PokemonType.FIGHTING,
    type2: null,
    ability1: AbilityId.GUTS,
    ability2: AbilityId.NO_GUARD,
    abilityHidden: AbilityId.STEADFAST,
    baseStats: [70, 80, 50, 35, 35, 35],
    isStarterSelectable: true,
    ...overrides,
  } as unknown as PokemonSpeciesForm;
}

function makeSpecies(
  forms: PokemonSpeciesForm[],
  passivesByForm: Record<number, readonly [AbilityId, AbilityId, AbilityId]> = {},
): PokemonSpecies {
  return {
    forms,
    getPassiveAbilities(formIndex = 0) {
      return passivesByForm[formIndex] ?? [AbilityId.NO_GUARD, AbilityId.IRON_FIST, AbilityId.GUTS];
    },
  } as unknown as PokemonSpecies;
}

const FORM0 = 1n << 7n;
const FORM1 = 1n << 8n;

describe("er-starter-form-pip (Option D)", () => {
  it("returns null when fewer than 2 selectable forms are unlocked", () => {
    const species = makeSpecies([
      makeForm({ formName: "Normal", formKey: "" }),
      makeForm({ formName: "Redux", formKey: "redux" }),
    ]);
    expect(getStarterFormPip(species, 0n)).toBeNull();
    expect(getStarterFormPip(species, FORM0)).toBeNull();
  });

  it("returns lavender 'R' when a Redux form is unlocked alongside base", () => {
    const species = makeSpecies([
      makeForm({ formName: "Normal", formKey: "" }),
      makeForm({ formName: "Redux", formKey: "redux", type2: PokemonType.DRAGON }),
    ]);
    const pip = getStarterFormPip(species, FORM0 | FORM1);
    expect(pip).toEqual({
      kind: "redux",
      letter: "R",
      color: "#D8B4FE",
      unlockedCount: 2,
    });
  });

  it("returns sky 'F' when an alternate form differs mechanically (e.g. types or innates)", () => {
    const species = makeSpecies(
      [
        makeForm({ formName: "Kanto", formKey: "" }),
        makeForm({ formName: "Alola", formKey: "alola", type1: PokemonType.ICE }),
      ],
      {
        0: [AbilityId.DROUGHT, AbilityId.NONE, AbilityId.NONE],
        1: [AbilityId.SNOW_WARNING, AbilityId.NONE, AbilityId.NONE],
      },
    );
    const pip = getStarterFormPip(species, FORM0 | FORM1);
    expect(pip?.kind).toBe("mechanical");
    expect(pip?.letter).toBe("F");
  });

  it("returns silver 'C' when all unlocked forms are purely cosmetic", () => {
    const species = makeSpecies([
      makeForm({ formName: "Meadow", formKey: "meadow" }),
      makeForm({ formName: "Polar", formKey: "polar" }),
    ]);
    const pip = getStarterFormPip(species, FORM0 | FORM1);
    expect(pip?.kind).toBe("cosmetic");
    expect(pip?.letter).toBe("C");
  });

  it("ignores non-starter-selectable forms like Megas", () => {
    const species = makeSpecies([
      makeForm({ formName: "Normal", formKey: "" }),
      makeForm({ formName: "Mega", formKey: "mega", isStarterSelectable: false }),
    ]);
    expect(getStarterFormPip(species, FORM0 | FORM1)).toBeNull();
  });

  it("detects separate-ID regional sibling species (e.g. Galarian Zigzagoon)", () => {
    const zigzagoon = {
      speciesId: 263,
      forms: [],
      getPassiveAbilities: () => [AbilityId.PICKUP, AbilityId.NONE, AbilityId.NONE],
    } as unknown as PokemonSpecies;
    expect(getStarterFormPip(zigzagoon, FORM0, id => id === 4263)).toEqual({
      kind: "mechanical",
      letter: "F",
      color: "#7DD3FC",
      unlockedCount: 2,
    });
    expect(getStarterFormPip(zigzagoon, FORM0, () => false)).toBeNull();
  });

  it("formats left-panel form label with < ... > only when 2+ forms are unlocked", () => {
    const species = makeSpecies([
      makeForm({ formName: "", formKey: "" }),
      makeForm({ formName: "Redux", formKey: "redux" }),
    ]);
    expect(formatStarterFormLabel("", species, FORM0)).toBe("");
    expect(formatStarterFormLabel("", species, FORM0 | FORM1)).toBe("< Normal >");
    expect(formatStarterFormLabel("Redux", species, FORM0 | FORM1)).toBe("< Redux >");
  });

  it("keeps caught 10xxx Redux starters visible in StarterSelectUiHandler via uncaughtHiddenReduxIds", () => {
    const handlerSource = readFileSync(resolve(process.cwd(), "src/ui/handlers/starter-select-ui-handler.ts"), "utf8");
    // Regression guard for PR #3 (d241a3eafc) + PR #4 (bb7efcdafd): er-redux-dex-redirect (#410)
    // stores Redux unlocks on the 10xxx custom species, so setup() must register them into
    // uncaughtHiddenReduxIds (not skip with continue) and updateStarters() must show them once caught.
    expect(handlerSource).toContain("this.uncaughtHiddenReduxIds.add(species.speciesId)");
    expect(handlerSource).toContain("!globalScene.gameData.dexData[container.species.speciesId]?.caughtAttr");
  });
});
