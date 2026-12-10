/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ER_LICKILICKING_SPECIES_ID } from "#data/elite-redux/er-fakemon-pitch-species";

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
];
