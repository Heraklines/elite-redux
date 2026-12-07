import { describe, expect, it, beforeAll } from "vitest";
import { initEliteReduxCustomSpecies } from "#data/elite-redux/init-elite-redux-custom-species";
import { initEliteReduxErCustomFormChanges } from "#data/elite-redux/init-elite-redux-er-custom-form-changes";
import { initEliteReduxFormChanges } from "#data/elite-redux/init-elite-redux-form-changes";
import { injectAllErMegaForms, mapErAbilityId } from "#data/elite-redux/init-elite-redux-species";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import {
  SpeciesFormChangeAbilityTrigger,
  SpeciesFormChangeActiveTrigger,
  SpeciesFormChangeItemTrigger,
  SpeciesFormChangeManualTrigger,
  SpeciesFormChangePreMoveTrigger,
} from "#data/form-change-triggers";
import { initPokemonForms, pokemonFormChanges } from "#data/pokemon-forms";
import { initSpecies } from "#data/balance/pokemon-species";
import { FormChangeItem } from "#enums/form-change-item";
import { SpeciesId } from "#enums/species-id";
import { getPokemonSpecies } from "#utils/pokemon-utils";

describe("Elite Redux Form-Changing Abilities & Fan Primals Audit", () => {
  beforeAll(() => {
    initSpecies();
    initEliteReduxCustomSpecies();
    injectAllErMegaForms();
    initEliteReduxErCustomFormChanges();
    initEliteReduxFormChanges();
    initPokemonForms();
  });

  it("wires Zygarde 50% and 10% Power Construct edges alongside 50-pc/10-pc", () => {
    const edges = pokemonFormChanges[SpeciesId.ZYGARDE] ?? [];
    expect(
      edges.some(e => e.preFormKey === "50" && e.formKey === "complete" && e.findTrigger(SpeciesFormChangeAbilityTrigger)),
    ).toBe(true);
    expect(
      edges.some(e => e.preFormKey === "10" && e.formKey === "10-complete" && e.findTrigger(SpeciesFormChangeAbilityTrigger)),
    ).toBe(true);
  });

  it("injects Mega Zygarde onto playable SpeciesId.ZYGARDE with Zygardite edges", () => {
    const zygarde = getPokemonSpecies(SpeciesId.ZYGARDE);
    const megaForm = zygarde.forms.find(f => f.formKey === "mega");
    expect(megaForm).toBeDefined();
    expect(megaForm?.isUnobtainable).toBe(false);
    // Crushing Jaw (ER 978)
    expect(megaForm?.ability1).toBe(mapErAbilityId(978));

    const edges = pokemonFormChanges[SpeciesId.ZYGARDE] ?? [];
    for (const preKey of ["50", "10", "50-pc", "10-pc", "complete", "10-complete"]) {
      const edge = edges.find(e => e.preFormKey === preKey && e.formKey === "mega");
      const trigger = edge?.findTrigger(SpeciesFormChangeItemTrigger) as SpeciesFormChangeItemTrigger | undefined;
      expect(trigger?.item).toBe(FormChangeItem.ZYGARDITE);
    }
  });

  it("injects Slaking Mega Ape Shift ('transformed') onto SpeciesId.SLAKING with bidirectional mega <-> transformed edges", () => {
    const slaking = getPokemonSpecies(SpeciesId.SLAKING);
    const apeShift = slaking.forms.find(f => f.formKey === "transformed");
    expect(apeShift).toBeDefined();
    // Ape Shift innate (ER 734)
    expect(apeShift?.getPassiveAbilities()).toContain(mapErAbilityId(734));

    const edges = pokemonFormChanges[SpeciesId.SLAKING] ?? [];
    expect(
      edges.some(e => e.preFormKey === "mega" && e.formKey === "transformed" && e.findTrigger(SpeciesFormChangeManualTrigger)),
    ).toBe(true);
    expect(
      edges.some(e => e.preFormKey === "transformed" && e.formKey === "mega" && e.findTrigger(SpeciesFormChangeManualTrigger)),
    ).toBe(true);
  });

  it("preserves Lumbering Sloth Engulfed real ER abilities and Pyromancy innate (ER 270)", () => {
    const slothId = ER_ID_MAP.species[1049];
    const sloth = getPokemonSpecies(slothId as SpeciesId);
    const engulfed = sloth.forms.find(f => f.formKey === "engulfed");
    expect(engulfed).toBeDefined();
    expect(engulfed?.ability1).toBe(mapErAbilityId(358));
    expect(engulfed?.getPassiveAbilities()).toContain(mapErAbilityId(270));
  });

  it("wires Chesnaught Battle Bond -> Clemont and Delphox Battle Bond -> Serena", () => {
    const chesId = ER_ID_MAP.species[1860];
    const ches = getPokemonSpecies(chesId as SpeciesId);
    expect(ches.forms.some(f => f.formKey === "clemont")).toBe(true);
    expect(
      (pokemonFormChanges[chesId] ?? []).some(
        e => e.preFormKey === "" && e.formKey === "clemont" && e.findTrigger(SpeciesFormChangeAbilityTrigger),
      ),
    ).toBe(true);

    const delId = ER_ID_MAP.species[1862];
    const del = getPokemonSpecies(delId as SpeciesId);
    expect(del.forms.some(f => f.formKey === "serena")).toBe(true);
    expect(
      (pokemonFormChanges[delId] ?? []).some(
        e => e.preFormKey === "" && e.formKey === "serena" && e.findTrigger(SpeciesFormChangeAbilityTrigger),
      ),
    ).toBe(true);
  });

  it("wires Aegislash Redux & Mega Aegislash Redux Stance Change forms and triggers", () => {
    const aegiId = ER_ID_MAP.species[2509];
    const aegi = getPokemonSpecies(aegiId as SpeciesId);
    expect(aegi.forms.some(f => f.formKey === "blade")).toBe(true);
    expect(aegi.forms.some(f => f.formKey === "mega-blade")).toBe(true);

    const edges = pokemonFormChanges[aegiId] ?? [];
    expect(edges.some(e => e.preFormKey === "" && e.formKey === "blade" && e.findTrigger(SpeciesFormChangePreMoveTrigger))).toBe(true);
    expect(edges.some(e => e.preFormKey === "blade" && e.formKey === "" && e.findTrigger(SpeciesFormChangeActiveTrigger))).toBe(true);
    expect(edges.some(e => e.preFormKey === "mega" && e.formKey === "mega-blade" && e.findTrigger(SpeciesFormChangePreMoveTrigger))).toBe(true);
    expect(edges.some(e => e.preFormKey === "mega-blade" && e.formKey === "mega" && e.findTrigger(SpeciesFormChangeActiveTrigger))).toBe(true);
  });

  it("wires Mimikyu Apex -> Rayquaza (primal) via Phantom Meteor and keeps Fan Primals reachable", () => {
    const mimikyuApexId = ER_ID_MAP.species[2638];
    const mimikyuApex = getPokemonSpecies(mimikyuApexId as SpeciesId);
    expect(mimikyuApex.forms.some(f => f.formKey === "primal")).toBe(true);
    const mimikyuEdge = (pokemonFormChanges[mimikyuApexId] ?? []).find(
      e => e.preFormKey === "" && e.formKey === "primal",
    );
    expect((mimikyuEdge?.findTrigger(SpeciesFormChangeItemTrigger) as SpeciesFormChangeItemTrigger | undefined)?.item).toBe(
      FormChangeItem.PHANTOM_METEOR,
    );

    // Fan Primals: Snorlax, Espeon, Victini
    for (const [spId, expectedOrb] of [
      [SpeciesId.SNORLAX, FormChangeItem.SNORLAX_ORB],
      [SpeciesId.ESPEON, FormChangeItem.GALACTIC_ORB],
      [SpeciesId.VICTINI, FormChangeItem.VICTINI_ORB],
    ] as const) {
      const edge = (pokemonFormChanges[spId] ?? []).find(e => e.preFormKey === "" && e.formKey === "primal");
      expect((edge?.findTrigger(SpeciesFormChangeItemTrigger) as SpeciesFormChangeItemTrigger | undefined)?.item).toBe(expectedOrb);
    }
  });

  it("wires Polartic -> Polartic Bluemoon via Blue Moon Orb with real ER abilities and innates", () => {
    const polarticId = ER_ID_MAP.species[1031];
    const polartic = getPokemonSpecies(polarticId as SpeciesId);
    const bluemoon = polartic.forms.find(f => f.formKey === "bluemoon");
    expect(bluemoon).toBeDefined();
    expect(bluemoon?.isUnobtainable).toBe(false);
    // Last Stand innate (ER 634)
    expect(bluemoon?.getPassiveAbilities()).toContain(mapErAbilityId(634));

    const edge = (pokemonFormChanges[polarticId] ?? []).find(
      e => e.preFormKey === "" && e.formKey === "bluemoon",
    );
    expect((edge?.findTrigger(SpeciesFormChangeItemTrigger) as SpeciesFormChangeItemTrigger | undefined)?.item).toBe(
      FormChangeItem.BLUE_MOON_ORB,
    );
  });
});
