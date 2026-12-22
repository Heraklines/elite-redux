/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { EVOLVE_MOVE } from "#app/constants";
import { speciesEggMoves } from "#balance/moves/egg-moves";
import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import { EvolutionItem, pokemonEvolutions, SpeciesEvolution, SpeciesFormEvolution } from "#balance/pokemon-evolutions";
import { speciesEggTiers } from "#balance/species-egg-tiers";
import { speciesStarterCosts } from "#balance/starters";
import { tmSpecies } from "#balance/tm-species-map";
import { speciesTmMoves } from "#balance/tms";
import { registerErEditorMon } from "#data/elite-redux/init-elite-redux-custom-species";
import { isNewPokemonContentEnabled } from "#data/elite-redux/er-new-pokemon-gate";
import { lockErSpecies } from "#data/elite-redux/er-locked-species";
import { EggTier } from "#enums/egg-type";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import {
  ER_AC_DC_ABILITY_ID,
  ER_ALWAYS_SUNNY_ABILITY_ID,
  ER_FIELDS_OF_POSIES_ABILITY_ID,
  ER_PERENNIAL_ABILITY_ID,
  ER_APPARITION_ABILITY_ID,
  ER_BOMBARDIER_ABILITY_ID,
  ER_BOOBY_TRAP_ABILITY_ID,
  ER_CATACLYSM_ABILITY_ID,
  ER_CLUSTER_BOMB_ABILITY_ID,
  ER_CLOAKED_HUNTER_ABILITY_ID,
  ER_PHANTOM_EATER_ABILITY_ID,
  ER_DITZY_ABILITY_ID,
  ER_DYNAMIGHT_ABILITY_ID,
  ER_ENCHANTRESS_ABILITY_ID,
  ER_FALCON_KICK_ABILITY_ID,
  ER_FORMLESS_KICK_ABILITY_ID,
  ER_HARBINGER_MANIDAMOTH_ABILITY_ID,
  ER_JET_ENGINE_ABILITY_ID,
  ER_JINX_ABILITY_ID,
  ER_KEELBACK_ABILITY_ID,
  ER_KING_OF_BEASTS_ABILITY_ID,
  ER_LEG_SWEEP_ABILITY_ID,
  ER_MAELSTROM_ABILITY_ID,
  ER_REIMBURST_ABILITY_ID,
  ER_SHARP_SHOOTER_ABILITY_ID,
  ER_SNAPPING_JAWS_ABILITY_ID,
  ER_SWAMPBORN_ABILITY_ID,
  ER_BONECHILL_ABILITY_ID,
  ER_COLLECTOR_ABILITY_ID,
  ER_CRYPTOGLYPH_ABILITY_ID,
  ER_CUTENESS_AGGRESSION_ABILITY_ID,
  ER_DECEPTIVELY_CUTE_ABILITY_ID,
  ER_DETACH_ABILITY_ID,
  ER_DRAGONS_JAWS_ABILITY_ID,
  ER_FALSE_CUTENESS_ABILITY_ID,
  ER_GOOD_AS_DOUGH_ABILITY_ID,
  ER_HEFTY_ABILITY_ID,
  ER_HORNSWOGGLE_ABILITY_ID,
  ER_HUNTER_OF_THE_SEA_AND_SKY_ABILITY_ID,
  ER_MENACING_GAZE_ABILITY_ID,
  ER_PHOTOSYNTHESIS_INNATE_ABILITY_ID,
  ER_PINSTRESS_ABILITY_ID,
  ER_POLAR_HUNTER_ABILITY_ID,
  ER_SHOCK_AND_AWW_ABILITY_ID,
  ER_SIX_FEET_UNDER_ABILITY_ID,
  ER_TINKERER_ABILITY_ID,
  ER_TREPANNING_ABILITY_ID,
  ER_UNCANNY_ABILITY_ID,
} from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { AbilityId } from "#enums/ability-id";

/** Append-only species ids for the Discord fakemon-pitch roster (2026-08). */
export const ER_TREMBURR_SPECIES_ID = 70033;
export const ER_GURDURUR_SPECIES_ID = 70034;
export const ER_CONKAPITATOR_SPECIES_ID = 70035;
export const ER_DIPPOWDOWN_SPECIES_ID = 70036;
export const ER_JUSTYKE_SPECIES_ID = 70037;
export const ER_EQUILIBRA_SPECIES_ID = 70038;
export const ER_LICKILICKING_SPECIES_ID = 70039;
export const ER_MANGLING_BLADE_SPECIES_ID = 70040;
export const ER_OCTILLERY_REDUX_SPECIES_ID = 70041;
export const ER_SNUGLETT_SPECIES_ID = 70042;
export const ER_SNUGTRIO_SPECIES_ID = 70043;
export const ER_PENTASNUG_SPECIES_ID = 70044;
export const ER_POWER_PLANT_SPECIES_ID = 70045;
export const ER_PYROTHON_SPECIES_ID = 70046;
export const ER_PONYTA_REDUX_SPECIES_ID = 70047;
export const ER_RAPIDASH_REDUX_SPECIES_ID = 70048;
export const ER_VOLTRIEVER_SPECIES_ID = 70049;
export const ER_WAILBORE_SPECIES_ID = 70050;

/** New standalone 70051-70057 pitch species ids. Existing 70020+ newcomers stay canonical. */
export const ER_MISHAMANUS_SPECIES_ID = 70051;
export const ER_FALINKS_CONVERGENT_SPECIES_ID = 70052;
export const ER_IRON_STREAM_SPECIES_ID = 70053;
export const ER_SLABBERIGUS_SPECIES_ID = 70054;
export const ER_TAGELA_SPECIES_ID = 70055;
export const ER_INTANGROWTH_SPECIES_ID = 70056;
export const ER_LILLIGANT_VERDANT_SPECIES_ID = 70057;
export const ER_VANTARROW_SPECIES_ID = 70058;
export const ER_CHROMIGHTY_SPECIES_ID = 70059;
export const ER_TEMPORAL_SKULL_SPECIES_ID = 70060;
export const ER_QUAKERSBY_SPECIES_ID = 70061;
export const ER_GUZZLORD_M_SPECIES_ID = 70062;

/**
 * Gigatriage batch 0 (2026-12). Ids come from the reserved block 70100-70199; append-only, take the next free id.
 * A row is `locked` only while it carries `locked: true` (see er-locked-species.ts); today that is Lickilicking.
 */
export const ER_REGIONAL_SKELEDIRGE_SPECIES_ID = 70100;
export const ER_CHIMELODY_SPECIES_ID = 70101;
export const ER_PERSISTING_POLYP_SPECIES_ID = 70102;
export const ER_EMBERTUFF_SPECIES_ID = 70103;
export const ER_QWILSHARK_SPECIES_ID = 70104;
export const ER_KURSTRAW_SPECIES_ID = 70105;
export const ER_MAROWRAITH_SPECIES_ID = 70106;
export const ER_FURANT_SPECIES_ID = 70107;
export const ER_MANIDAMOTH_SPECIES_ID = 70108;
export const ER_MANIDAMOTH_PREEVO_SPECIES_ID = 70109;
export const ER_SCAROW_SPECIES_ID = 70110;

/** Gigatriage batch 1 (2026-12). */
export const ER_PUMPKABOOM_SPECIES_ID = 70111;
export const ER_GOURGRENADE_SPECIES_ID = 70112;
export const ER_DREEPY_REDUX_SPECIES_ID = 70113;
export const ER_DRAKLOAK_REDUX_SPECIES_ID = 70114;
export const ER_DRAGAPULT_REDUX_SPECIES_ID = 70115;
export const ER_THUNDERPUFF_SPECIES_ID = 70116;
export const ER_BRUTAL_TALON_SPECIES_ID = 70117;
export const ER_BEFUDDLED_BEAST_SPECIES_ID = 70118;
export const ER_SAVAGE_SNAP_SPECIES_ID = 70119;

/**
 * Gigatriage batch 2 (2026-12). Ids from the same reserved block. Gimmibread (Roaming) is deliberately
 * the LOWER id of the two Gimmibread: both evolve into Gholdendough and the prevolution table keeps the last
 * (highest-id) edge as the line's root, which should be the Chest form.
 */
export const ER_FRENZIED_JAWS_SPECIES_ID = 70120;
export const ER_CRETEROR_SPECIES_ID = 70121;
export const ER_PROTOCEROPS_SPECIES_ID = 70122;
export const ER_GEISTUFF_SPECIES_ID = 70123;
export const ER_COSMOINK_SPECIES_ID = 70124;
export const ER_GOROCHU_SPECIES_ID = 70125;
export const ER_GIMMIBREAD_ROAMING_SPECIES_ID = 70126;
export const ER_GIMMIBREAD_CHEST_SPECIES_ID = 70127;
export const ER_GHOLDENDOUGH_SPECIES_ID = 70128;
export const ER_MISSINGNO_REDUX_SPECIES_ID = 70129;
export const ER_BURROWING_BASTION_SPECIES_ID = 70130;
export const ER_WOLFMAN_SPECIES_ID = 70131;
export const ER_WARWOLF_SPECIES_ID = 70132;

/**
 * Gigatriage batch 3 (2026-12). Ids from the same reserved block.
 */
export const ER_CROOKEGOON_SPECIES_ID = 70133;
export const ER_KAMIGUTORA_SPECIES_ID = 70134;
export const ER_DRAGORAIN_SPECIES_ID = 70135;
export const ER_GHOULISH_GASH_SPECIES_ID = 70136;
export const ER_TROPIUS_MIRAGEA_SPECIES_ID = 70137;
export const ER_LARVESTA_VERDANT_SPECIES_ID = 70138;
export const ER_VOLCARONA_VERDANT_SPECIES_ID = 70139;
export const ER_CLOCKWORK_SEWADDLE_SPECIES_ID = 70140;
export const ER_CLOCKWORK_SWADLOON_SPECIES_ID = 70141;
export const ER_CLOCKWORK_LEAVANNY_SPECIES_ID = 70142;

/** Gigatriage round 2 (2026-12): Hydranea (Sunflora's evolution, board line l-1fbc908f). */
export const ER_HYDRANEA_SPECIES_ID = 70143;

