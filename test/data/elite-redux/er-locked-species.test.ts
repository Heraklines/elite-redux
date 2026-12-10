/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { pokemonEvolutions } from "#balance/pokemon-evolutions";
import { speciesEggTiers } from "#balance/species-egg-tiers";
import { speciesStarterCosts } from "#balance/starters";
import { isErGenericPoolBanned, isErGenericTrainerSpeciesBanned } from "#data/elite-redux/er-generic-pool-bans";
import { ER_LICKILICKING_SPECIES_ID } from "#data/elite-redux/er-fakemon-pitch-species";
import { isErLockedForm, isErLockedSpecies } from "#data/elite-redux/er-locked-species";
import { ER_NEWCOMER_FORMS, type NewcomerFormDef, injectNewcomerForms } from "#data/elite-redux/er-newcomer-forms";
import customTrainers from "../../../src/data/elite-redux/er-custom-trainers.json";
import { pokemonFormChanges } from "#data/pokemon-forms";
import { FormChangeItem } from "#enums/form-change-item";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { describe, expect, it } from "vitest";

function collectSpecies(node: unknown, out: Set<number>): void {
  if (Array.isArray(node)) {
    node.forEach(n => collectSpecies(n, out));
  } else if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (key === "species" && typeof value === "number") {
        out.add(value);
      } else {
        collectSpecies(value, out);
      }
    }
  }
}

describe("locked species and forms", () => {
  it("Lickilicking is locked and Lickilicky no longer evolves into it", () => {
    expect(isErLockedSpecies(ER_LICKILICKING_SPECIES_ID)).toBe(true);
    expect(isErLockedSpecies(70040)).toBe(false);
    const edges = (pokemonEvolutions as Record<number, { speciesId: number }[]>)[SpeciesId.LICKILICKY] ?? [];
    expect(edges.some(e => Number(e.speciesId) === ER_LICKILICKING_SPECIES_ID)).toBe(false);
    expect(Object.hasOwn(speciesStarterCosts, ER_LICKILICKING_SPECIES_ID)).toBe(false);
    expect(Object.hasOwn(speciesEggTiers, ER_LICKILICKING_SPECIES_ID)).toBe(false);
    // still registered so dev tools can spawn it
    expect(getPokemonSpecies(ER_LICKILICKING_SPECIES_ID as SpeciesId).name).toBe("Lickilicking");
  });

  it("a locked species is banned from generic pools and trainer rolls", () => {
    expect(isErGenericPoolBanned(ER_LICKILICKING_SPECIES_ID, "Lickilicking")).toBe(true);
    expect(isErGenericTrainerSpeciesBanned(ER_LICKILICKING_SPECIES_ID)).toBe(true);
    expect(isErGenericTrainerSpeciesBanned(70040)).toBe(false);
  });

  it("no authored custom trainer fields a locked species", () => {
    const used = new Set<number>();
    collectSpecies(customTrainers, used);
    expect(used.size).toBeGreaterThan(0);
    expect([...used].filter(id => isErLockedSpecies(id))).toEqual([]);
  });

  it("a locked mega form exists for dev spawns but never gets a stone edge or starter slot", () => {
    const def: NewcomerFormDef = {
      baseSpecies: SpeciesId.DITTO,
      formKey: "mega-z",
      formName: "Mega Ditto Z",
      slug: "ditto_mega_z",
      types: [PokemonType.NORMAL],
      stats: [48, 48, 48, 48, 48, 48],
      actives: [1, 1, 1],
      innates: [1, 1, 1],
      item: FormChangeItem.GRACIDEA,
      isStarterSelectable: true,
      locked: true,
    };
    (ER_NEWCOMER_FORMS as NewcomerFormDef[]).push(def);
    try {
      injectNewcomerForms();
    } finally {
      (ER_NEWCOMER_FORMS as NewcomerFormDef[]).pop();
    }
    const form = getPokemonSpecies(SpeciesId.DITTO).forms.find(f => f.formKey === "mega-z");
    expect(form).toBeDefined();
    expect(form?.isStarterSelectable).toBe(false);
    expect((pokemonFormChanges[SpeciesId.DITTO] ?? []).some(fc => fc.formKey === "mega-z")).toBe(false);
  });

  it("isErLockedForm covers a locked species and specific locked forms", () => {
    expect(isErLockedForm(ER_LICKILICKING_SPECIES_ID, "")).toBe(true);
    expect(isErLockedForm(SpeciesId.PIKACHU, "mega")).toBe(false);
  });
});
