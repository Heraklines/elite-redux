/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  ER_CHIMELODY_SPECIES_ID,
  ER_EMBERTUFF_SPECIES_ID,
  ER_FURANT_SPECIES_ID,
  ER_KURSTRAW_SPECIES_ID,
  ER_LICKILICKING_SPECIES_ID,
  ER_MANIDAMOTH_PREEVO_SPECIES_ID,
  ER_MANIDAMOTH_SPECIES_ID,
  ER_MAROWRAITH_SPECIES_ID,
  ER_PERSISTING_POLYP_SPECIES_ID,
  ER_QWILSHARK_SPECIES_ID,
  ER_REGIONAL_SKELEDIRGE_SPECIES_ID,
  ER_SCAROW_SPECIES_ID,
} from "#data/elite-redux/er-fakemon-pitch-species";
import { SpeciesId } from "#enums/species-id";

export interface GigatriageReviewMember {
  /** Species id (custom ids >= 10000 are fine). */
  speciesId: number;
  /** pokerogue form key ("mega", "mega-x", "partner", ...); omit for the base form. */
  formKey?: string;
  /** Display name, used in the scenario description. */
  name: string;
}

export interface GigatriageReviewLine {
  /** Scenario label suffix: shown as "Gigatriage: <label>" in the title-menu Dev Scenarios list. */
  label: string;
  /** Up to 6 members. Player party = the members, wild foe = the first member. */
  members: GigatriageReviewMember[];
}

/**
 * Review lines for the Fakemon batches. APPEND new lines at the end of this array, one per
 * evolution line (or mega/form set). Nothing else needs touching: gigatriage-review.ts builds two
 * scenarios per line (normal + shiny) and registers their menu labels.
 */
export const GIGATRIAGE_REVIEW_LINES: GigatriageReviewLine[] = [
  {
    label: "Lickilicking",
    members: [{ speciesId: ER_LICKILICKING_SPECIES_ID, name: "Lickilicking" }],
  },
  // Batch 0. "(locked)" = dev spawn only (unfinished line or missing sprites).
  {
    label: "Regional Skeledirge (locked)",
    members: [{ speciesId: ER_REGIONAL_SKELEDIRGE_SPECIES_ID, name: "Regional Skeledirge" }],
  },
  { label: "Chimelody (locked)", members: [{ speciesId: ER_CHIMELODY_SPECIES_ID, name: "Chimelody" }] },
  // Existing form with a different kit: waiting on the user's decision, not changed.
  {
    label: "Onix Partner (locked)",
    members: [{ speciesId: SpeciesId.ONIX, formKey: "partner", name: "Onix Partner" }],
  },
  { label: "Persisting Polyp", members: [{ speciesId: ER_PERSISTING_POLYP_SPECIES_ID, name: "Persisting Polyp" }] },
  { label: "Embertuff (locked)", members: [{ speciesId: ER_EMBERTUFF_SPECIES_ID, name: "Embertuff" }] },
  { label: "Qwilshark (locked)", members: [{ speciesId: ER_QWILSHARK_SPECIES_ID, name: "Qwilshark" }] },
  { label: "Norowara (Kurstraw) (locked)", members: [{ speciesId: ER_KURSTRAW_SPECIES_ID, name: "Kurstraw" }] },
  {
    label: "Typhlosion Mega Y (locked)",
    members: [{ speciesId: SpeciesId.TYPHLOSION, formKey: "mega-y", name: "Typhlosion Mega Y" }],
  },
  { label: "Marowraith", members: [{ speciesId: ER_MAROWRAITH_SPECIES_ID, name: "Marowraith" }] },
  { label: "Furant (locked)", members: [{ speciesId: ER_FURANT_SPECIES_ID, name: "Furant" }] },
  {
    label: "Ariados Mega (locked)",
    members: [{ speciesId: SpeciesId.ARIADOS, formKey: "mega", name: "Ariados Mega" }],
  },
  {
    label: "Manidamoth pre-evolution line (locked)",
    members: [
      { speciesId: ER_MANIDAMOTH_PREEVO_SPECIES_ID, name: "Manidamoth Pre-Evolution" },
      { speciesId: ER_MANIDAMOTH_SPECIES_ID, name: "Manidamoth" },
    ],
  },
  { label: "Scarow (locked)", members: [{ speciesId: ER_SCAROW_SPECIES_ID, name: "Scarow" }] },
];
