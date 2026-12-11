/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  ER_BEFUDDLED_BEAST_SPECIES_ID,
  ER_BRUTAL_TALON_SPECIES_ID,
  ER_BURROWING_BASTION_SPECIES_ID,
  ER_CHIMELODY_SPECIES_ID,
  ER_CLOCKWORK_LEAVANNY_SPECIES_ID,
  ER_CLOCKWORK_SEWADDLE_SPECIES_ID,
  ER_CLOCKWORK_SWADLOON_SPECIES_ID,
  ER_COSMOINK_SPECIES_ID,
  ER_CRETEROR_SPECIES_ID,
  ER_CROOKEGOON_SPECIES_ID,
  ER_DRAGAPULT_REDUX_SPECIES_ID,
  ER_DRAGORAIN_SPECIES_ID,
  ER_DRAKLOAK_REDUX_SPECIES_ID,
  ER_DREEPY_REDUX_SPECIES_ID,
  ER_EMBERTUFF_SPECIES_ID,
  ER_FRENZIED_JAWS_SPECIES_ID,
  ER_FURANT_SPECIES_ID,
  ER_GEISTUFF_SPECIES_ID,
  ER_GHOLDENDOUGH_SPECIES_ID,
  ER_GHOULISH_GASH_SPECIES_ID,
  ER_GIMMIBREAD_CHEST_SPECIES_ID,
  ER_GIMMIBREAD_ROAMING_SPECIES_ID,
  ER_GOROCHU_SPECIES_ID,
  ER_GOURGRENADE_SPECIES_ID,
  ER_HYDRANEA_SPECIES_ID,
  ER_KAMIGUTORA_SPECIES_ID,
  ER_KURSTRAW_SPECIES_ID,
  ER_LARVESTA_VERDANT_SPECIES_ID,
  ER_LICKILICKING_SPECIES_ID,
  ER_MANIDAMOTH_PREEVO_SPECIES_ID,
  ER_MANIDAMOTH_SPECIES_ID,
  ER_MAROWRAITH_SPECIES_ID,
  ER_MISSINGNO_REDUX_SPECIES_ID,
  ER_PERSISTING_POLYP_SPECIES_ID,
  ER_PROTOCEROPS_SPECIES_ID,
  ER_PUMPKABOOM_SPECIES_ID,
  ER_QWILSHARK_SPECIES_ID,
  ER_REGIONAL_SKELEDIRGE_SPECIES_ID,
  ER_SAVAGE_SNAP_SPECIES_ID,
  ER_SCAROW_SPECIES_ID,
  ER_THUNDERPUFF_SPECIES_ID,
  ER_TROPIUS_MIRAGEA_SPECIES_ID,
  ER_VOLCARONA_VERDANT_SPECIES_ID,
  ER_WARWOLF_SPECIES_ID,
  ER_WOLFMAN_SPECIES_ID,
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
    label: "Regional Skeledirge",
    members: [{ speciesId: ER_REGIONAL_SKELEDIRGE_SPECIES_ID, name: "Regional Skeledirge" }],
  },
  { label: "Chimelody", members: [{ speciesId: ER_CHIMELODY_SPECIES_ID, name: "Chimelody" }] },
  // Existing form with a different kit: waiting on the user's decision, not changed.
  {
    label: "Onix Partner (locked)",
    members: [{ speciesId: SpeciesId.ONIX, formKey: "partner", name: "Onix Partner" }],
  },
  { label: "Persisting Polyp", members: [{ speciesId: ER_PERSISTING_POLYP_SPECIES_ID, name: "Persisting Polyp" }] },
  { label: "Embertuff", members: [{ speciesId: ER_EMBERTUFF_SPECIES_ID, name: "Embertuff" }] },
  { label: "Qwilshark", members: [{ speciesId: ER_QWILSHARK_SPECIES_ID, name: "Qwilshark" }] },
  { label: "Norowara (Kurstraw)", members: [{ speciesId: ER_KURSTRAW_SPECIES_ID, name: "Kurstraw" }] },
  {
    label: "Typhlosion Mega Y (locked)",
    members: [{ speciesId: SpeciesId.TYPHLOSION, formKey: "mega-y", name: "Typhlosion Mega Y" }],
  },
  { label: "Marowraith", members: [{ speciesId: ER_MAROWRAITH_SPECIES_ID, name: "Marowraith" }] },
  { label: "Furant", members: [{ speciesId: ER_FURANT_SPECIES_ID, name: "Furant" }] },
  {
    label: "Ariados Mega",
    members: [{ speciesId: SpeciesId.ARIADOS, formKey: "mega", name: "Ariados Mega" }],
  },
  {
    label: "Manidamoth pre-evolution line",
    members: [
      { speciesId: ER_MANIDAMOTH_PREEVO_SPECIES_ID, name: "Manidacoon" },
      { speciesId: ER_MANIDAMOTH_SPECIES_ID, name: "Manidamoth" },
    ],
  },
  { label: "Scarow", members: [{ speciesId: ER_SCAROW_SPECIES_ID, name: "Scarow" }] },
  // Batch 1.
  {
    label: "Magmortar Mega Y",
    members: [{ speciesId: SpeciesId.MAGMORTAR, formKey: "mega-y", name: "Magmortar Mega Y" }],
  },
  {
    label: "Pumpkaboom line",
    members: [
      { speciesId: ER_PUMPKABOOM_SPECIES_ID, name: "Pumpkaboom" },
      { speciesId: ER_GOURGRENADE_SPECIES_ID, name: "Gourgrenade" },
    ],
  },
  {
    label: "Mega Vanilluxe X",
    members: [{ speciesId: SpeciesId.VANILLUXE, formKey: "mega-x", name: "Mega Vanilluxe X" }],
  },
  {
    label: "Tinkaton Mega Y",
    members: [{ speciesId: SpeciesId.TINKATON, formKey: "mega-y", name: "Tinkaton Mega Y" }],
  },
  {
    label: "Oricorio Copycat Style",
    members: [{ speciesId: SpeciesId.ORICORIO, formKey: "copycat", name: "Oricorio Copycat Style" }],
  },
  {
    label: "Oricorio Punk Style",
    members: [{ speciesId: SpeciesId.ORICORIO, formKey: "punk", name: "Oricorio Punk Style" }],
  },
  { label: "Thunderpuff", members: [{ speciesId: ER_THUNDERPUFF_SPECIES_ID, name: "Thunderpuff" }] },
  { label: "Brutal Talon", members: [{ speciesId: ER_BRUTAL_TALON_SPECIES_ID, name: "Brutal Talon" }] },
  {
    label: "Befuddled Beast",
    members: [{ speciesId: ER_BEFUDDLED_BEAST_SPECIES_ID, name: "Befuddled Beast" }],
  },
  {
    label: "Dreepy Redux line",
    members: [
      { speciesId: ER_DREEPY_REDUX_SPECIES_ID, name: "Dreepy Redux" },
      { speciesId: ER_DRAKLOAK_REDUX_SPECIES_ID, name: "Drakloak Redux" },
      { speciesId: ER_DRAGAPULT_REDUX_SPECIES_ID, name: "Dragapult Redux" },
    ],
  },
  { label: "Savage Snap (locked)", members: [{ speciesId: ER_SAVAGE_SNAP_SPECIES_ID, name: "Savage Snap" }] },
  {
    label: "Mimikyu Mega",
    members: [{ speciesId: SpeciesId.MIMIKYU, formKey: "mega", name: "Mimikyu Mega" }],
  },
  {
    label: "Mega Porygon-Z",
    members: [{ speciesId: SpeciesId.PORYGON_Z, formKey: "mega", name: "Mega Porygon-Z" }],
  },
  // Batch 2.
  { label: "Frenzied-Jaws (locked)", members: [{ speciesId: ER_FRENZIED_JAWS_SPECIES_ID, name: "Frenzied-Jaws" }] },
  {
    label: "Creteror line",
    members: [
      { speciesId: ER_CRETEROR_SPECIES_ID, name: "Creteror" },
      { speciesId: ER_PROTOCEROPS_SPECIES_ID, name: "Protocerops" },
    ],
  },
  {
    label: "Mega Lopunny Z",
    members: [{ speciesId: SpeciesId.LOPUNNY, formKey: "mega-z", name: "Mega Lopunny Z" }],
  },
  { label: "Geistuff", members: [{ speciesId: ER_GEISTUFF_SPECIES_ID, name: "Geistuff" }] },
  {
    label: "Magmortar Mega X",
    members: [{ speciesId: SpeciesId.MAGMORTAR, formKey: "mega-x", name: "Magmortar Mega X" }],
  },
  { label: "Cosmoink", members: [{ speciesId: ER_COSMOINK_SPECIES_ID, name: "Cosmoink" }] },
  {
    label: "Mega Arcanine X",
    members: [{ speciesId: SpeciesId.ARCANINE, formKey: "mega-x", name: "Mega Arcanine X" }],
  },
  { label: "Gorochu", members: [{ speciesId: ER_GOROCHU_SPECIES_ID, name: "Gorochu" }] },
  {
    label: "Gimmibread line",
    members: [
      { speciesId: ER_GIMMIBREAD_CHEST_SPECIES_ID, name: "Gimmibread (Chest)" },
      { speciesId: ER_GIMMIBREAD_ROAMING_SPECIES_ID, name: "Gimmibread (Roaming)" },
      { speciesId: ER_GHOLDENDOUGH_SPECIES_ID, name: "Gholdendough" },
    ],
  },
  {
    label: "MissingNo Redux",
    members: [
      { speciesId: ER_MISSINGNO_REDUX_SPECIES_ID, name: "MissingNo Redux" },
      { speciesId: ER_MISSINGNO_REDUX_SPECIES_ID, formKey: "ghost-normal", name: "MissingNo Redux (Ghost/Normal)" },
      { speciesId: ER_MISSINGNO_REDUX_SPECIES_ID, formKey: "dark-steel", name: "MissingNo Redux (Dark/Steel)" },
      { speciesId: ER_MISSINGNO_REDUX_SPECIES_ID, formKey: "flying-ground", name: "MissingNo Redux (Flying/Ground)" },
      { speciesId: ER_MISSINGNO_REDUX_SPECIES_ID, formKey: "bug-water", name: "MissingNo Redux (Bug/Water)" },
      {
        speciesId: ER_MISSINGNO_REDUX_SPECIES_ID,
        formKey: "electric-fighting",
        name: "MissingNo Redux (Electric/Fighting)",
      },
    ],
  },
  { label: "Burrowing Bastion", members: [{ speciesId: ER_BURROWING_BASTION_SPECIES_ID, name: "Burrowing Bastion" }] },
  {
    label: "Wolfman line",
    members: [
      { speciesId: ER_WOLFMAN_SPECIES_ID, name: "Wolfman" },
      { speciesId: ER_WARWOLF_SPECIES_ID, name: "Warwolf" },
    ],
  },
  // Batch 3.
  { label: "Crookegoon", members: [{ speciesId: ER_CROOKEGOON_SPECIES_ID, name: "Crookegoon" }] },
  {
    label: "Mega Togekiss",
    members: [{ speciesId: SpeciesId.TOGEKISS, formKey: "mega", name: "Mega Togekiss" }],
  },
  {
    label: "Kamigutora line",
    members: [
      { speciesId: ER_KAMIGUTORA_SPECIES_ID, name: "Kamigutora (Playful Form)" },
      { speciesId: ER_KAMIGUTORA_SPECIES_ID, formKey: "rumbling", name: "Kamigutora (Rumbling Form)" },
    ],
  },
  {
    label: "Oricorio Diva Style",
    members: [{ speciesId: SpeciesId.ORICORIO, formKey: "diva", name: "Oricorio Diva Style" }],
  },
  { label: "Dragorain", members: [{ speciesId: ER_DRAGORAIN_SPECIES_ID, name: "Dragorain" }] },
  { label: "Ghoulish Gash", members: [{ speciesId: ER_GHOULISH_GASH_SPECIES_ID, name: "Ghoulish Gash" }] },
  {
    label: "Oricorio Capoeira Style",
    members: [{ speciesId: SpeciesId.ORICORIO, formKey: "capoeira", name: "Oricorio Capoeira Style" }],
  },
  {
    label: "Tropius (Miragea Form)",
    members: [{ speciesId: ER_TROPIUS_MIRAGEA_SPECIES_ID, name: "Tropius (Miragea Form)" }],
  },
  {
    label: "Larvesta Verdant line",
    members: [
      { speciesId: ER_LARVESTA_VERDANT_SPECIES_ID, name: "Larvesta Verdant" },
      { speciesId: ER_VOLCARONA_VERDANT_SPECIES_ID, name: "Volcarona Verdant" },
      { speciesId: ER_VOLCARONA_VERDANT_SPECIES_ID, formKey: "mega", name: "Volcarona Mega (Verdant Region)" },
    ],
  },
  {
    label: "Clockwork Sewaddle line",
    members: [
      { speciesId: ER_CLOCKWORK_SEWADDLE_SPECIES_ID, name: "Clockwork Sewaddle" },
      { speciesId: ER_CLOCKWORK_SWADLOON_SPECIES_ID, name: "Clockwork Swadloon" },
      { speciesId: ER_CLOCKWORK_LEAVANNY_SPECIES_ID, name: "Clockwork Leavanny" },
      { speciesId: ER_CLOCKWORK_LEAVANNY_SPECIES_ID, formKey: "mega", name: "Clockwork Leavanny Mega" },
    ],
  },
  {
    label: "Arboliva Mega",
    members: [{ speciesId: SpeciesId.ARBOLIVA, formKey: "mega", name: "Arboliva Mega" }],
  },
  {
    label: "Clawitzer Mega",
    members: [{ speciesId: SpeciesId.CLAWITZER, formKey: "mega", name: "Clawitzer Mega" }],
  },
  {
    label: "Hydranea",
    members: [
      { speciesId: SpeciesId.SUNFLORA, name: "Sunflora" },
      { speciesId: ER_HYDRANEA_SPECIES_ID, name: "Hydranea" },
    ],
  },
  {
    label: "Mega Meganium Y",
    members: [{ speciesId: SpeciesId.MEGANIUM, formKey: "mega-y", name: "Mega Meganium Y" }],
  },
];