interface PitchSpeciesDef {
  readonly id: number;
  readonly name: string;
  readonly slug: string;
  readonly editorConst?: string;
  readonly category?: string;
  readonly types: readonly [PokemonType, ...PokemonType[]];
  readonly stats: readonly [number, number, number, number, number, number];
  readonly actives: readonly [number, number, number];
  readonly innates: readonly [number, number, number];
  readonly weight: number;
  readonly catchRate?: number;
  readonly evolvesFrom?: SpeciesId | number;
  readonly evolveLevel?: number;
  /** Evolves from `evolvesFrom` with this stone, next to the existing edges (Pikachu also gets the Partner form). */
  readonly evolveItem?: EvolutionItem;
  /**
   * The species `evolvesFrom` already reaches with the same stone in vanilla. Elite Redux turns that into a plain
   * level edge for the base form, so a stone edge to it is restored next to this one to make the pair a choice.
   */
  readonly evolveItemAlternative?: SpeciesId;
  /** A second pre-evolution that evolves into this species at the same level (Gimmibread Roaming and Chest). */
  readonly alsoEvolvesFrom?: SpeciesId | number;
  readonly learnsetSource: SpeciesId | number;
  readonly learnsetAdditions?: ReadonlyArray<readonly [number, MoveId]>;
  /** A posted level-up list that replaces the cloned one (TMs still come from `learnsetSource`). */
  readonly learnset?: ReadonlyArray<readonly [number, MoveId]>;
  /** Moves dropped from the cloned learnset and TM list before the additions are added (MissingNo's Mew stand-in). */
  readonly learnsetRemovals?: ReadonlyArray<MoveId>;
  readonly eggTier?: EggTier;
  readonly starterCost?: number;
  readonly eggMoveSource?: SpeciesId | number;
  /** Own egg moves (first three common, 4th rare); used when no other species' list fits. */
  readonly eggMoves?: readonly MoveId[];
  /**
   * Unfinished species: exists for dev tools only. No starterCost/eggTier, no evolution edge into it,
   * and banned from generic pools, wild and trainer rolls (see er-locked-species.ts).
   */
  readonly locked?: true;
}

// The pitch defines final-stage kits. Named pre-evolutions retain that family kit
// so no temporary placeholder abilities leak into save data before evolution.
const CONKAPITATOR_ACTIVES = [5305, 5121, 116] as const; // Malicious / Low Blow / Solid Rock
const CONKAPITATOR_INNATES = [5140, 5454, 5346] as const; // Mineralize / Crust Coat / Jackhammer
const EQUILIBRA_ACTIVES = [6007, 6008, 6009] as const;
const EQUILIBRA_INNATES = [6010, 80, 6011] as const; // Magistrate / Steadfast / Deadly Sentencing
const PENTASNUG_ACTIVES = [5007, 5511, 6026] as const;
const PENTASNUG_INNATES = [5085, 6027, 6022] as const;
const RAPIDASH_REDUX_ACTIVES = [5452, 5049, 182] as const;
const RAPIDASH_REDUX_INNATES = [6034, 5356, 5963] as const;

/**
 * Other legendaries' signature moves that ER's Mew list carries (Lv37 and Lv51 to 71 blocks). MissingNo Redux uses
 * Mew as a stand-in learnset but is not a legendary, so these are stripped from it. Everything else Mew learns stays.
 */
export const MISSINGNO_STRIPPED_LEGEND_MOVES: readonly MoveId[] = [
  MoveId.ROAR_OF_TIME,
  MoveId.SPACIAL_REND,
  MoveId.JUDGMENT,
  MoveId.PSYSTRIKE,
  MoveId.ORIGIN_PULSE,
  MoveId.PRECIPICE_BLADES,
  MoveId.SACRED_FIRE,
  MoveId.SEED_FLARE,
  MoveId.OBLIVION_WING,
  MoveId.DRAGON_ASCENT,
  MoveId.TECHNO_BLAST,
  MoveId.MULTI_ATTACK,
  MoveId.SPECTRAL_THIEF,
  MoveId.SUNSTEEL_STRIKE,
  MoveId.MOONGEIST_BEAM,
  MoveId.PHOTON_GEYSER,
  MoveId.PRISMATIC_LASER,
  MoveId.DARK_VOID,
  MoveId.V_CREATE,
  MoveId.PSYCHO_BOOST,
  MoveId.BOLT_STRIKE,
  MoveId.BLUE_FLARE,
  MoveId.FUSION_BOLT,
  MoveId.FUSION_FLARE,
  MoveId.DIAMOND_STORM,
  MoveId.FLEUR_CANNON,
  MoveId.HYPERSPACE_HOLE,
  MoveId.HYPERSPACE_FURY,
  MoveId.GLACIAL_LANCE,
  MoveId.ASTRAL_BARRAGE,
  MoveId.GEOMANCY,
  MoveId.THOUSAND_ARROWS,
  MoveId.LUNAR_DANCE,
  MoveId.LUNAR_BLESSING,
  MoveId.DYNAMAX_CANNON,
  MoveId.FREEZING_GLARE,
  MoveId.SECRET_SWORD,
  MoveId.SANDSEAR_STORM,
  MoveId.SPRINGTIDE_STORM,
  MoveId.WILDBOLT_STORM,
  MoveId.BLEAKWIND_STORM,
  MoveId.LIGHT_OF_RUIN,
  MoveId.DOUBLE_IRON_BASH,
];

