/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { MANUAL_COMPOSITE_PARTS } from "#data/elite-redux/abilities/composite-newcomers";
import { ER_FAKEMON_PITCH_ABILITIES } from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { ER_FAKEMON_PITCH_SPECIES } from "#data/elite-redux/er-fakemon-pitch-species";
import { isErLockedForm, isErLockedSpecies } from "#data/elite-redux/er-locked-species";
import {
  isGatedNewPokemonAbilityId,
  isGatedNewPokemonFormSlug,
  isGatedNewPokemonStoneName,
  resolveNewPokemonContentEnabled,
} from "#data/elite-redux/er-new-pokemon-gate";
import { ER_NEWCOMER_FORMS } from "#data/elite-redux/er-newcomer-forms";
import { FormChangeItem } from "#enums/form-change-item";
import { describe, expect, it } from "vitest";

describe("new Pokemon release gate", () => {
  it("fails closed for deployed builds and defaults on only for development/test", () => {
    expect(resolveNewPokemonContentEnabled(undefined, "standalone")).toBe(false);
    expect(resolveNewPokemonContentEnabled(undefined, "production")).toBe(false);
    expect(resolveNewPokemonContentEnabled(undefined, "development")).toBe(true);
    expect(resolveNewPokemonContentEnabled(undefined, "test")).toBe(true);
    expect(resolveNewPokemonContentEnabled("on", "standalone")).toBe(true);
    expect(resolveNewPokemonContentEnabled("off", "development")).toBe(false);
  });

  it("covers the added ability, form, and stone bands without gating released content", () => {
    expect(isGatedNewPokemonAbilityId(6004)).toBe(true);
    expect(isGatedNewPokemonAbilityId(6116)).toBe(true);
    expect(isGatedNewPokemonAbilityId(6131)).toBe(true);
    expect(isGatedNewPokemonAbilityId(6199)).toBe(true);
    expect(isGatedNewPokemonAbilityId(6200)).toBe(true);
    expect(isGatedNewPokemonAbilityId(6299)).toBe(true);
    expect(isGatedNewPokemonAbilityId(6300)).toBe(false);
    expect(isGatedNewPokemonFormSlug("typhlosion_mega_y")).toBe(true);
    expect(isGatedNewPokemonFormSlug("ariados_mega")).toBe(true);
    expect(isGatedNewPokemonAbilityId(5998)).toBe(false);
    expect(isGatedNewPokemonFormSlug("raichu_alolan_mega_female")).toBe(true);
    expect(isGatedNewPokemonFormSlug("fidough_partner_mega")).toBe(false);
    expect(isGatedNewPokemonStoneName("ALORAICHUNITE")).toBe(true);
    expect(isGatedNewPokemonStoneName("FIDOUGHITE")).toBe(false);
  });

  // Forms that shipped before the August 2026 roster, or whose art and stone did. Anything else in ER_NEWCOMER_FORMS must be gated.
  const RELEASED_FORM_SLUGS = [
    "xerneas_mega",
    "parasect_mega",
    "hydreigon_mega_x",
    "shuckle_mega_y",
    "electivire_mega_x",
    "jumpluff_mega",
    "minun_mega",
    "plusle_mega",
    "regigigas_primal",
    "mew_primal",
    "skarmory_mega_z",
    "dragonite_mega_z",
    "lucario_mega_z",
    "mega_kingdra_y",
    "duraludon_partner_mega",
    "fidough_partner",
    "fidough_partner_mega",
    "metagross_battle_bond",
    "yveltal_mega_z",
    "luxray_mega_y",
    "pikachu_partner_mega",
    "eevee_partner_mega",
    "meowth_partner",
    "meowth_partner_mega",
  ];

  it("every newcomer form is either gated or on the released list, and its stone follows the form", () => {
    for (const def of ER_NEWCOMER_FORMS) {
      const gated = isGatedNewPokemonFormSlug(def.slug);
      expect(gated !== RELEASED_FORM_SLUGS.includes(def.slug), `${def.slug}: gated or released, not both`).toBe(true);
      if (def.item !== undefined) {
        expect(isGatedNewPokemonStoneName(FormChangeItem[def.item]), `${def.slug} stone`).toBe(gated);
      }
    }
  });

  it("every pitch and composite ability id is inside the gated band", () => {
    const ids = [
      ...ER_FAKEMON_PITCH_ABILITIES.map(a => a.pokerogueId),
      ...Object.values(MANUAL_COMPOSITE_PARTS).map(c => c.id),
    ];
    expect(ids.filter(id => id > 6003 && !isGatedNewPokemonAbilityId(id))).toEqual([]);
    expect(ER_FAKEMON_PITCH_ABILITIES.every(a => isGatedNewPokemonAbilityId(a.pokerogueId))).toBe(true);
  });

  it("pins the locked rows", () => {
    expect(ER_FAKEMON_PITCH_SPECIES.filter(d => d.locked).map(d => d.slug)).toEqual(["lickilicking"]);
    expect(ER_NEWCOMER_FORMS.filter(d => d.locked).map(d => d.slug)).toEqual(["typhlosion_mega_y"]);
    for (const def of ER_FAKEMON_PITCH_SPECIES) {
      expect(isErLockedSpecies(def.id), def.slug).toBe(def.locked === true);
    }
    for (const def of ER_NEWCOMER_FORMS) {
      expect(isErLockedForm(def.baseSpecies, def.formKey), def.slug).toBe(def.locked === true);
    }
  });
});
