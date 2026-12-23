import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import { tmSpecies } from "#balance/tm-species-map";
import { speciesTmMoves } from "#balance/tms";
import { ER_REGITUBE_SPECIES_ID, ER_WEBBED_BRUISER_SPECIES_ID } from "#data/elite-redux/er-newcomer-species";
import {
  applyErPokedexOverrides,
  initEliteReduxPokedexOverrides,
} from "#data/elite-redux/init-elite-redux-pokedex-overrides";
import { initCustomMoves } from "#data/elite-redux/move-studio/init-custom-moves";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { afterEach, describe, expect, it } from "vitest";
import learnsetsJson from "../../../src/data/elite-redux/er-learnsets.json";
import tmLearnsetsJson from "../../../src/data/elite-redux/er-tm-learnsets.json";

/**
 * The editor-managed Pokedex overrides (learnsets / TM sets / ability slots).
 * Contract: ADDITIVE + FAIL-SAFE - bad ids are dropped, unmapped species are
 * skipped, and the pass can only ever no-op on error (never throws). These edit
 * shared singleton tables, so each test snapshots + restores what it touches.
 */
describe("applyErPokedexOverrides (editor Pokedex overrides)", () => {
  const ID = SpeciesId.BULBASAUR; // const → "SPECIES_BULBASAUR" → resolves to id 1
  const restores: Array<() => void> = [];

  afterEach(() => {
    while (restores.length > 0) {
      restores.pop()?.();
    }
  });

  function snapshotLearnset(): void {
    const table = pokemonSpeciesLevelMoves as Record<number, [number, number][]>;
    const prev = table[ID];
    restores.push(() => {
      table[ID] = prev;
    });
  }
  function snapshotTm(moveIds: number[]): void {
    const fwd = speciesTmMoves as Record<number, unknown>;
    const rev = tmSpecies as Record<number, unknown>;
    const prevFwd = fwd[ID];
    const touchedMoves = new Set<number>(moveIds);
    if (Array.isArray(prevFwd)) {
      for (const entry of prevFwd) {
        const m = Array.isArray(entry) ? entry[1] : entry;
        if (typeof m === "number") {
          touchedMoves.add(m);
        }
      }
    }
    const prevRev = [...touchedMoves].map(
      m => [m, Object.hasOwn(rev, m) ? rev[m] : undefined, Object.hasOwn(rev, m)] as const,
    );
    restores.push(() => {
      if (prevFwd === undefined) {
        delete fwd[ID];
      } else {
        fwd[ID] = prevFwd;
      }
      for (const [m, v, existed] of prevRev) {
        if (existed) {
          rev[m] = v;
        } else {
          delete rev[m];
        }
      }
    });
  }
  function snapshotAbilities(): void {
    const sp = getPokemonSpecies(ID) as unknown as { ability1: number; ability2: number; abilityHidden: number };
    const { ability1, ability2, abilityHidden } = sp;
    restores.push(() => {
      sp.ability1 = ability1;
      sp.ability2 = ability2;
      sp.abilityHidden = abilityHidden;
    });
  }
  function snapshotPassives(): void {
    const sp = getPokemonSpecies(ID);
    const prev = sp.getPassiveAbilities();
    restores.push(() => {
      sp.setPassives([prev[0], prev[1], prev[2]]);
    });
  }

  it("replaces a species' level-up learnset and drops unresolvable move ids", () => {
    snapshotLearnset();
    const res = applyErPokedexOverrides({
      learnsets: {
        SPECIES_BULBASAUR: [
          [7, MoveId.VINE_WHIP],
          [1, MoveId.TACKLE],
          [3, 9_999_999],
        ],
      },
    });
    expect(res.learnsetsApplied).toBe(1);
    expect(res.idsDropped).toBeGreaterThanOrEqual(1);
    // Kept the two valid moves, sorted by level; the bogus id is gone.
    expect((pokemonSpeciesLevelMoves as Record<number, [number, number][]>)[ID]).toEqual([
      [1, MoveId.TACKLE],
      [7, MoveId.VINE_WHIP],
    ]);
  });

  it("never clobbers a real learnset with an all-invalid override", () => {
    snapshotLearnset();
    const before = (pokemonSpeciesLevelMoves as Record<number, [number, number][]>)[ID];
    const res = applyErPokedexOverrides({ learnsets: { SPECIES_BULBASAUR: [[1, 9_999_999]] } });
    expect(res.learnsetsApplied).toBe(0);
    expect((pokemonSpeciesLevelMoves as Record<number, [number, number][]>)[ID]).toBe(before);
  });

  it("replaces a species' TM set in both the forward and reverse maps", () => {
    snapshotTm([MoveId.EMBER, MoveId.SURF]);
    const res = applyErPokedexOverrides({ tmLearnsets: { SPECIES_BULBASAUR: [MoveId.EMBER, MoveId.SURF, 9_999_999] } });
    expect(res.tmSetsApplied).toBe(1);
    expect(res.idsDropped).toBeGreaterThanOrEqual(1);
    const fwd = (speciesTmMoves as Record<number, number[]>)[ID];
    expect(fwd).toEqual(expect.arrayContaining([MoveId.EMBER, MoveId.SURF]));
    const rev = tmSpecies as Record<number, Array<number | unknown[]>>;
    const learnsEmber = rev[MoveId.EMBER].some(e => (Array.isArray(e) ? e[0] : e) === ID);
    expect(learnsEmber).toBe(true);
  });

  it("overwrites ability slots; NONE second ability mirrors the primary; hidden NONE is kept", () => {
    snapshotAbilities();
    const res = applyErPokedexOverrides({
      abilities: {
        SPECIES_BULBASAUR: { ability1: AbilityId.LEVITATE, ability2: AbilityId.NONE, hidden: AbilityId.NONE },
      },
    });
    expect(res.abilitiesApplied).toBe(1);
    const sp = getPokemonSpecies(ID);
    expect(sp.ability1).toBe(AbilityId.LEVITATE);
    expect(sp.ability2).toBe(AbilityId.LEVITATE); // NONE → mirrors ability1
    expect(sp.abilityHidden).toBe(AbilityId.NONE); // legal "no hidden ability"
  });

  it("drops an invalid ability id without changing the slot", () => {
    snapshotAbilities();
    const before = getPokemonSpecies(ID).ability1;
    const res = applyErPokedexOverrides({ abilities: { SPECIES_BULBASAUR: { ability1: 9_999_999 } } });
    expect(res.abilitiesApplied).toBe(0);
    expect(res.idsDropped).toBeGreaterThanOrEqual(1);
    expect(getPokemonSpecies(ID).ability1).toBe(before);
  });

  it("replaces the ER innate (passive) triple, dropping unresolvable ids to NONE", () => {
    snapshotPassives();
    const res = applyErPokedexOverrides({
      abilities: { SPECIES_BULBASAUR: { innates: [AbilityId.LEVITATE, 9_999_999, AbilityId.NONE] } },
    });
    expect(res.abilitiesApplied).toBe(1);
    expect(res.idsDropped).toBeGreaterThanOrEqual(1);
    const passives = getPokemonSpecies(ID).getPassiveAbilities();
    expect(passives[0]).toBe(AbilityId.LEVITATE);
    expect(passives[1]).toBe(AbilityId.NONE); // bogus id dropped to NONE
    expect(passives[2]).toBe(AbilityId.NONE);
  });

  it("leaves passives untouched when no innates key is present", () => {
    snapshotPassives();
    snapshotAbilities();
    const before = getPokemonSpecies(ID).getPassiveAbilities();
    applyErPokedexOverrides({ abilities: { SPECIES_BULBASAUR: { ability1: AbilityId.OVERGROW } } });
    expect(getPokemonSpecies(ID).getPassiveAbilities()).toEqual(before);
  });

  it("skips species consts that don't resolve to a live id", () => {
    const res = applyErPokedexOverrides({ learnsets: { SPECIES_NOT_A_REAL_MON: [[1, MoveId.TACKLE]] } });
    expect(res.learnsetsApplied).toBe(0);
    expect(res.skippedUnmapped).toBe(1);
  });

  it("is fail-safe: empty / malformed data never throws and applies nothing", () => {
    expect(() => applyErPokedexOverrides({})).not.toThrow();
    // Malformed shapes (not arrays/objects) are tolerated.
    const res = applyErPokedexOverrides({
      learnsets: { SPECIES_BULBASAUR: "nope" as unknown as [number, number][] },
      tmLearnsets: { SPECIES_BULBASAUR: 123 as unknown as number[] },
      abilities: { SPECIES_BULBASAUR: null as unknown as { ability1: number } },
    });
    expect(res.learnsetsApplied + res.tmSetsApplied + res.abilitiesApplied).toBe(0);
    expect(res.errors).toEqual([]);
  });

  it("routes _REDUX ability overrides to baseSpecies.forms[redux] and never lets base overrides clobber redux forms", () => {
    const machop = getPokemonSpecies(SpeciesId.MACHOP);
    const reduxForm = machop.forms.find(f => f.formKey === "redux");
    expect(reduxForm).toBeDefined();
    const baseMutable = machop as unknown as { ability1: number; ability2: number; abilityHidden: number };
    const reduxMutable = reduxForm as unknown as { ability1: number; ability2: number; abilityHidden: number };
    const baseForms = machop.forms.filter(f => f.formKey !== "redux");
    const savedBase = {
      ability1: baseMutable.ability1,
      ability2: baseMutable.ability2,
      abilityHidden: baseMutable.abilityHidden,
      forms: baseForms.map(f => ({
        form: f as unknown as { ability1: number; ability2: number; abilityHidden: number },
        ability1: f.ability1,
        ability2: f.ability2,
        abilityHidden: f.abilityHidden,
      })),
    };
    const savedRedux = {
      ability1: reduxMutable.ability1,
      ability2: reduxMutable.ability2,
      abilityHidden: reduxMutable.abilityHidden,
    };
    restores.push(() => {
      baseMutable.ability1 = savedBase.ability1;
      baseMutable.ability2 = savedBase.ability2;
      baseMutable.abilityHidden = savedBase.abilityHidden;
      for (const s of savedBase.forms) {
        s.form.ability1 = s.ability1;
        s.form.ability2 = s.ability2;
        s.form.abilityHidden = s.abilityHidden;
      }
      reduxMutable.ability1 = savedRedux.ability1;
      reduxMutable.ability2 = savedRedux.ability2;
      reduxMutable.abilityHidden = savedRedux.abilityHidden;
    });

    // Base SPECIES_MACHOP edit must not overwrite Machop[redux]
    applyErPokedexOverrides({
      abilities: {
        SPECIES_MACHOP: { ability1: AbilityId.SHEER_FORCE, ability2: AbilityId.IRON_FIST, hidden: AbilityId.GUTS },
      },
    });
    expect(reduxForm!.ability1).toBe(savedRedux.ability1);
    expect(reduxForm!.ability2).toBe(savedRedux.ability2);

    // Explicit SPECIES_MACHOP_REDUX edit must reach Machop[redux]
    applyErPokedexOverrides({
      abilities: {
        SPECIES_MACHOP_REDUX: { hidden: AbilityId.STAMINA },
      },
    });
    expect(reduxForm!.abilityHidden).toBe(AbilityId.STAMINA);
  });

  it("70000+ newcomer and pitch species overrides survive boot with zero unmapped keys or dropped ids", () => {
    // As at boot, custom moves are registered first; another file in this worker may have replaced them.
    initCustomMoves();
    const liveResult = initEliteReduxPokedexOverrides();
    expect(liveResult.skippedUnmapped).toBe(0);
    expect(liveResult.idsDropped).toBe(0);
    expect(liveResult.errors).toEqual([]);

    const levelTable = pokemonSpeciesLevelMoves as Record<number, [number, number][]>;
    const tmTable = speciesTmMoves as Record<number, number[]>;
    const expectedRegitubeLearn = (learnsetsJson as unknown as Record<string, [number, number][]>).SPECIES_REGITUBE;
    const expectedWebbedLearn = (learnsetsJson as unknown as Record<string, [number, number][]>).SPECIES_WEBBED_BRUISER;
    const expectedRegitubeTms = (tmLearnsetsJson as Record<string, number[]>).SPECIES_REGITUBE;
    const expectedWebbedTms = (tmLearnsetsJson as Record<string, number[]>).SPECIES_WEBBED_BRUISER;

    const byLevel = (arr: [number, number][]) => [...arr].sort((a, b) => a[0] - b[0]);
    expect(levelTable[ER_REGITUBE_SPECIES_ID]).toEqual(byLevel(expectedRegitubeLearn));
    expect(levelTable[ER_WEBBED_BRUISER_SPECIES_ID]).toEqual(byLevel(expectedWebbedLearn));
    expect(tmTable[ER_REGITUBE_SPECIES_ID]).toEqual(expectedRegitubeTms);
    expect(tmTable[ER_WEBBED_BRUISER_SPECIES_ID]).toEqual(expectedWebbedTms);
  });
});