export const ER_FAKEMON_PITCH_SPECIES: readonly PitchSpeciesDef[] = [
  {
    id: ER_TREMBURR_SPECIES_ID,
    name: "Tremburr",
    slug: "tremburr",
    types: [PokemonType.DARK, PokemonType.FIGHTING, PokemonType.ROCK],
    stats: [75, 80, 55, 25, 35, 35],
    actives: CONKAPITATOR_ACTIVES,
    innates: CONKAPITATOR_INNATES,
    weight: 12.5,
    learnsetSource: SpeciesId.TIMBURR,
    eggTier: EggTier.RARE,
    starterCost: 3,
    eggMoveSource: SpeciesId.TIMBURR,
  },
  {
    id: ER_GURDURUR_SPECIES_ID,
    name: "Gurdurur",
    slug: "gurdurur",
    types: [PokemonType.DARK, PokemonType.FIGHTING, PokemonType.ROCK],
    stats: [85, 105, 85, 40, 50, 40],
    actives: CONKAPITATOR_ACTIVES,
    innates: CONKAPITATOR_INNATES,
    weight: 40,
    evolvesFrom: ER_TREMBURR_SPECIES_ID,
    evolveLevel: 23,
    learnsetSource: ER_TREMBURR_SPECIES_ID,
  },
  {
    id: ER_CONKAPITATOR_SPECIES_ID,
    name: "Conkapitator",
    slug: "conkapitator",
    types: [PokemonType.DARK, PokemonType.FIGHTING, PokemonType.ROCK],
    stats: [110, 130, 105, 45, 95, 20],
    actives: CONKAPITATOR_ACTIVES,
    innates: CONKAPITATOR_INNATES,
    weight: 87,
    catchRate: 45,
    evolvesFrom: ER_GURDURUR_SPECIES_ID,
    evolveLevel: 32,
    learnsetSource: ER_GURDURUR_SPECIES_ID,
    learnsetAdditions: [[32, MoveId.DARK_PULSE], [32, MoveId.ROCK_SLIDE]],
  },
  {
    id: ER_DIPPOWDOWN_SPECIES_ID,
    name: "Dippowdown",
    slug: "dippowdown",
    types: [PokemonType.STEEL, PokemonType.WATER],
    stats: [118, 62, 120, 110, 78, 37],
    actives: [5114, 100, 2],
    innates: [6006, 6005, 5053],
    weight: 145,
    catchRate: 45,
    learnsetSource: SpeciesId.HIPPOWDON,
    learnsetAdditions: [[1, MoveId.WATER_GUN], [28, MoveId.FLASH_CANNON], [46, MoveId.STEAM_ERUPTION]],
    eggTier: EggTier.EPIC,
    starterCost: 5,
    eggMoveSource: SpeciesId.HIPPOPOTAS,
  },
  {
    id: ER_JUSTYKE_SPECIES_ID,
    name: "Justyke",
    slug: "justyke",
    types: [PokemonType.STEEL, PokemonType.GROUND],
    // Official CAP pre-evolution statline.
    stats: [72, 70, 56, 83, 68, 30],
    actives: EQUILIBRA_ACTIVES,
    innates: EQUILIBRA_INNATES,
    weight: 36.5,
    learnsetSource: SpeciesId.BALTOY,
    learnsetAdditions: [[1, MoveId.WONDER_ROOM], [24, MoveId.FLASH_CANNON]],
    eggTier: EggTier.RARE,
    starterCost: 3,
    eggMoveSource: SpeciesId.BALTOY,
  },
  {
    id: ER_EQUILIBRA_SPECIES_ID,
    name: "Equilibra",
    slug: "equilibra",
    types: [PokemonType.STEEL, PokemonType.GROUND],
    stats: [102, 50, 96, 133, 118, 60],
    actives: EQUILIBRA_ACTIVES,
    innates: EQUILIBRA_INNATES,
    weight: 52,
    catchRate: 45,
    evolvesFrom: ER_JUSTYKE_SPECIES_ID,
    evolveLevel: 36,
    learnsetSource: ER_JUSTYKE_SPECIES_ID,
    learnsetAdditions: [[36, MoveId.EARTH_POWER], [36, MoveId.DOOM_DESIRE]],
  },
  {
    id: ER_LICKILICKING_SPECIES_ID,
    name: "Lickilicking",
    slug: "lickilicking",
    types: [PokemonType.NORMAL],
    stats: [160, 115, 85, 55, 85, 55],
    actives: [5031, 144, 86],
    innates: [6020, 6021, 6022],
    weight: 180,
    catchRate: 30,
    evolvesFrom: SpeciesId.LICKILICKY,
    evolveLevel: 50,
    learnsetSource: SpeciesId.LICKILICKY,
    learnsetAdditions: [[50, MoveId.ROLLOUT], [50, MoveId.BODY_SLAM]],
    locked: true,
  },
  {
    id: ER_MANGLING_BLADE_SPECIES_ID,
    name: "Mangling Blade",
    slug: "mangling_blade",
    types: [PokemonType.GRASS, PokemonType.ROCK, PokemonType.STEEL, PokemonType.FIGHTING],
    stats: [101, 129, 91, 71, 89, 109],
    actives: [5157, 5038, 5169],
    innates: [281, 6023, 6024],
    weight: 115,
    catchRate: 10,
    learnsetSource: SpeciesId.IRON_LEAVES,
    eggTier: EggTier.EPIC,
    starterCost: 6,
    eggMoveSource: SpeciesId.IRON_LEAVES,
  },
  {
    id: ER_OCTILLERY_REDUX_SPECIES_ID,
    name: "Octillery Redux",
    slug: "octillery_redux",
    types: [PokemonType.WATER, PokemonType.STEEL],
    stats: [80, 65, 110, 110, 110, 35],
    actives: [6025, 5101, 5114],
    innates: [4, 5034, 5515],
    weight: 34,
    catchRate: 45,
    evolvesFrom: SpeciesId.REMORAID,
    evolveLevel: 25,
    learnsetSource: SpeciesId.OCTILLERY,
    learnsetAdditions: [[25, MoveId.FLASH_CANNON]],
  },
  {
    id: ER_SNUGLETT_SPECIES_ID,
    name: "Snuglett",
    slug: "snuglett",
    types: [PokemonType.ICE],
    stats: [10, 55, 25, 35, 45, 95],
    actives: PENTASNUG_ACTIVES,
    innates: PENTASNUG_INNATES,
    weight: 0.8,
    learnsetSource: SpeciesId.DIGLETT,
    learnsetAdditions: [[1, MoveId.POWDER_SNOW], [20, MoveId.ICE_BALL]],
    eggTier: EggTier.RARE,
    starterCost: 3,
    eggMoveSource: SpeciesId.DIGLETT,
  },
  {
    id: ER_SNUGTRIO_SPECIES_ID,
    name: "Snugtrio",
    slug: "snugtrio",
    types: [PokemonType.ICE],
    stats: [35, 100, 50, 50, 70, 120],
    actives: PENTASNUG_ACTIVES,
    innates: PENTASNUG_INNATES,
    weight: 33.3,
    evolvesFrom: ER_SNUGLETT_SPECIES_ID,
    evolveLevel: 26,
    learnsetSource: ER_SNUGLETT_SPECIES_ID,
  },
  {
    id: ER_PENTASNUG_SPECIES_ID,
    name: "Pentasnug",
    slug: "pentasnug",
    types: [PokemonType.ICE],
    stats: [100, 120, 65, 50, 75, 115],
    actives: PENTASNUG_ACTIVES,
    innates: PENTASNUG_INNATES,
    weight: 88,
    catchRate: 45,
    evolvesFrom: ER_SNUGTRIO_SPECIES_ID,
    evolveLevel: 37,
    learnsetSource: ER_SNUGTRIO_SPECIES_ID,
    learnsetAdditions: [[37, MoveId.ICE_SPINNER], [37, MoveId.TRIPLE_AXEL]],
  },
  {
    id: ER_POWER_PLANT_SPECIES_ID,
    name: "Power Plant",
    slug: "power_plant",
    types: [PokemonType.GRASS, PokemonType.STEEL],
    stats: [120, 40, 120, 130, 120, 40],
    actives: [85, 5350, 252],
    innates: [281, 6028, 6029],
    weight: 100,
    catchRate: 10,
    learnsetSource: SpeciesId.SUNFLORA,
    learnsetAdditions: [[1, MoveId.FLASH_CANNON], [42, MoveId.SOLAR_BEAM]],
    eggTier: EggTier.EPIC,
    starterCost: 6,
    eggMoveSource: SpeciesId.SUNFLORA,
  },
  {
    id: ER_PYROTHON_SPECIES_ID,
    name: "Pyrothon",
    slug: "pyrothon",
    types: [PokemonType.FIRE, PokemonType.PSYCHIC],
    stats: [80, 70, 84, 125, 100, 91],
    actives: [5065, 6031, 6032],
    innates: [5371, 5411, 5254],
    weight: 31,
    catchRate: 45,
    learnsetSource: SpeciesId.SEVIPER,
    learnsetAdditions: [[1, MoveId.EMBER], [24, MoveId.PSYCHIC_FANGS], [42, MoveId.FLAMETHROWER]],
    eggTier: EggTier.EPIC,
    starterCost: 5,
    eggMoveSource: SpeciesId.SEVIPER,
  },
  {
    id: ER_PONYTA_REDUX_SPECIES_ID,
    name: "Ponyta Redux",
    slug: "ponyta_redux",
    types: [PokemonType.GRASS, PokemonType.FAIRY],
    stats: [50, 85, 55, 65, 65, 90],
    actives: RAPIDASH_REDUX_ACTIVES,
    innates: RAPIDASH_REDUX_INNATES,
    weight: 30,
    learnsetSource: SpeciesId.PONYTA,
    learnsetAdditions: [[1, MoveId.VINE_WHIP], [20, MoveId.HORN_LEECH], [28, MoveId.DAZZLING_GLEAM]],
    eggTier: EggTier.RARE,
    starterCost: 3,
    eggMoveSource: SpeciesId.PONYTA,
  },
  {
    id: ER_RAPIDASH_REDUX_SPECIES_ID,
    name: "Rapidash Redux",
    slug: "rapidash_redux",
    types: [PokemonType.GRASS, PokemonType.FAIRY],
    stats: [85, 110, 60, 110, 55, 120],
    actives: RAPIDASH_REDUX_ACTIVES,
    innates: RAPIDASH_REDUX_INNATES,
    weight: 95,
    catchRate: 60,
    evolvesFrom: ER_PONYTA_REDUX_SPECIES_ID,
    evolveLevel: 40,
    learnsetSource: ER_PONYTA_REDUX_SPECIES_ID,
    learnsetAdditions: [[40, MoveId.PLAY_ROUGH], [40, MoveId.POWER_WHIP]],
  },
  {
    id: ER_VOLTRIEVER_SPECIES_ID,
    name: "Voltriever",
    slug: "voltriever",
    types: [PokemonType.ELECTRIC, PokemonType.PSYCHIC],
    stats: [64, 123, 56, 56, 88, 133],
    actives: [6037, 5087, 5174],
    innates: [6038, 6039, 6040],
    weight: 34,
    catchRate: 45,
    learnsetSource: SpeciesId.BOLTUND,
    learnsetAdditions: [[1, MoveId.PSYCHIC_FANGS], [36, MoveId.WILD_CHARGE]],
    eggTier: EggTier.EPIC,
    starterCost: 5,
    eggMoveSource: SpeciesId.BOLTUND,
  },
  {
    id: ER_WAILBORE_SPECIES_ID,
    name: "Wailbore",
    slug: "wailbore",
    types: [PokemonType.STEEL, PokemonType.GROUND],
    stats: [150, 115, 135, 45, 45, 35],
    actives: [200, 5128, 6041],
    innates: [6042, 6043, 6044],
    weight: 398,
    catchRate: 45,
    learnsetSource: SpeciesId.WAILORD,
    learnsetAdditions: [[1, MoveId.METAL_BURST], [32, MoveId.DRILL_RUN], [44, MoveId.IRON_HEAD]],
    eggTier: EggTier.EPIC,
    starterCost: 5,
    eggMoveSource: SpeciesId.WAILMER,
  },
  {
    id: ER_MISHAMANUS_SPECIES_ID,
    name: "Mishamanus",
    slug: "mishamanus",
    editorConst: "SPECIES_MISHAMANUS",
    category: "Astromancer Pokémon",
    types: [PokemonType.GHOST, PokemonType.FAIRY],
    stats: [75, 60, 60, 120, 120, 120],
    actives: [5325, 5224, 6052],
    innates: [AbilityId.LEVITATE, AbilityId.SHADOW_TAG, 6053],
    weight: 4.4,
    catchRate: 45,
    evolvesFrom: SpeciesId.MISMAGIUS,
    evolveLevel: 55,
    learnsetSource: SpeciesId.MISMAGIUS,
  },
  {
    id: ER_FALINKS_CONVERGENT_SPECIES_ID,
    name: "Falinks Convergent",
    slug: "falinks_convergent",
    editorConst: "SPECIES_FALINKS_CONVERGENT",
    types: [PokemonType.PSYCHIC, PokemonType.FIGHTING],
    stats: [65, 70, 60, 100, 100, 75],
    actives: [5158, 5620, AbilityId.FRIEND_GUARD],
    innates: [5452, 5190, 5085],
    weight: 62,
    catchRate: 45,
    learnsetSource: SpeciesId.FALINKS,
    eggTier: EggTier.RARE,
    starterCost: 4,
    eggMoveSource: SpeciesId.FALINKS,
  },
  {
    id: ER_IRON_STREAM_SPECIES_ID,
    name: "Iron Stream",
    slug: "iron_stream",
    editorConst: "SPECIES_IRON_STREAM",
    types: [PokemonType.WATER, PokemonType.PSYCHIC],
    stats: [86, 66, 90, 124, 96, 128],
    actives: [6079, 5159, 5224],
    innates: [AbilityId.QUARK_DRIVE, 6064, 6065],
    weight: 125,
    catchRate: 10,
    learnsetSource: SpeciesId.IRON_LEAVES,
    eggTier: EggTier.EPIC,
    starterCost: 6,
    eggMoveSource: SpeciesId.IRON_LEAVES,
  },
  {
    id: ER_SLABBERIGUS_SPECIES_ID,
    name: "Slabberigus",
    slug: "slabberigus",
    editorConst: "SPECIES_SLABBERIGUS",
    types: [PokemonType.ROCK, PokemonType.GHOST],
    stats: [88, 65, 105, 50, 145, 30],
    actives: [5306, AbilityId.SHADOW_SHIELD, 5024],
    innates: [6066, 6067, 5697],
    weight: 76.5,
    catchRate: 90,
    // A branch evolution of Yamask (a Dusk Stone; Cofagrigus stays its level evolution). A slow Rock/Ghost wall, so it learns
    // Runerigus's physical list plus Rock moves and Body Press instead of Cofagrigus's special one.
    evolvesFrom: SpeciesId.YAMASK,
    evolveItem: EvolutionItem.DUSK_STONE,
    eggTier: EggTier.RARE,
    starterCost: 4,
    learnsetSource: SpeciesId.RUNERIGUS,
    learnsetAdditions: [
      [EVOLVE_MOVE, MoveId.ROCK_TOMB],
      [1, MoveId.STEALTH_ROCK],
      [28, MoveId.ROCK_SLIDE],
      [34, MoveId.BODY_PRESS],
      [40, MoveId.IRON_DEFENSE],
      [48, MoveId.STONE_EDGE],
    ],
  },
  {
    id: ER_TAGELA_SPECIES_ID,
    name: "Tagela",
    slug: "tagela",
    editorConst: "SPECIES_TAGELA",
    types: [PokemonType.GHOST, PokemonType.PSYCHIC],
    stats: [65, 55, 115, 100, 40, 60],
    // Tagela's pitch data is silent on abilities; preserve Tangela's live ER kit.
    actives: [34, 4, 102],
    innates: [144, 5080, 221],
    weight: 35,
    catchRate: 45,
    learnsetSource: SpeciesId.TANGELA,
    eggTier: EggTier.COMMON,
    starterCost: 3,
    eggMoveSource: SpeciesId.TANGELA,
  },
  {
    id: ER_INTANGROWTH_SPECIES_ID,
    name: "Intangrowth",
    slug: "intangrowth",
    editorConst: "SPECIES_INTANGROWTH",
    types: [PokemonType.GHOST, PokemonType.PSYCHIC],
    stats: [100, 100, 50, 110, 125, 50],
    actives: [6068, 5070, 5367],
    innates: [5283, 6069, 6070],
    weight: 128.6,
    catchRate: 30,
    evolvesFrom: ER_TAGELA_SPECIES_ID,
    evolveLevel: 26,
    learnsetSource: SpeciesId.TANGROWTH,
  },
  {
    id: ER_LILLIGANT_VERDANT_SPECIES_ID,
    name: "Lilligant Verdant",
    slug: "lilligant_verdant",
    editorConst: "SPECIES_LILLIGANT_VERDANT",
    types: [PokemonType.WATER, PokemonType.FAIRY, PokemonType.GHOST],
    stats: [90, 50, 80, 110, 90, 80],
    actives: [6071, 5298, 5281],
    innates: [5596, 5233, AbilityId.QUEENLY_MAJESTY],
    weight: 16.3,
    catchRate: 75,
    evolvesFrom: SpeciesId.PETILIL,
    evolveLevel: 20,
    learnsetSource: SpeciesId.LILLIGANT,
  },
  {
    id: ER_VANTARROW_SPECIES_ID,
    name: "Vantarrow",
    slug: "vantarrow",
    category: "Metallic Marksman Pokémon",
    types: [PokemonType.STEEL, PokemonType.DARK],
    stats: [65, 125, 80, 60, 100, 95],
    actives: [AbilityId.WEAK_ARMOR, 6090, AbilityId.MOLD_BREAKER],
    innates: [6091, AbilityId.BATTLE_ARMOR, 6092],
    weight: 85,
    catchRate: 45,
    evolvesFrom: SpeciesId.CHARCADET,
    evolveLevel: 30,
    learnsetSource: SpeciesId.CERULEDGE,
    // Flurry boosts kick and arrow moves, but Ceruledge's list has none of either. Single-hit picks only:
    // Flurry's extra strike skips moves that already hit more than once but still cuts their power.
    learnsetAdditions: [
      [EVOLVE_MOVE, MoveId.LOW_KICK],
      [EVOLVE_MOVE, MoveId.ROLLING_KICK],
      [36, MoveId.AXE_KICK],
      [34, MoveId.SPIRIT_SHACKLE],
      [42, MoveId.TRIPLE_ARROWS],
    ],
  },
  {
    id: ER_CHROMIGHTY_SPECIES_ID,
    name: "Chromighty",
    slug: "chromighty",
    category: "Silver Pugilist Pokémon",
    types: [PokemonType.STEEL, PokemonType.FIRE],
    stats: [95, 60, 80, 125, 100, 65],
    actives: [AbilityId.WEAK_ARMOR, 5267, 6093],
    innates: [AbilityId.BATTLE_ARMOR, 5443, 6094],
    weight: 85,
    catchRate: 45,
    evolvesFrom: SpeciesId.CHARCADET,
    evolveLevel: 30,
    learnsetSource: SpeciesId.ARMAROUGE,
  },
  {
    id: ER_TEMPORAL_SKULL_SPECIES_ID,
    name: "Temporal Skull",
    slug: "temporal_skull",
    category: "Paradox Pokémon",
    types: [PokemonType.NORMAL, PokemonType.GROUND],
    stats: [135, 85, 135, 45, 85, 85],
    actives: [6095, 5013, AbilityId.TECHNICIAN],
    innates: [AbilityId.PROTOSYNTHESIS, 6096, AbilityId.PARENTAL_BOND],
    weight: 92,
    catchRate: 30,
    // A standalone past Paradox (no evolution from Marowak); Marowak evolves into Marowraith.
    learnsetSource: SpeciesId.MAROWAK,
    eggTier: EggTier.EPIC,
    starterCost: 6,
    eggMoveSource: SpeciesId.CUBONE,
    learnsetAdditions: [[1, MoveId.IVORY_IMPACT]],
  },
  {
    id: ER_QUAKERSBY_SPECIES_ID,
    name: "Quakersby",
    slug: "quakersby",
    category: "Pulverizing Pokémon",
    types: [PokemonType.NORMAL, PokemonType.GROUND],
    stats: [125, 76, 92, 50, 92, 88],
    actives: [AbilityId.SHEER_FORCE, AbilityId.PICKUP, 6097],
    innates: [AbilityId.HUGE_POWER, 6098, 6099],
    weight: 55,
    catchRate: 45,
    evolvesFrom: SpeciesId.DIGGERSBY,
    evolveLevel: 50,
    learnsetSource: SpeciesId.DIGGERSBY,
  },
  {
    id: ER_GUZZLORD_M_SPECIES_ID,
    name: "Guzzlord M",
    slug: "guzzlord_m",
    types: [PokemonType.DARK, PokemonType.DRAGON],
    stats: [223, 131, 68, 127, 68, 53],
    actives: [6100, 6101, 5411],
    innates: [AbilityId.BEAST_BOOST, 6102, 6103],
    weight: 888,
    catchRate: 15,
    learnsetSource: SpeciesId.GUZZLORD,
    eggTier: EggTier.LEGENDARY,
    starterCost: 8,
    eggMoveSource: SpeciesId.GUZZLORD,
  },
  // ---- Gigatriage batch 0 (ids 70100+). ----
  {
    // Crocalor offers this next to Skeledirge at Lv36 (a branch choice; Skeledirge's edge stays first).
    id: ER_REGIONAL_SKELEDIRGE_SPECIES_ID,
    name: "Regional Skeledirge",
    slug: "regional_skeledirge",
    types: [PokemonType.FIRE, PokemonType.FAIRY],
    stats: [104, 76, 95, 110, 130, 120],
    actives: [AbilityId.UNAWARE, 5089, 5101],
    innates: [5061, ER_ENCHANTRESS_ABILITY_ID, 5115],
    weight: 326.5,
    learnsetSource: SpeciesId.SKELEDIRGE,
    evolvesFrom: SpeciesId.CROCALOR,
    evolveLevel: 36,
  },
  {
    id: ER_CHIMELODY_SPECIES_ID,
    name: "Chimelody",
    slug: "chimelody",
    types: [PokemonType.PSYCHIC, PokemonType.FLYING, PokemonType.FAIRY],
    stats: [120, 45, 95, 105, 100, 60],
    actives: [5326, 5238, AbilityId.MAGIC_GUARD],
    innates: [5720, AbilityId.FILTER, ER_DITZY_ABILITY_ID],
    weight: 1,
    evolvesFrom: SpeciesId.CHIMECHO,
    evolveLevel: 45,
    learnsetSource: SpeciesId.CHIMECHO,
  },
  {
    id: ER_PERSISTING_POLYP_SPECIES_ID,
    name: "Persisting Polyp",
    slug: "persisting_polyp",
    types: [PokemonType.ROCK, PokemonType.STEEL, PokemonType.GHOST],
    stats: [44, 140, 44, 140, 44, 152],
    actives: [5285, 5030, 5333],
    innates: [AbilityId.QUARK_DRIVE, AbilityId.ROCKY_PAYLOAD, AbilityId.SUPREME_OVERLORD],
    weight: 5,
    catchRate: 30,
    learnsetSource: SpeciesId.CORSOLA,
    eggTier: EggTier.EPIC,
    starterCost: 6,
    eggMoveSource: SpeciesId.CORSOLA,
  },
  {
    id: ER_EMBERTUFF_SPECIES_ID,
    name: "Embertuff",
    slug: "embertuff",
    types: [PokemonType.NORMAL, PokemonType.FIRE],
    stats: [140, 80, 80, 80, 95, 40],
    actives: [AbilityId.DROUGHT, 5286, 5476],
    innates: [AbilityId.FUR_COAT, AbilityId.FLAME_BODY, AbilityId.SOLAR_POWER],
    weight: 5.5,
    evolvesFrom: SpeciesId.JIGGLYPUFF,
    evolveLevel: 20,
    learnsetSource: SpeciesId.WIGGLYTUFF,
  },
  {
    id: ER_QWILSHARK_SPECIES_ID,
    name: "Qwilshark",
    slug: "qwilshark",
    types: [PokemonType.WATER, PokemonType.POISON],
    stats: [75, 110, 95, 60, 60, 115],
    actives: [AbilityId.CORROSION, AbilityId.SWIFT_SWIM, 5552],
    innates: [ER_KEELBACK_ABILITY_ID, 5096, AbilityId.MERCILESS],
    weight: 3.9,
    evolvesFrom: SpeciesId.QWILFISH,
    evolveLevel: 28,
    learnsetSource: SpeciesId.QWILFISH,
  },
  {
    // Learnset is ER Spiritomb plus the Ghost status pair and Steel STAB moves.
    id: ER_KURSTRAW_SPECIES_ID,
    name: "Kurstraw",
    slug: "kurstraw",
    types: [PokemonType.GHOST, PokemonType.STEEL],
    stats: [90, 44, 99, 90, 123, 44],
    actives: [5070, AbilityId.PRANKSTER, 5212],
    innates: [5073, ER_BOOBY_TRAP_ABILITY_ID, ER_JINX_ABILITY_ID],
    weight: 30,
    learnsetSource: SpeciesId.SPIRITOMB,
    learnsetAdditions: [
      [20, MoveId.WILL_O_WISP],
      [28, MoveId.HEX],
      [34, MoveId.FLASH_CANNON],
      [40, MoveId.CURSE],
    ],
    eggTier: EggTier.RARE,
    starterCost: 5,
    eggMoveSource: SpeciesId.SPIRITOMB,
  },
  {
    // Marowak's Lv50 Temporal Skull edge comes first, so a Marowak that evolves on level-up reaches Skull
    // before Lv55; Marowraith needs a decision (see the batch 0 report).
    id: ER_MAROWRAITH_SPECIES_ID,
    name: "Marowraith",
    slug: "marowraith",
    types: [PokemonType.GROUND, PokemonType.GHOST],
    stats: [80, 125, 115, 50, 95, 80],
    actives: [5014, 5072, 5323],
    innates: [5157, 5101, 5521],
    weight: 45,
    catchRate: 45,
    evolvesFrom: SpeciesId.MAROWAK,
    evolveLevel: 55,
    learnsetSource: SpeciesId.MAROWAK,
  },
  {
    id: ER_FURANT_SPECIES_ID,
    name: "Furant",
    slug: "furant",
    category: "Bombardier Pokémon",
    types: [PokemonType.FIRE, PokemonType.BUG],
    stats: [68, 48, 78, 112, 109, 109],
    actives: [5096, 5102, ER_REIMBURST_ABILITY_ID],
    innates: [5118, ER_BOMBARDIER_ABILITY_ID, ER_SHARP_SHOOTER_ABILITY_ID],
    weight: 33,
    learnsetSource: SpeciesId.DURANT,
    learnsetAdditions: [
      [16, MoveId.WATER_PULSE],
      [20, MoveId.FLAME_BURST],
      [24, MoveId.SIGNAL_BEAM],
      [32, MoveId.DARK_PULSE],
      [40, MoveId.AURA_SPHERE],
      [56, MoveId.HYPER_BEAM],
    ],
    eggTier: EggTier.EPIC,
    starterCost: 5,
    eggMoveSource: SpeciesId.DURANT,
  },
  {
    id: ER_MANIDAMOTH_SPECIES_ID,
    name: "Manidamoth",
    slug: "manidamoth",
    category: "Cryptic Moth Pokémon",
    types: [PokemonType.BUG, PokemonType.DARK],
    stats: [80, 100, 70, 45, 65, 95],
    actives: [ER_APPARITION_ABILITY_ID, AbilityId.TINTED_LENS, 5474],
    innates: [ER_HARBINGER_MANIDAMOTH_ABILITY_ID, AbilityId.FLUFFY, 5068],
    weight: 12.5,
    evolvesFrom: ER_MANIDAMOTH_PREEVO_SPECIES_ID,
    evolveLevel: 31,
    learnsetSource: SpeciesId.VENOMOTH,
    learnsetAdditions: [
      [24, MoveId.FEINT_ATTACK],
      [34, MoveId.KNOCK_OFF],
      [40, MoveId.X_SCISSOR],
    ],
  },
  {
    // Kit by amarkov (Manidonat, the Venonat Convergent); the slug keeps the sprite folder name.
    id: ER_MANIDAMOTH_PREEVO_SPECIES_ID,
    name: "Manidonat",
    slug: "manidamoth_preevo",
    types: [PokemonType.BUG, PokemonType.DARK],
    stats: [60, 55, 55, 55, 55, 55],
    actives: [AbilityId.TINTED_LENS, AbilityId.ANTICIPATION, 5474], // Tinted Lens / Anticipation / Soothsayer
    innates: [ER_HARBINGER_MANIDAMOTH_ABILITY_ID, AbilityId.FLUFFY, 5068],
    weight: 5,
    catchRate: 150,
    learnsetSource: SpeciesId.VENONAT,
    learnsetAdditions: [
      [1, MoveId.ASTONISH],
      [10, MoveId.BUG_BITE],
      [20, MoveId.FEINT_ATTACK],
    ],
    eggTier: EggTier.COMMON,
    starterCost: 3,
    eggMoveSource: SpeciesId.VENONAT,
  },
  {
    // Eternal Flame's kit (2026-12): Fearmonger is the only active, the other three are innates. Fearow evolves into it
    // by level. Normal/Ghost/Flying per the dev; stats and level were not posted (stats are the old draft's).
    id: ER_SCAROW_SPECIES_ID,
    name: "Scarow",
    slug: "scarow",
    category: "Ghostflame Pokémon",
    types: [PokemonType.NORMAL, PokemonType.GHOST, PokemonType.FLYING],
    stats: [65, 95, 55, 85, 65, 115],
    actives: [5144, AbilityId.NONE, AbilityId.NONE], // Fearmonger
    innates: [ER_PHANTOM_EATER_ABILITY_ID, 5704, ER_CLOAKED_HUNTER_ABILITY_ID], // Phantom + Soul Eater / Bird of Prey / Cloaked Hunter
    weight: 16,
    evolvesFrom: SpeciesId.FEAROW,
    evolveLevel: 40,
    learnsetSource: SpeciesId.FEAROW,
    // Eternal Flame's posted level-up list (2026-12). TMs stay Fearow's.
    learnset: [
      [1, MoveId.TACKLE],
      [1, MoveId.DETECT],
      [1, MoveId.FURY_ATTACK],
      [1, MoveId.LASH_OUT],
      [1, MoveId.PECK],
      [1, MoveId.QUICK_GUARD],
      [1, MoveId.GRUDGE],
      [1, MoveId.SHADOW_BONE],
      [17, MoveId.FEINT_ATTACK],
      [17, MoveId.MIRROR_MOVE],
      [17, MoveId.TRI_ATTACK],
      [24, MoveId.ASSURANCE],
      [24, MoveId.DUAL_WINGBEAT],
      [24, MoveId.FOCUS_ENERGY],
      [24, MoveId.NATURAL_GIFT],
      [24, MoveId.STEEL_WING],
      [24, MoveId.THROAT_CHOP],
      [37, MoveId.AERIAL_ACE],
      [37, MoveId.BATON_PASS],
      [37, MoveId.BRAVE_BIRD],
      [37, MoveId.DOUBLE_EDGE],
      [37, MoveId.SLASH],
      [37, MoveId.SMART_STRIKE],
      [46, MoveId.SHADOW_CLAW],
      [46, MoveId.CURSE],
      [46, MoveId.SKY_ATTACK],
      [46, MoveId.SHADOW_SNEAK],
      [46, MoveId.PUNISHMENT],
      [60, 5115 as MoveId], // Rip and Tear (ER move)
      [60, MoveId.LAST_RESPECTS],
    ],
  },
  // ---- Gigatriage batch 1 (ids 70111+). ----
  {
    // Pumpkaboo reaches this with a Fire Stone (a level edge would shadow its Gourgeist edge). Family kit, like Gurdurur.
    id: ER_PUMPKABOOM_SPECIES_ID,
    name: "Pumpkaboom",
    slug: "pumpkaboom",
    types: [PokemonType.FIRE, PokemonType.GRASS],
    stats: [58, 98, 68, 50, 56, 70],
    actives: [ER_CLUSTER_BOMB_ABILITY_ID, AbilityId.FLASH_FIRE, AbilityId.CHLOROPHYLL],
    innates: [AbilityId.BLAZE, ER_DYNAMIGHT_ABILITY_ID, 5017],
    weight: 14,
    catchRate: 120,
    evolvesFrom: SpeciesId.PUMPKABOO,
    evolveItem: EvolutionItem.FIRE_STONE,
    learnsetSource: SpeciesId.PUMPKABOO,
    learnsetAdditions: [
      [1, MoveId.EMBER],
      [10, MoveId.FLAME_CHARGE],
      [16, MoveId.INCINERATE],
      [18, MoveId.SELF_DESTRUCT],
    ],
  },
  {
    id: ER_GOURGRENADE_SPECIES_ID,
    name: "Gourgrenade",
    slug: "gourgrenade",
    types: [PokemonType.FIRE, PokemonType.GRASS],
    stats: [71, 122, 81, 63, 69, 88],
    actives: [ER_CLUSTER_BOMB_ABILITY_ID, AbilityId.FLASH_FIRE, AbilityId.CHLOROPHYLL],
    innates: [AbilityId.BLAZE, ER_DYNAMIGHT_ABILITY_ID, 5017],
    weight: 39,
    evolvesFrom: ER_PUMPKABOOM_SPECIES_ID,
    evolveLevel: 20,
    learnsetSource: SpeciesId.GOURGEIST,
    learnsetAdditions: [
      [1, MoveId.EMBER],
      [1, MoveId.FLAME_CHARGE],
      [1, MoveId.INCINERATE],
      [1, MoveId.SELF_DESTRUCT],
      [36, MoveId.FLARE_BLITZ],
      [44, MoveId.MIND_BLOWN],
    ],
  },
  {
    // Learnset is the vanilla Dreepy list (none was posted).
    id: ER_DREEPY_REDUX_SPECIES_ID,
    name: "Dreepy Redux",
    slug: "dreepy_redux",
    types: [PokemonType.FIRE],
    stats: [31, 81, 20, 53, 44, 71],
    actives: [5093, 5020, AbilityId.BLAZE],
    innates: [AbilityId.FLASH_FIRE, 5017, AbilityId.SOLAR_POWER],
    weight: 2,
    learnsetSource: SpeciesId.DREEPY,
    eggTier: EggTier.RARE,
    starterCost: 3,
    eggMoveSource: SpeciesId.DREEPY,
  },
  {
    id: ER_DRAKLOAK_REDUX_SPECIES_ID,
    name: "Drakloak Redux",
    slug: "drakloak_redux",
    types: [PokemonType.FIRE, PokemonType.GHOST],
    stats: [61, 101, 60, 63, 64, 91],
    actives: [5093, 5511, AbilityId.DROUGHT],
    innates: [AbilityId.FLASH_FIRE, 5017, AbilityId.SOLAR_POWER],
    weight: 11,
    evolvesFrom: ER_DREEPY_REDUX_SPECIES_ID,
    evolveLevel: 23,
    learnsetSource: SpeciesId.DRAKLOAK,
  },
  {
    id: ER_DRAGAPULT_REDUX_SPECIES_ID,
    name: "Dragapult Redux",
    slug: "dragapult_redux",
    types: [PokemonType.FIRE, PokemonType.GHOST],
    stats: [81, 142, 75, 109, 72, 121],
    actives: [5510, 5511, AbilityId.DROUGHT],
    innates: [AbilityId.FLASH_FIRE, 5095, AbilityId.SOLAR_POWER],
    weight: 50,
    evolvesFrom: ER_DRAKLOAK_REDUX_SPECIES_ID,
    evolveLevel: 50,
    learnsetSource: SpeciesId.DRAGAPULT,
  },
  {
    id: ER_THUNDERPUFF_SPECIES_ID,
    name: "Thunderpuff",
    slug: "thunderpuff",
    category: "Spark Balloon Pokémon",
    types: [PokemonType.NORMAL, PokemonType.ELECTRIC],
    stats: [140, 60, 80, 100, 90, 45],
    actives: [AbilityId.FUR_COAT, AbilityId.COMPETITIVE, 5376],
    innates: [ER_AC_DC_ABILITY_ID, AbilityId.ROCK_HEAD, 5253],
    weight: 12,
    evolvesFrom: SpeciesId.JIGGLYPUFF,
    evolveLevel: 20,
    learnsetSource: SpeciesId.WIGGLYTUFF,
    learnsetAdditions: [[1, MoveId.BOOMBURST]],
  },
  {
    id: ER_BRUTAL_TALON_SPECIES_ID,
    name: "Brutal Talon",
    slug: "brutal_talon",
    types: [PokemonType.FIGHTING, PokemonType.DRAGON],
    stats: [71, 123, 71, 123, 101, 101],
    actives: [ER_LEG_SWEEP_ABILITY_ID, ER_FORMLESS_KICK_ABILITY_ID, 6091],
    innates: [AbilityId.PROTOSYNTHESIS, ER_FALCON_KICK_ABILITY_ID, ER_JET_ENGINE_ABILITY_ID],
    weight: 52,
    learnsetSource: SpeciesId.BLAZIKEN,
    eggTier: EggTier.EPIC,
    starterCost: 6,
    eggMoveSource: SpeciesId.TORCHIC,
  },
  {
    // Posted as the union of Suicune, Raikou and Entei; Suicune is the learnset and egg source.
    id: ER_BEFUDDLED_BEAST_SPECIES_ID,
    name: "Befuddled Beast",
    slug: "befuddled_beast",
    types: [PokemonType.WATER, PokemonType.FIRE, PokemonType.ELECTRIC],
    stats: [99, 75, 105, 115, 105, 101],
    actives: [AbilityId.SUPREME_OVERLORD, 5306, ER_MAELSTROM_ABILITY_ID],
    innates: [AbilityId.PROTOSYNTHESIS, ER_CATACLYSM_ABILITY_ID, ER_KING_OF_BEASTS_ABILITY_ID],
    weight: 187,
    learnsetSource: SpeciesId.SUICUNE, // posted as the union of Suicune, Raikou and Entei
    eggTier: EggTier.LEGENDARY,
    starterCost: 8,
    eggMoveSource: SpeciesId.SUICUNE,
  },
  {
    // The kit listed one active (Protosynthesis); Rough Skin and Moxie fill the other two. The "biting moves" learnset
    // addition named no moves: Krookodile's list already has Crunch, Jaw Lock and Fishious Rend, so these four are added.
    id: ER_SAVAGE_SNAP_SPECIES_ID,
    name: "Savage Snap",
    slug: "savage_snap",
    types: [PokemonType.WATER, PokemonType.DARK],
    stats: [120, 140, 85, 80, 85, 80],
    actives: [AbilityId.PROTOSYNTHESIS, AbilityId.ROUGH_SKIN, AbilityId.MOXIE],
    innates: [ER_SNAPPING_JAWS_ABILITY_ID, 5399, ER_SWAMPBORN_ABILITY_ID],
    weight: 96.3,
    learnsetSource: SpeciesId.KROOKODILE,
    learnsetAdditions: [
      [10, MoveId.BITE],
      [30, MoveId.POISON_FANG],
      [40, MoveId.ICE_FANG],
      [50, MoveId.PSYCHIC_FANGS],
    ],
    eggTier: EggTier.EPIC,
    starterCost: 6,
    eggMoveSource: SpeciesId.SANDILE,
  },
  // ---- Gigatriage batch 2 (ids 70120+). ----
  {
    // The level-up set was never posted: Lanturn's plus the jaw moves below.
    id: ER_FRENZIED_JAWS_SPECIES_ID,
    name: "Frenzied-Jaws",
    slug: "frenzied_jaws",
    types: [PokemonType.WATER, PokemonType.ELECTRIC, PokemonType.DRAGON],
    stats: [125, 113, 110, 92, 102, 38],
    actives: [ER_FALSE_CUTENESS_ABILITY_ID, AbilityId.ILLUMINATE, ER_HUNTER_OF_THE_SEA_AND_SKY_ABILITY_ID],
    innates: [ER_PHOTOSYNTHESIS_INNATE_ABILITY_ID, ER_DRAGONS_JAWS_ABILITY_ID, 5174],
    weight: 22.5,
    catchRate: 30,
    learnsetSource: SpeciesId.LANTURN,
    eggMoves: [MoveId.FIRE_FANG, MoveId.CURSE, MoveId.FOLLOW_ME],
    learnsetAdditions: [
      [10, MoveId.BITE],
      [22, MoveId.THUNDER_FANG],
      [34, MoveId.WATERFALL],
      [42, MoveId.CRUNCH],
      [50, MoveId.DRAGON_RUSH],
    ],
    eggTier: EggTier.EPIC,
    starterCost: 6,
  },
  {
    // Pre-evolution of Protocerops (Lv36): the family kit, Krookodile's learnset. Cost follows the Sandile line.
    id: ER_CRETEROR_SPECIES_ID,
    name: "Creteror",
    slug: "creteror",
    types: [PokemonType.DARK, PokemonType.GROUND],
    stats: [70, 72, 42, 42, 48, 86],
    actives: [AbilityId.SNIPER, 5101, 5046],
    innates: [5096, 5473, 5651],
    weight: 33,
    learnsetSource: SpeciesId.KROOKODILE,
    learnsetAdditions: [
      [1, MoveId.PECK],
      [12, MoveId.PLUCK],
      [20, MoveId.DOUBLE_KICK],
      [30, MoveId.DRILL_PECK],
    ],
    eggTier: EggTier.RARE,
    starterCost: 3,
    eggMoveSource: SpeciesId.SANDILE,
  },
  {
    id: ER_PROTOCEROPS_SPECIES_ID,
    name: "Protocerops",
    slug: "protocerops",
    types: [PokemonType.DARK, PokemonType.GROUND],
    stats: [110, 112, 65, 65, 75, 140],
    actives: [AbilityId.SNIPER, 5101, 5046],
    innates: [5096, 5473, 5651],
    weight: 96,
    catchRate: 45,
    evolvesFrom: ER_CRETEROR_SPECIES_ID,
    evolveLevel: 36,
    learnsetSource: SpeciesId.KROOKODILE,
    learnsetAdditions: [
      [1, MoveId.PECK],
      [12, MoveId.PLUCK],
      [20, MoveId.DOUBLE_KICK],
      [38, MoveId.NIGHT_SLASH],
      [42, MoveId.MEGA_KICK],
      [46, MoveId.HIGH_HORSEPOWER],
      [52, MoveId.STONE_EDGE],
    ],
  },
  {
    id: ER_GEISTUFF_SPECIES_ID,
    name: "Geistuff",
    slug: "geistuff",
    types: [PokemonType.NORMAL, PokemonType.GHOST],
    stats: [140, 65, 80, 95, 90, 45],
    actives: [AbilityId.FUR_COAT, 5518, 5666],
    innates: [ER_UNCANNY_ABILITY_ID, 5725, AbilityId.MAGIC_GUARD],
    weight: 12,
    evolvesFrom: SpeciesId.JIGGLYPUFF,
    learnsetSource: SpeciesId.WIGGLYTUFF,
    evolveLevel: 20,
  },
  {
    // Spoink Lv32 offers Cosmoink next to Grumpig (the posted choice evolution); evolved stages carry no cost or egg.
    id: ER_COSMOINK_SPECIES_ID,
    name: "Cosmoink",
    slug: "cosmoink",
    types: [PokemonType.PSYCHIC],
    stats: [70, 45, 85, 105, 90, 100],
    actives: [5090, AbilityId.POWER_SPOT, AbilityId.PSYCHIC_SURGE],
    innates: [AbilityId.THICK_FAT, 5418, AbilityId.FILTER],
    weight: 71.5,
    evolvesFrom: SpeciesId.SPOINK,
    evolveLevel: 32,
    learnsetSource: SpeciesId.GRUMPIG,
  },
  {
    // Pikachu + Thunder Stone offers Raichu or Gorochu through the evolution choice prompt.
    id: ER_GOROCHU_SPECIES_ID,
    name: "Gorochu",
    slug: "gorochu",
    types: [PokemonType.ELECTRIC, PokemonType.DARK],
    stats: [60, 105, 70, 95, 50, 110],
    actives: [AbilityId.DARK_AURA, 5166, AbilityId.BEAST_BOOST],
    innates: [ER_HORNSWOGGLE_ABILITY_ID, 5501, 5087],
    weight: 30,
    evolvesFrom: SpeciesId.PIKACHU,
    evolveItem: EvolutionItem.THUNDER_STONE,
    evolveItemAlternative: SpeciesId.RAICHU,
    learnsetSource: SpeciesId.RAICHU,
  },
  {
    id: ER_GIMMIBREAD_ROAMING_SPECIES_ID,
    name: "Gimmibread (Roaming)",
    slug: "gimmibread_roaming",
    types: [PokemonType.FAIRY, PokemonType.GHOST],
    stats: [65, 30, 30, 65, 30, 100],
    actives: [AbilityId.PICKUP, AbilityId.DAZZLING, AbilityId.SUPER_LUCK],
    innates: [ER_GOOD_AS_DOUGH_ABILITY_ID, AbilityId.RUN_AWAY, 273],
    weight: 5,
    catchRate: 45,
    learnsetSource: SpeciesId.GIMMIGHOUL,
    eggTier: EggTier.RARE,
    starterCost: 3,
    eggMoveSource: SpeciesId.GIMMIGHOUL,
  },
  {
    id: ER_GIMMIBREAD_CHEST_SPECIES_ID,
    name: "Gimmibread (Chest)",
    slug: "gimmibread_chest",
    types: [PokemonType.FAIRY, PokemonType.GHOST],
    stats: [65, 30, 85, 60, 70, 10],
    actives: [AbilityId.FRIEND_GUARD, AbilityId.DAZZLING, AbilityId.SUPER_LUCK],
    innates: [ER_GOOD_AS_DOUGH_ABILITY_ID, AbilityId.HOSPITALITY, 273],
    weight: 5,
    catchRate: 45,
    learnsetSource: SpeciesId.GIMMIGHOUL,
    eggTier: EggTier.RARE,
    starterCost: 3,
    eggMoveSource: SpeciesId.GIMMIGHOUL,
  },
  {
    // Evolves from either Gimmibread at Lv44. Bake it Rain is a Move Studio move (er-custom-moves.json).
    // Learnset is Gholdengo's.
    id: ER_GHOLDENDOUGH_SPECIES_ID,
    name: "Gholdendough",
    slug: "gholdendough",
    types: [PokemonType.FAIRY, PokemonType.GHOST],
    stats: [88, 62, 110, 120, 93, 77],
    actives: [AbilityId.FRIEND_GUARD, AbilityId.DAZZLING, AbilityId.FAIRY_AURA],
    innates: [ER_GOOD_AS_DOUGH_ABILITY_ID, AbilityId.HOSPITALITY, 273],
    weight: 30,
    catchRate: 45,
    evolvesFrom: ER_GIMMIBREAD_CHEST_SPECIES_ID,
    alsoEvolvesFrom: ER_GIMMIBREAD_ROAMING_SPECIES_ID,
    evolveLevel: 44,
    learnsetSource: SpeciesId.GHOLDENGO,
  },
  {
    // Psychic base form; Cryptoglyph swaps it to the five preset pairs (er-newcomer-forms.ts). The third innate was
    // posted redacted (left empty). ER's Mew list is the stand-in learnset minus other legendaries' signature moves; its
    // egg moves are listed by hand because Mew's include Photon Geyser and Astral Barrage.
    id: ER_MISSINGNO_REDUX_SPECIES_ID,
    name: "MissingNo Redux",
    slug: "missingno_redux",
    types: [PokemonType.PSYCHIC],
    stats: [99, 136, 60, 55, 151, 99],
    actives: [5024, 5151, AbilityId.NEUROFORCE],
    innates: [ER_CRYPTOGLYPH_ABILITY_ID, ER_DETACH_ABILITY_ID, AbilityId.NONE],
    weight: 10,
    catchRate: 30,
    learnsetSource: SpeciesId.MEW,
    learnsetRemovals: MISSINGNO_STRIPPED_LEGEND_MOVES,
    learnsetAdditions: [
      [1, MoveId.TRI_ATTACK],
      [14, MoveId.SHADOW_BALL],
      [20, MoveId.IRON_HEAD],
      [28, MoveId.BUG_BUZZ],
      [30, MoveId.FLASH_CANNON],
      [34, MoveId.LIQUIDATION],
      [40, MoveId.AIR_SLASH],
      [44, MoveId.WILD_CHARGE],
    ],
    eggTier: EggTier.EPIC,
    starterCost: 6,
    eggMoves: [MoveId.MOONBLAST, MoveId.SHELL_SMASH, MoveId.TRI_ATTACK, MoveId.FLASH_CANNON],
  },
  {
    // Standalone paradox species with Rhyperior-based art and learnset; its egg moves are the Rhyhorn line's.
    id: ER_BURROWING_BASTION_SPECIES_ID,
    name: "Burrowing Bastion",
    slug: "burrowing_bastion",
    types: [PokemonType.ROCK, PokemonType.STEEL],
    stats: [151, 151, 111, 59, 69, 29],
    actives: [5195, 5684, ER_TREPANNING_ABILITY_ID],
    innates: [AbilityId.PROTOSYNTHESIS, AbilityId.SOLID_ROCK, ER_HEFTY_ABILITY_ID],
    weight: 282.8,
    catchRate: 30,
    learnsetSource: SpeciesId.RHYPERIOR,
    eggTier: EggTier.EPIC,
    starterCost: 6,
    eggMoveSource: SpeciesId.RHYHORN,
  },
  {
    // Pre-evolution of Warwolf (Lv32): the unmerged halves of Warwolf's composite innates. Cost follows Sneasel.
    id: ER_WOLFMAN_SPECIES_ID,
    name: "Wolfman",
    slug: "wolfman",
    types: [PokemonType.ICE],
    stats: [62, 96, 76, 28, 62, 82],
    actives: [5352, 5171, 5719],
    innates: [5348, AbilityId.INTIMIDATE, AbilityId.SNIPER], // Ice Cold Hunter / Intimidate / Sniper
    weight: 25,
    catchRate: 120,
    learnsetSource: SpeciesId.SNEASEL,
    learnsetAdditions: [
      [12, MoveId.ICE_FANG],
      [30, MoveId.ICICLE_CRASH],
    ],
    eggTier: EggTier.RARE,
    starterCost: 4,
    eggMoveSource: SpeciesId.SNEASEL,
  },
  {
    // Its own kit is complete and built (Polar Hunter, Menacing Gaze, Bonechill).
    id: ER_WARWOLF_SPECIES_ID,
    name: "Warwolf",
    slug: "warwolf",
    category: "Stalking Pokémon",
    types: [PokemonType.ICE],
    stats: [80, 120, 100, 32, 83, 105],
    actives: [5352, 5171, 5719],
    innates: [ER_POLAR_HUNTER_ABILITY_ID, ER_MENACING_GAZE_ABILITY_ID, ER_BONECHILL_ABILITY_ID],
    weight: 34,
    evolvesFrom: ER_WOLFMAN_SPECIES_ID,
    evolveLevel: 32,
    learnsetSource: SpeciesId.WEAVILE,
    learnsetAdditions: [
      [12, MoveId.ICE_FANG],
      [30, MoveId.ICICLE_CRASH],
      [36, MoveId.HAIL],
      [44, MoveId.CRUNCH],
    ],
  },
  // ---- Gigatriage batch 3 (ids 70133+). ----
  {
    // Evolved stage: Hoenn Linoone at Lv50 (Galarian Linoone is a separate species, so it is unaffected). Stats and
    // abilities are the team sheet's (the Discord thread posted a different kit). Moveset was marked Pending.
    id: ER_CROOKEGOON_SPECIES_ID,
    name: "Crookegoon",
    slug: "crookegoon",
    types: [PokemonType.NORMAL, PokemonType.GROUND],
    stats: [88, 120, 71, 50, 71, 130],
    actives: [5109, 5510, ER_COLLECTOR_ABILITY_ID],
    innates: [5511, AbilityId.QUICK_FEET, 5102],
    weight: 35,
    catchRate: 45,
    evolvesFrom: SpeciesId.LINOONE,
    evolveLevel: 50,
    learnsetSource: SpeciesId.LINOONE,
    learnsetAdditions: [
      [50, MoveId.KNOCK_OFF],
      [50, MoveId.DIG],
      [56, MoveId.EARTHQUAKE],
      [62, MoveId.SUCKER_PUNCH],
    ],
  },
  {
    // Playful Form; the Rumbling Form is a form of this species. No learnset was posted: Raichu's is a stand-in plus
    // biting and theme moves for the Strong Jaw abilities.
    id: ER_KAMIGUTORA_SPECIES_ID,
    name: "Kamigutora",
    slug: "kamigutora_playful",
    types: [PokemonType.ELECTRIC],
    stats: [100, 80, 80, 60, 80, 100],
    actives: [AbilityId.FRIEND_GUARD, 5088, AbilityId.FLUFFY],
    innates: [ER_SHOCK_AND_AWW_ABILITY_ID, ER_CUTENESS_AGGRESSION_ABILITY_ID, ER_DECEPTIVELY_CUTE_ABILITY_ID],
    weight: 20,
    catchRate: 45,
    learnsetSource: SpeciesId.RAICHU,
    learnsetAdditions: [
      [1, MoveId.BITE],
      [16, MoveId.THUNDER_FANG],
      [24, MoveId.WORK_UP],
      [28, MoveId.CRUNCH],
      [36, MoveId.THUNDEROUS_KICK],
      [44, MoveId.PLAY_ROUGH],
      [52, MoveId.ICE_FANG],
    ],
    eggTier: EggTier.EPIC,
    starterCost: 5,
    eggMoveSource: SpeciesId.RAICHU,
  },
  {
    // Arcane Force (5224) is the posted "Arcana Force". The post says Dragonair Lv55, but ER's Dragonite evolves at
    // Lv50, so a Lv55 edge would never be offered: Lv50 makes Dragonair offer both.
    id: ER_DRAGORAIN_SPECIES_ID,
    name: "Dragorain",
    slug: "dragorain",
    types: [PokemonType.DRAGON, PokemonType.FLYING, PokemonType.WATER],
    stats: [95, 85, 100, 125, 80, 115],
    actives: [AbilityId.DRIZZLE, AbilityId.SWIFT_SWIM, AbilityId.CLOUD_NINE],
    innates: [5032, 5094, 5224],
    weight: 60,
    catchRate: 45,
    evolvesFrom: SpeciesId.DRAGONAIR,
    evolveLevel: 50,
    learnsetSource: SpeciesId.DRAGONAIR,
    learnsetAdditions: [
      [30, MoveId.SURF],
      [45, MoveId.AIR_SLASH],
      [55, MoveId.HURRICANE],
    ],
  },
  {
    // Past paradox of Scyther. 6 Feet Under is Tectonize + Shallow Grave (the post offered Rest in Peace as the
    // alternative). The post says no shiny, but a real recolour was drawn on the board: the shiny files are used.
    id: ER_GHOULISH_GASH_SPECIES_ID,
    name: "Ghoulish Gash",
    slug: "ghoulish_gash",
    types: [PokemonType.GHOST, PokemonType.POISON],
    stats: [70, 114, 84, 114, 84, 104],
    actives: [5091, 5712, 5433],
    innates: [AbilityId.PROTOSYNTHESIS, ER_SIX_FEET_UNDER_ABILITY_ID, 5466],
    weight: 56,
    catchRate: 30,
    learnsetSource: SpeciesId.SCYTHER,
    eggTier: EggTier.EPIC,
    starterCost: 6,
    eggMoveSource: SpeciesId.SCYTHER,
  },
  {
    // A standalone regional form, not an evolution (the Lotiny pre-evolution was never made).
    id: ER_TROPIUS_MIRAGEA_SPECIES_ID,
    name: "Tropius (Miragea Form)",
    slug: "tropius_miragea",
    types: [PokemonType.GRASS, PokemonType.PSYCHIC],
    stats: [99, 90, 100, 72, 100, 51],
    actives: [5652, 5502, 5551],
    innates: [5534, AbilityId.SYNCHRONIZE, 5503],
    weight: 100,
    catchRate: 45,
    learnsetSource: SpeciesId.TROPIUS,
    eggTier: EggTier.EPIC,
    starterCost: 5,
    eggMoveSource: SpeciesId.TROPIUS,
  },
  {
    // Same BST as Larvesta, leaning special. Each innate is the first half of what the Mega gets.
    id: ER_LARVESTA_VERDANT_SPECIES_ID,
    name: "Larvesta Verdant",
    slug: "larvesta_verdant",
    types: [PokemonType.BUG, PokemonType.FAIRY],
    stats: [55, 55, 55, 70, 60, 65],
    actives: [AbilityId.SHIELD_DUST, AbilityId.SWARM, AbilityId.PSYCHIC_SURGE],
    innates: [5418, AbilityId.UNNERVE, 5666], // Hover / Unnerve / Foggy Eye
    weight: 28.8,
    catchRate: 45,
    learnsetSource: SpeciesId.LARVESTA,
    learnsetAdditions: [
      [1, MoveId.FAIRY_WIND],
      [24, MoveId.DISARMING_VOICE],
      [36, MoveId.PSYSHOCK],
    ],
    eggTier: EggTier.RARE,
    starterCost: 3,
    eggMoveSource: SpeciesId.LARVESTA,
  },
  {
    // The Mega's Ampstronomy is Psychic Surge + Amplifier, so the base keeps the two actives apart.
    id: ER_VOLCARONA_VERDANT_SPECIES_ID,
    name: "Volcarona Verdant",
    slug: "volcarona_verdant",
    types: [PokemonType.BUG, PokemonType.FAIRY],
    stats: [85, 60, 70, 125, 115, 95],
    actives: [AbilityId.SWARM, AbilityId.PSYCHIC_SURGE, 5115],
    innates: [5418, AbilityId.UNNERVE, 5329], // Hover / Unnerve / Greater Spirit
    weight: 46,
    catchRate: 45,
    evolvesFrom: ER_LARVESTA_VERDANT_SPECIES_ID,
    evolveLevel: 44,
    learnsetSource: SpeciesId.VOLCARONA,
    learnsetAdditions: [
      [44, MoveId.MOONBLAST],
      [44, MoveId.PSYCHIC],
      [56, MoveId.HYPER_VOICE],
      [60, MoveId.MOONLIGHT],
    ],
  },
  {
    id: ER_CLOCKWORK_SEWADDLE_SPECIES_ID,
    name: "Clockwork Sewaddle",
    slug: "clockwork_sewaddle",
    types: [PokemonType.STEEL, PokemonType.BUG],
    stats: [50, 83, 80, 35, 55, 62],
    actives: [AbilityId.SHELL_ARMOR, AbilityId.SWARM, AbilityId.AFTERMATH],
    innates: [5151, ER_TINKERER_ABILITY_ID, AbilityId.HEATPROOF],
    weight: 5,
    catchRate: 255,
    learnsetSource: SpeciesId.SEWADDLE,
    learnsetAdditions: [
      [4, MoveId.METAL_CLAW],
      [10, MoveId.IRON_DEFENSE],
      [20, MoveId.BULLET_PUNCH],
      [26, MoveId.GYRO_BALL],
      [34, MoveId.IRON_HEAD],
    ],
    eggTier: EggTier.RARE,
    starterCost: 3,
    eggMoveSource: SpeciesId.SEWADDLE,
  },
  {
    id: ER_CLOCKWORK_SWADLOON_SPECIES_ID,
    name: "Clockwork Swadloon",
    slug: "clockwork_swadloon",
    types: [PokemonType.STEEL, PokemonType.BUG],
    stats: [65, 73, 100, 40, 70, 32],
    actives: [AbilityId.SHELL_ARMOR, AbilityId.SWARM, AbilityId.AFTERMATH],
    innates: [5151, ER_TINKERER_ABILITY_ID, AbilityId.HEATPROOF],
    weight: 12,
    catchRate: 120,
    evolvesFrom: ER_CLOCKWORK_SEWADDLE_SPECIES_ID,
    evolveLevel: 16,
    learnsetSource: SpeciesId.SWADLOON,
    learnsetAdditions: [
      [1, MoveId.METAL_CLAW],
      [1, MoveId.IRON_DEFENSE],
      [1, MoveId.BULLET_PUNCH],
      [26, MoveId.GYRO_BALL],
      [34, MoveId.IRON_HEAD],
    ],
  },
  {
    id: ER_CLOCKWORK_LEAVANNY_SPECIES_ID,
    name: "Clockwork Leavanny",
    slug: "clockwork_leavanny",
    types: [PokemonType.STEEL, PokemonType.BUG],
    stats: [80, 118, 100, 50, 75, 87],
    actives: [AbilityId.SHELL_ARMOR, AbilityId.SWARM, 5009],
    innates: [ER_PINSTRESS_ABILITY_ID, AbilityId.DANCER, AbilityId.HEATPROOF],
    weight: 35,
    catchRate: 45,
    evolvesFrom: ER_CLOCKWORK_SWADLOON_SPECIES_ID,
    evolveLevel: 28,
    learnsetSource: SpeciesId.LEAVANNY,
    learnsetAdditions: [
      [1, MoveId.METAL_CLAW],
      [1, MoveId.IRON_DEFENSE],
      [1, MoveId.BULLET_PUNCH],
      [30, MoveId.GYRO_BALL],
      [34, MoveId.IRON_HEAD],
    ],
  },
  {
    // Newest post wins (the revised sheet's 85/85/70/135/130/30, not the first pitch's 120/80/70/125/100/55). An
    // evolved stage, so no starter cost. Learnset is Sunflora's plus Fire theme moves.
    id: ER_HYDRANEA_SPECIES_ID,
    name: "Hydranea",
    slug: "hydranea",
    category: "Beaming Sun Pokémon",
    types: [PokemonType.GRASS, PokemonType.FIRE],
    stats: [85, 85, 70, 135, 130, 30],
    actives: [AbilityId.CHLOROPHYLL, AbilityId.SOLAR_POWER, 5293], // Chlorophyll / Solar Power / Sun Basking
    innates: [ER_ALWAYS_SUNNY_ABILITY_ID, ER_FIELDS_OF_POSIES_ABILITY_ID, ER_PERENNIAL_ABILITY_ID],
    weight: 60,
    catchRate: 45,
    evolvesFrom: SpeciesId.SUNFLORA,
    evolveLevel: 55,
    learnsetSource: SpeciesId.SUNFLORA,
    learnsetAdditions: [
      [40, MoveId.FLAMETHROWER],
      [48, MoveId.HEAT_WAVE],
      [56, MoveId.SOLAR_BEAM],
      [62, MoveId.FIRE_BLAST],
    ],
  },
];

for (const def of ER_FAKEMON_PITCH_SPECIES) {
  if (def.locked) {
    lockErSpecies(def.id);
  }
}

/** Stable editor source mapping for every Discord fakemon-pitch species. */
export const ER_FAKEMON_PITCH_EDITOR_SPECIES = Object.freeze(
  Object.fromEntries(
    ER_FAKEMON_PITCH_SPECIES.map(def => {
      const speciesConst =
        def.editorConst
        ?? `SPECIES_${def.name
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "")}`;
      return [speciesConst, { id: def.id, slug: def.slug }] as const;
    }),
  ),
) as Readonly<Record<string, Readonly<{ id: number; slug: string }>>>;

export interface InjectErFakemonPitchSpeciesResult {
  registered: number;
  skipped: number;
  evolutionEdges: number;
}

export function injectErFakemonPitchSpecies(): InjectErFakemonPitchSpeciesResult {
  const result: InjectErFakemonPitchSpeciesResult = { registered: 0, skipped: 0, evolutionEdges: 0 };
  if (!isNewPokemonContentEnabled()) {
    return result;
  }
  const evolutions = pokemonEvolutions as Record<number, SpeciesEvolution[]>;

  for (const def of ER_FAKEMON_PITCH_SPECIES) {
    const added = registerErEditorMon({
      speciesId: def.id,
      name: def.name,
      slug: def.slug,
      ...(def.category === undefined ? {} : { category: def.category }),
      type1: def.types[0],
      type2: def.types[1] ?? null,
      extraTypes: def.types.length > 2 ? def.types.slice(2) : undefined,
      baseStats: def.stats,
      abilities: def.actives,
      innates: def.innates,
      catchRate: def.catchRate ?? 90,
      weight: def.weight,
    });
    added ? result.registered++ : result.skipped++;

    if (def.locked) {
      continue;
    }
    if (def.evolveLevel !== undefined) {
      for (const from of [def.evolvesFrom, def.alsoEvolvesFrom]) {
        if (from === undefined) {
          continue;
        }
        const list = (evolutions[from] ??= []);
        if (!list.some(edge => Number(edge.speciesId) === def.id)) {
          list.push(new SpeciesEvolution(def.id as SpeciesId, def.evolveLevel, null, null));
          result.evolutionEdges++;
        }
      }
    }
    if (def.evolveItem !== undefined && def.evolvesFrom !== undefined) {
      const list = (evolutions[def.evolvesFrom] ??= []);
      if (!list.some(edge => Number(edge.speciesId) === def.id)) {
        if (def.evolvesFrom === SpeciesId.PIKACHU) {
          for (const preFormKey of ["", "partner"]) {
            list.push(
              new SpeciesFormEvolution(def.id as SpeciesId, preFormKey, "", 1, def.evolveItem, null, [30, 35, 40]),
            );
          }
        } else {
          // Form-agnostic: Pumpkaboo's size forms all match, and evolve() resets the form index for a one-form target.
          list.push(new SpeciesEvolution(def.id as SpeciesId, 1, def.evolveItem, null, [30, 35, 40]));
        }
        result.evolutionEdges++;
      }
    }
    if (def.eggTier !== undefined) {
      (speciesEggTiers as Record<number, EggTier>)[def.id] = def.eggTier;
    }
    if (def.starterCost !== undefined) {
      (speciesStarterCosts as Record<number, number>)[def.id] = def.starterCost;
    }
  }
  return result;
}

/**
 * Elite Redux rewrites every vanilla stone evolution into a plain level edge (init-elite-redux-evolutions), so Pikachu
 * reaches Raichu at level 30 and the Thunder Stone would offer only Gorochu. This runs AFTER that pass and puts the
 * stone edge to the vanilla species back, just before the pitch species' own edge, so the stone shows a real choice.
 */
export function restoreErFakemonPitchStoneAlternatives(): number {
  if (!isNewPokemonContentEnabled()) {
    return 0;
  }
  const evolutions = pokemonEvolutions as Record<number, SpeciesEvolution[]>;
  let restored = 0;
  for (const def of ER_FAKEMON_PITCH_SPECIES) {
    const alt = def.evolveItemAlternative;
    if (def.locked || alt === undefined || def.evolveItem === undefined || def.evolvesFrom === undefined) {
      continue;
    }
    const list = evolutions[def.evolvesFrom] ?? [];
    for (const preFormKey of ["", "partner"]) {
      const has = list.some(
        e => e.speciesId === alt && e.item === def.evolveItem && (e.preFormKey ?? "") === preFormKey,
      );
      const own = list.findIndex(e => e.speciesId === def.id && (e.preFormKey ?? "") === preFormKey);
      if (!has && own >= 0) {
        list.splice(own, 0, new SpeciesFormEvolution(alt, preFormKey, "", 1, def.evolveItem, null, [30, 35, 40]));
        restored++;
      }
    }
  }
  return restored;
}

function cloneLevelMoves(
  sourceId: number,
  additions: ReadonlyArray<readonly [number, MoveId]> = [],
  removals: ReadonlyArray<MoveId> = [],
): [number, number][] {
  const table = pokemonSpeciesLevelMoves as Record<number, [number, number][]>;
  const moves = (table[sourceId] ?? [])
    .filter(([, move]) => !removals.includes(move))
    .map(([level, move]) => [level, move] as [number, number]);
  for (const [level, move] of additions) {
    if (!moves.some(([, existing]) => existing === move)) {
      moves.push([level, move]);
    }
  }
  moves.sort((a, b) => a[0] - b[0]);
  return moves;
}

export function applyErFakemonPitchLearnsets(): number {
  if (!isNewPokemonContentEnabled()) {
    return 0;
  }
  const table = pokemonSpeciesLevelMoves as Record<number, [number, number][]>;
  for (const def of ER_FAKEMON_PITCH_SPECIES) {
    table[def.id] = def.learnset
      ? def.learnset.map(([level, move]) => [level, move] as [number, number])
      : cloneLevelMoves(def.learnsetSource, def.learnsetAdditions, def.learnsetRemovals);
  }
  return ER_FAKEMON_PITCH_SPECIES.length;
}

export function applyErFakemonPitchEggMoves(): number {
  if (!isNewPokemonContentEnabled()) {
    return 0;
  }
  const table = speciesEggMoves as Record<number, MoveId[]>;
  let wired = 0;
  for (const def of ER_FAKEMON_PITCH_SPECIES) {
    if (def.eggMoveSource === undefined && def.eggMoves === undefined) {
      continue;
    }
    // Preserve explicit editor egg moves applied earlier by initEliteReduxEggMoves().
    if (table[def.id]?.length) {
      continue;
    }
    table[def.id] = def.eggMoves ? [...def.eggMoves] : [...(speciesEggMoves[def.eggMoveSource!] ?? [])];
    wired++;
  }
  return wired;
}

export function applyErFakemonPitchTmCompatibility(): number {
  if (!isNewPokemonContentEnabled()) {
    return 0;
  }
  type FormTmEntry = [SpeciesId, ...string[]];
  const bySpecies = speciesTmMoves as Record<number, (MoveId | [unknown, MoveId])[]>;
  const byMove = tmSpecies as Record<number, (SpeciesId | FormTmEntry)[]>;

  for (const def of ER_FAKEMON_PITCH_SPECIES) {
    const inherited = (bySpecies[def.learnsetSource] ?? [])
      .map(entry => (Array.isArray(entry) ? entry[1] : entry))
      .filter(move => !def.learnsetRemovals?.includes(move));
    const additions = (def.learnsetAdditions ?? []).map(([, move]) => move);
    const moves = [...new Set([...inherited, ...additions])];
    bySpecies[def.id] = [...moves];
    for (const move of moves) {
      const compatible = byMove[move];
      if (compatible && !compatible.some(entry => !Array.isArray(entry) && Number(entry) === def.id)) {
        compatible.push(def.id as SpeciesId);
      }
    }
  }
  return ER_FAKEMON_PITCH_SPECIES.length;
}
