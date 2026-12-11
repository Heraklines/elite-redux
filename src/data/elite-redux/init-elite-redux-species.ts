// =============================================================================
// Elite Redux — Phase B Task B1a: install ER 3-passive triples on vanilla species.
//
// Reads the auto-generated ER drafts (`er-species.ts`) and, for each entry whose
// pokerogue species id is < VANILLA_ID_CUTOFF (i.e., maps to an existing
// vanilla `SpeciesId`), calls `setPassives()` on the corresponding
// `PokemonSpecies` instance with the ER ability ids mapped through
// `ER_ID_MAP.abilities`.
//
// This unlocks the 3-passive UI (A16's `getPassiveCount() > 1` gate) for the
// ~1025 vanilla pokerogue species that ER provides innates for. ER-custom
// species (pokerogue id ≥ VANILLA_ID_CUTOFF) are skipped here — B1b adds them
// as fresh `PokemonSpecies` instances.
// =============================================================================

import { allSpecies } from "#data/data-lists";
import { dexAbilityId } from "#data/elite-redux/er-ability-position-map";
import {
  installErFormSpriteRedirect,
  installErSpeciesFormSpriteDispatch,
} from "#data/elite-redux/er-form-sprite-redirect";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { isErLockedSpecies } from "#data/elite-redux/er-locked-species";
import { ER_MEGA_FORMS } from "#data/elite-redux/er-mega-forms";
import { ER_SPECIES } from "#data/elite-redux/er-species";
import { ER_SPRITE_MANIFEST } from "#data/elite-redux/er-sprite-manifest";
import { getErSpriteSlug } from "#data/elite-redux/init-elite-redux-custom-species";
import { PokemonForm } from "#data/pokemon-species";
import { AbilityId } from "#enums/ability-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";

/**
 * ER's `typeT` ordering differs from pokerogue's `PokemonType` enum. This map
 * resolves an ER type id (0..19) to the matching pokerogue `PokemonType`.
 *
 * ER order: Normal, Fighting, Fire, Ice, Electric, Bug, Flying, Steel, Grass,
 *           Ground, Poison, Dark, Water, Psychic, Rock, Dragon, Ghost, Fairy,
 *           Mystery, None.
 * Pokerogue order: Normal, Fighting, Flying, Poison, Ground, Rock, Bug, Ghost,
 *                  Steel, Fire, Water, Grass, Electric, Psychic, Ice, Dragon,
 *                  Dark, Fairy.
 *
 * Sentinel 18 (Mystery) and 19 (None) map to `null` to signal "no type" —
 * callers should treat that as the absence of a secondary type, NOT
 * `PokemonType.UNKNOWN` (which is gameplay-typeless rather than data-absent).
 */
const ER_TYPE_TO_POKEROGUE: readonly (PokemonType | null)[] = [
  PokemonType.NORMAL, // 0
  PokemonType.FIGHTING, // 1
  PokemonType.FIRE, // 2
  PokemonType.ICE, // 3
  PokemonType.ELECTRIC, // 4
  PokemonType.BUG, // 5
  PokemonType.FLYING, // 6
  PokemonType.STEEL, // 7
  PokemonType.GRASS, // 8
  PokemonType.GROUND, // 9
  PokemonType.POISON, // 10
  PokemonType.DARK, // 11
  PokemonType.WATER, // 12
  PokemonType.PSYCHIC, // 13
  PokemonType.ROCK, // 14
  PokemonType.DRAGON, // 15
  PokemonType.GHOST, // 16
  PokemonType.FAIRY, // 17
  null, // 18 Mystery
  null, // 19 None
  PokemonType.STELLAR, // 20 Stellar - e.g. Terapagos Primal. Was missing, so mapErType
  // returned null for its primary type and the whole mega-form injection failed
  // ("ER mega target 1850 has no primary type"), leaving it unregistered as a Mega (#9).
];

function mapErType(erTypeId: number | null): PokemonType | null {
  if (erTypeId === null || erTypeId < 0 || erTypeId >= ER_TYPE_TO_POKEROGUE.length) {
    return null;
  }
  return ER_TYPE_TO_POKEROGUE[erTypeId];
}

/**
 * Numeric cutoff for "vanilla pokerogue" species ids. ER-custom species are
 * assigned fresh ids ≥ 10000 by the id-map builder (see `er-id-map.ts`).
 */
const VANILLA_ID_CUTOFF = 10000;

/** Aggregated result of a single `initEliteReduxSpecies()` run. */
export interface InitEliteReduxSpeciesResult {
  /** Number of vanilla species that received a 3-passive triple. */
  vanillaCount: number;
  /** Number of ER-custom species skipped (B1b's job). */
  customSkipped: number;
  /** Number of non-base FORMS (mega / primal / origin) that received ER passives. */
  formCount: number;
  /** Non-fatal issues encountered (missing mappings, missing species). */
  errors: string[];
}

/**
 * Pokerogue form keys (e.g. `"mega"`, `"mega-x"`, `"primal"`) map to ER
 * species-name suffixes. ER ships e.g. `SPECIES_VENUSAUR_MEGA_REDUX` and
 * `SPECIES_CHARIZARD_MEGA_X_REDUX` as separate species records (id ≥ 10000),
 * with their innates representing the mega/primal-form's passive triple.
 *
 * The mapping derives the candidate ER name from the base species' const
 * (`SPECIES_VENUSAUR`) + the form's pokerogue key (`mega` → `MEGA`) + the
 * `_REDUX` suffix ER uses for its custom species names.
 */
/**
 * Pokerogue form keys whose ER species-const suffix is spelled differently
 * (#361): pokerogue squashes some multi-word styles into one token while ER
 * separates them with underscores. Without the alias the per-form ER record
 * lookup misses and the form silently inherits the BASE form's kit (Pom-Pom
 * Oricorio showed Baile's Flash Fire innate instead of its own Lightning Rod).
 */
const ER_FORM_KEY_SUFFIX_ALIASES: Readonly<Record<string, string>> = {
  POMPOM: "POM_POM", // Oricorio Pom-Pom style
};

function deriveErFormSpeciesConst(baseConst: string, formKey: string, hasReduxRegional: boolean): readonly string[] {
  const upperFormKey = formKey.toUpperCase().replace(/-/g, "_");
  const canonical = `${baseConst}_${upperFormKey}`; // e.g. SPECIES_BEEDRILL_MEGA
  const redux = `${baseConst}_${upperFormKey}_REDUX`; // e.g. SPECIES_BEEDRILL_MEGA_REDUX
  // `_X_MEGA_REDUX` is AMBIGUOUS:
  //   - When the base species ALSO has a `_REDUX` regional form, `_X_MEGA_REDUX`
  //     is that REGIONAL form's mega (different typing — e.g. Beedrill's regional
  //     mega is Ice/Poison while canonical Mega Beedrill is Bug/Poison). The
  //     CANONICAL mega form must use `_MEGA`, NOT `_MEGA_REDUX`.
  //   - When there's no regional redux form, `_X_MEGA_REDUX` is a genuine new /
  //     rebalanced canonical mega (e.g. Machamp), so prefer it.
  // So: canonical-first when a regional redux exists; redux-first otherwise.
  // (The fallback still covers the case where only one of the two records ships.)
  const candidates = hasReduxRegional ? [canonical, redux] : [redux, canonical];
  // Calyrex's pokerogue form keys are "ice"/"shadow", but ER ships the form
  // species as SPECIES_CALYREX_ICE_RIDER / _SHADOW_RIDER. Without the "_RIDER"
  // suffix the lookup misses and the rider forms get no ER innates (user report:
  // "Calyrex hasn't innates"). Add the "_RIDER" variants as fallbacks.
  if (upperFormKey === "ICE" || upperFormKey === "SHADOW") {
    candidates.push(`${baseConst}_${upperFormKey}_RIDER`);
  }
  // Zacian/Zamazenta's pokerogue Crowned form key is "crowned", but ER ships the
  // Crowned form species as SPECIES_ZACIAN_CROWNED_SWORD / _ZAMAZENTA_CROWNED_SHIELD.
  // Without these the "crowned" lookup misses and the form silently inherits the
  // BASE species kit (Zacian Crowned showed Intimidate + Intrepid Sword/Anger Point/
  // Pixilate instead of Crowned Sword + Steelworker/Battle Armor/Keen Edge). Only the
  // matching one resolves per species; the other simply isn't in erDraftByConst.
  if (upperFormKey === "CROWNED") {
    candidates.push(`${baseConst}_CROWNED_SWORD`, `${baseConst}_CROWNED_SHIELD`);
  }
  // Spelling aliases (#361) — e.g. pokerogue "pompom" vs ER "_POM_POM".
  const alias = ER_FORM_KEY_SUFFIX_ALIASES[upperFormKey];
  if (alias) {
    candidates.push(`${baseConst}_${alias}`);
  }
  return candidates;
}

/**
 * Install ER's 3-innate passive triples onto the existing vanilla pokerogue
 * species. Idempotent: safe to call multiple times — the second call overwrites
 * the first with the same data.
 *
 * Defensive: if `allSpecies` is empty (e.g., the species table hasn't been
 * initialized yet by `initSpecies()`), the function returns immediately with
 * a warning. Callers are responsible for ordering — wire this AFTER
 * `initSpecies()` in `initializeGame()`.
 */
export function initEliteReduxSpecies(): InitEliteReduxSpeciesResult {
  const result: InitEliteReduxSpeciesResult = {
    vanillaCount: 0,
    customSkipped: 0,
    formCount: 0,
    errors: [],
  };

  if (allSpecies.length === 0) {
    console.warn("[ER B1a] initEliteReduxSpecies(): allSpecies is empty — skipping");
    return result;
  }

  // Build a O(1) speciesId → PokemonSpecies lookup once.
  const byId = new Map<number, (typeof allSpecies)[number]>();
  for (const species of allSpecies) {
    byId.set(species.speciesId, species);
  }

  // Elite Redux (#450): Castform's Foggy form (Forecast's response to ER Fog
  // weather) uses ER custom art at the `castform_foggy` slug - there is no vanilla
  // `castform-foggy` sprite. Redirect just that form's sprite/icon to the ER slug,
  // mirroring how injected ER-art forms are handled elsewhere in this module.
  const foggyCastform = byId.get(SpeciesId.CASTFORM)?.forms.find(f => f.formKey === "foggy");
  if (foggyCastform) {
    installErFormSpriteRedirect(foggyCastform, "castform_foggy");
  }

  // Build a O(1) ER speciesConst → draft lookup for the form-mapping pass.
  // (ER ships mega/primal forms as separate species records keyed by name.)
  const erDraftByConst = new Map<string, (typeof ER_SPECIES)[number]>();
  for (const draft of ER_SPECIES) {
    erDraftByConst.set(draft.speciesConst, draft);
  }

  for (const draft of ER_SPECIES) {
    const pokerogueId = ER_ID_MAP.species[draft.id];
    if (pokerogueId === undefined) {
      result.errors.push(`No pokerogue id mapping for ER species ${draft.id} (${draft.speciesConst})`);
      continue;
    }

    if (pokerogueId >= VANILLA_ID_CUTOFF) {
      // ER-custom species — added by B1b, not here.
      result.customSkipped++;
      continue;
    }

    const species = byId.get(pokerogueId);
    if (!species) {
      result.errors.push(`Pokerogue species ${pokerogueId} (ER ${draft.speciesConst}) not found in allSpecies`);
      continue;
    }

    const passives: readonly [AbilityId, AbilityId, AbilityId] = [
      mapAbilityId(draft.innates[0]),
      mapAbilityId(draft.innates[1]),
      mapAbilityId(draft.innates[2]),
    ];

    species.setPassives(passives);

    // ER base stats — vanilla pokerogue keeps gen-X canon, but ER rebalances
    // many species (e.g. Meganium SpA 83→93 BST 525→535). Without applying
    // these, every species in the port runs with pokerogue's stat line, not
    // ER's, leading to silently-wrong damage calculations in battle.
    species.setBaseStats(draft.baseStats);

    // ER type changes — many species are re-typed (e.g. Meganium becomes
    // Grass/Fairy instead of pure Grass). type1 is required; type2 is
    // optional (null = single type).
    const type1 = mapErType(draft.types[0]);
    const type2 = mapErType(draft.types[1]);
    if (type1 !== null) {
      species.setTypes(type1, type2);
    }

    // ER `abis[]` is the active-ability TRIPLE the player picks one from
    // (mapped to pokerogue's ability1 / ability2 / abilityHidden). Without
    // this, vanilla species silently use pokerogue's actives — e.g.
    // Bulbasaur shows Overgrow when ER actually offers Chloroplast / Pastel
    // Veil / Chlorophyll.
    const actives: readonly [AbilityId, AbilityId, AbilityId] = [
      mapAbilityId(draft.abilities[0]),
      mapAbilityId(draft.abilities[1]),
      mapAbilityId(draft.abilities[2]),
    ];
    if (actives[0] !== AbilityId.NONE) {
      // Only apply when the ER source actually has a primary active — defensive
      // against species whose `abis` is all zeros (none in current data, but
      // future ROM revisions may add such rows).
      species.setActiveAbilities(actives);
    }

    result.vanillaCount++;

    // Also install ER innates on each non-base FORM of this species (mega,
    // mega-x, mega-y, primal, origin). ER ships those forms as separate
    // species records (e.g. SPECIES_VENUSAUR_MEGA_REDUX) — we look each up
    // by name and copy its innates onto the pokerogue PokemonForm instance.
    // This fixes the "mega-form-passives" gap documented in the fusion +
    // transform audit (post-Phase-B).
    for (const form of species.forms) {
      // Resolve an ER form-SPECIFIC draft (mega / primal / origin variants ship
      // as their own ER species records, e.g. SPECIES_VENUSAUR_MEGA_REDUX). The
      // base form (formKey === "") never has one.
      let formDraft: (typeof ER_SPECIES)[number] | undefined;
      if (form.formKey) {
        // Whether this base species also ships a `_REDUX` regional form. If so,
        // its `_X_MEGA_REDUX` record is that regional form's mega (different
        // typing) and must NOT override the canonical mega form — see
        // deriveErFormSpeciesConst.
        const hasReduxRegional = erDraftByConst.has(`${draft.speciesConst}_REDUX`);
        for (const candidate of deriveErFormSpeciesConst(draft.speciesConst, form.formKey, hasReduxRegional)) {
          formDraft = erDraftByConst.get(candidate);
          if (formDraft) {
            break;
          }
        }
      }

      if (!formDraft) {
        // No ER form-specific data: the base form (formIndex 0) OR a vanilla
        // form-change ER doesn't re-stat (e.g. Eiscue Ice/Noice Face, Aegislash
        // Shield/Blade, Cramorant Gulping). pokerogue resolves a battler's
        // ability/passives THROUGH its active form, so the species-level
        // setActiveAbilities/setPassives above never reach these forms — they
        // kept their VANILLA constructor abilities. That is exactly how Eiscue
        // showed Ice Face (its vanilla ability, which is also an ER innate) and
        // Gyarados showed Intimidate. Inherit the species' ER actives + innates
        // so the form matches what the starter/pokedex screens display.
        form.setPassives(passives);
        if (actives[0] !== AbilityId.NONE) {
          form.setActiveAbilities(actives);
        }
        // The DEFAULT form (index 0) must also inherit the species' ER base STATS
        // and type override. setBaseStats above writes the species-level stats, but
        // the Pokedex/summary read the FORM's stats - so a species pokerogue ships
        // with a native form (e.g. Beedrill, which has a vanilla Mega, so forms[0]
        // is a pre-built vanilla base form) displayed VANILLA base stats in the dex
        // even though battle used the ER species stats. Mirror the species stats +
        // types onto the base form. Gated to forms[0] so NON-default forms that
        // legitimately differ but lack their own ER record (Wormadam cloaks, Rotom
        // appliances, Lycanroc forms) keep their own vanilla kit.
        if (species.forms[0] === form) {
          form.setBaseStats(draft.baseStats);
          if (type1 !== null) {
            form.setTypes(type1, type2);
          }
        }
        continue;
      }
      const rawFormPassives: readonly [AbilityId, AbilityId, AbilityId] = [
        mapAbilityId(formDraft.innates[0]),
        mapAbilityId(formDraft.innates[1]),
        mapAbilityId(formDraft.innates[2]),
      ];
      // ER data hole (#367): some form records ship innates [0,0,0] (e.g.
      // Sinistea/Polteageist ANTIQUE) — applying them verbatim WIPED the
      // form's innates (user report: "the special form for Sinistea doesn't
      // have any innates"). Inherit the base species' ER innates instead.
      let formPassives = rawFormPassives.every(a => a === AbilityId.NONE) ? passives : rawFormPassives;
      formPassives = upgradePrimalCascoonPassives(species.speciesId, form.formKey, formPassives);
      form.setPassives(formPassives);

      // Mega forms have their own stat lines and type assignments in ER
      // (Mega Venusaur is Grass/Poison with different stats than the base).
      form.setBaseStats(formDraft.baseStats);
      const formType1 = mapErType(formDraft.types[0]);
      const formType2 = mapErType(formDraft.types[1]);
      if (formType1 !== null) {
        form.setTypes(formType1, formType2);
      }

      // Same active-ability override as the base species. Mega forms in ER
      // (e.g. SPECIES_VENUSAUR_MEGA_REDUX) carry their own `abis[]` triple
      // — without this they keep the base form's actives.
      const formActives: readonly [AbilityId, AbilityId, AbilityId] = [
        mapAbilityId(formDraft.abilities[0]),
        mapAbilityId(formDraft.abilities[1]),
        mapAbilityId(formDraft.abilities[2]),
      ];
      if (formActives[0] !== AbilityId.NONE) {
        form.setActiveAbilities(formActives);
      }

      result.formCount++;
    }

    // ER introduces NEW megas for species that have no vanilla mega (e.g.
    // Meganium Mega, Typhlosion Mega, Feraligatr Mega — none exist in mainline
    // games). For each such ER mega variant whose pokerogue base species has
    // no matching form key, inject a fresh PokemonForm onto species.forms so
    // the dex's form-cycle button can switch to it.
    injectMissingErMegaForms(species, draft, erDraftByConst, result);
  }

  // Paldea Tauros: ER ships the three breeds (Combat/Blaze/Aqua) as SEPARATE
  // custom species records, but pokerogue models them as the three FORMS of
  // PALDEA_TAUROS. The main loop only applied ER data to the custom-id species,
  // so the pokerogue forms kept their VANILLA abilities + a single passive. Copy
  // each breed draft's full ER kit (actives + 3 innates + stats + types) onto the
  // matching form so every breed gets its proper abilities and passives.
  const paldeaTaurosBreedByFormKey: Readonly<Record<string, string>> = {
    combat: "SPECIES_TAUROS_PALDEAN_COMBAT_BREED",
    blaze: "SPECIES_TAUROS_PALDEAN_BLAZE_BREED",
    aqua: "SPECIES_TAUROS_PALDEAN_AQUA_BREED",
  };
  const paldeaTauros = byId.get(SpeciesId.PALDEA_TAUROS);
  if (paldeaTauros) {
    for (const form of paldeaTauros.forms) {
      const breedDraft = erDraftByConst.get(paldeaTaurosBreedByFormKey[form.formKey] ?? "");
      if (!breedDraft) {
        continue;
      }
      form.setPassives([
        mapAbilityId(breedDraft.innates[0]),
        mapAbilityId(breedDraft.innates[1]),
        mapAbilityId(breedDraft.innates[2]),
      ]);
      const breedActives: readonly [AbilityId, AbilityId, AbilityId] = [
        mapAbilityId(breedDraft.abilities[0]),
        mapAbilityId(breedDraft.abilities[1]),
        mapAbilityId(breedDraft.abilities[2]),
      ];
      if (breedActives[0] !== AbilityId.NONE) {
        form.setActiveAbilities(breedActives);
      }
      form.setBaseStats(breedDraft.baseStats);
      const breedType1 = mapErType(breedDraft.types[0]);
      const breedType2 = mapErType(breedDraft.types[1]);
      if (breedType1 !== null) {
        form.setTypes(breedType1, breedType2);
      }
      result.formCount++;
    }
  }

  // Bloodmoon Ursaluna: pokerogue models it as a standalone first-class species
  // (BLOODMOON_URSALUNA = 8901), but ER's id-map sends the ER draft
  // (SPECIES_URSALUNA_BLOODMOON) to a custom id >= 10000, so the main loop SKIPS it
  // (custom-id) and a phantom custom species gets the kit instead. The real 8901 then
  // falls back to its single vanilla passive (Berserk) -> the reported "only 1 of 3
  // passives". Give 8901 the same main-loop treatment from its ER draft.
  const bloodmoonDraft = erDraftByConst.get("SPECIES_URSALUNA_BLOODMOON");
  const bloodmoon = byId.get(SpeciesId.BLOODMOON_URSALUNA);
  if (bloodmoonDraft && bloodmoon) {
    bloodmoon.setPassives([
      mapAbilityId(bloodmoonDraft.innates[0]),
      mapAbilityId(bloodmoonDraft.innates[1]),
      mapAbilityId(bloodmoonDraft.innates[2]),
    ]);
    bloodmoon.setBaseStats(bloodmoonDraft.baseStats);
    const bloodmoonType1 = mapErType(bloodmoonDraft.types[0]);
    const bloodmoonType2 = mapErType(bloodmoonDraft.types[1]);
    if (bloodmoonType1 !== null) {
      bloodmoon.setTypes(bloodmoonType1, bloodmoonType2);
    }
    const bloodmoonActives: readonly [AbilityId, AbilityId, AbilityId] = [
      mapAbilityId(bloodmoonDraft.abilities[0]),
      mapAbilityId(bloodmoonDraft.abilities[1]),
      mapAbilityId(bloodmoonDraft.abilities[2]),
    ];
    if (bloodmoonActives[0] !== AbilityId.NONE) {
      bloodmoon.setActiveAbilities(bloodmoonActives);
    }
  }

  return result;
}

/**
 * Form-key suffixes ER ships on a base species' const. Order matters — more
 * specific suffixes MUST come before more general ones (e.g. "_MEGA_X" before
 * "_MEGA") so the longest match wins. `null` formKey is intentionally never
 * produced — only non-base forms.
 *
 * Covers all 5 ER form families that appear on base species (from suffix
 * audit of v2.65 dump): split megas (X/Y), single mega, primal, origin, and
 * the regional variants (Alolan / Galarian / Hisuian / Paldean / Hisuian-Mega
 * combos). Total ~250 forms across all suffixes.
 */
const ER_FORM_SUFFIXES: readonly { suffix: string; formKey: string; formName: string }[] = [
  // Split megas (must precede plain _MEGA). ER ships a SECOND mega ("Mega Z") for a few lines
  // (Absol / Charizard / Garchomp / Lucario) as its own SPECIES_*_MEGA_Z record - injecting it here
  // makes it a real fieldable form so the showdown stage strip enumerates BOTH megas (the maintainer's
  // "Garchomp has two megas" fix). Reached only by direct-field (showdown); no form-change trigger.
  { suffix: "_MEGA_X", formKey: "mega-x", formName: "Mega X" },
  { suffix: "_MEGA_Y", formKey: "mega-y", formName: "Mega Y" },
  { suffix: "_MEGA_Z", formKey: "mega-z", formName: "Mega Z" },
  // Regional + mega combos (must precede plain regional suffixes)
  { suffix: "_HISUIAN_MEGA", formKey: "hisui-mega", formName: "Hisuian Mega" },
  { suffix: "_MEGA_GALARIAN", formKey: "galar-mega", formName: "Galarian Mega" },
  // Special-form megas
  { suffix: "_PRIMAL", formKey: "primal", formName: "Primal" },
  { suffix: "_ORIGIN", formKey: "origin", formName: "Origin" },
  // Plain mega
  { suffix: "_MEGA", formKey: "mega", formName: "Mega" },
  // Regional variants
  { suffix: "_ALOLAN", formKey: "alola", formName: "Alolan" },
  { suffix: "_GALARIAN", formKey: "galar", formName: "Galarian" },
  { suffix: "_HISUIAN", formKey: "hisui", formName: "Hisuian" },
  { suffix: "_PALDEAN", formKey: "paldea", formName: "Paldean" },
  // Forme variants (Castform / Deoxys / Rotom / Lycanroc-style)
  { suffix: "_SUNNY", formKey: "sunny", formName: "Sunny" },
  { suffix: "_RAINY", formKey: "rainy", formName: "Rainy" },
  { suffix: "_SNOWY", formKey: "snowy", formName: "Snowy" },
  { suffix: "_ATTACK", formKey: "attack", formName: "Attack" },
  { suffix: "_DEFENSE", formKey: "defense", formName: "Defense" },
  { suffix: "_SPEED", formKey: "speed", formName: "Speed" },
  { suffix: "_HEAT", formKey: "heat", formName: "Heat" },
  // Elite Redux "Redux" variants — region-variant-style alternate forms ER
  // added for vanilla mons (e.g. SPECIES_TAUROS_REDUX, SPECIES_MINCCINO_REDUX,
  // SPECIES_SINISTEA_REDUX). They're chosen at start like Alolan/Galarian
  // variants, NOT reached via leveling/evolving. Must be LAST in the table —
  // longest-match-first ensures more-specific suffixes (_MEGA_REDUX,
  // _REDUX_MEGA) win first.
  //
  // Pure `_REDUX` species without a vanilla base (e.g. SPECIES_CRABRUISER_REDUX,
  // SPECIES_BEWARDEN_REDUX — entirely new ER mons) fall through to the
  // standalone-species branch and stay as their own dex entries.
  { suffix: "_REDUX", formKey: "redux", formName: "Redux" },
];

/**
 * ER sprite slug keyed by ER species id (from the sprite manifest). Used to
 * redirect injected ER mega forms to their `elite-redux/{slug}/…` art — ER-new
 * megas (on species with no vanilla mega, e.g. Goodra, Meganium, Typhlosion)
 * would otherwise resolve to the vanilla `{speciesId}-mega` path, which has no
 * asset → 403 → "substitute" placeholder (and, on the live build, a loader
 * stall). The ER art exists under the slug; this points the form at it.
 */
const ER_SLUG_BY_ER_ID = new Map<number, string>(ER_SPRITE_MANIFEST.map(e => [e.speciesId, e.slug]));

/** ER mega targets whose shipped front.png is still the '?' placeholder (locked species): no form until real art lands. */
const isPlaceholderArtMegaTarget = (erId: number): boolean => isErLockedSpecies(ER_ID_MAP.species[erId]);

/**
 * Look for ER `${baseConst}${suffix}` variants of this species. If the base
 * pokerogue species already has a form with the matching `formKey`, the
 * existing form loop above already patched it — skip. Otherwise construct a
 * new PokemonForm with the ER variant's stats / types / abilities / passives
 * and push it onto `species.forms` so the dex form-cycle picks it up.
 */
function injectMissingErMegaForms(
  species: (typeof allSpecies)[number],
  draft: (typeof ER_SPECIES)[number],
  erDraftByConst: Map<string, (typeof ER_SPECIES)[number]>,
  result: InitEliteReduxSpeciesResult,
): void {
  // Pokerogue convention: when a species has multiple forms, formIndex 0 is
  // ALWAYS the "Normal" base form (formKey = ""). Adding a Mega without a
  // base-form predecessor leaves the dex defaulting to formIndex 0 = Mega,
  // which crashes downstream renders (sprite lookup, evolutions menu).
  //
  // Strategy: detect whether THIS species will receive any new ER form
  // injections. If yes AND species.forms is currently empty, seed a "Normal"
  // base form first so the new injected forms land at index >= 1.
  const willInject = ER_FORM_SUFFIXES.some(
    ({ suffix, formKey }) =>
      erDraftByConst.has(`${draft.speciesConst}${suffix}`)
      && !isPlaceholderArtMegaTarget(erDraftByConst.get(`${draft.speciesConst}${suffix}`)!.id)
      && !species.forms.some(f => f.formKey === formKey),
  );
  if (willInject && species.forms.length === 0) {
    const baseForm = new PokemonForm(
      "Normal",
      "",
      species.type1,
      species.type2,
      species.height,
      species.weight,
      species.ability1,
      species.ability2,
      species.abilityHidden,
      species.baseTotal,
      species.baseStats[0],
      species.baseStats[1],
      species.baseStats[2],
      species.baseStats[3],
      species.baseStats[4],
      species.baseStats[5],
      species.catchRate,
      species.baseFriendship,
      species.baseExp,
      species.genderDiffs, // keep the base species female sprite lookup
      null, // formSpriteKey — null = use base species sprite key
      true, // isStarterSelectable — the base form should remain selectable
      false, // isUnobtainable
    );
    // Mirror the base species's 3-passive triple so PokemonForm-level
    // lookups don't fall back to legacy single-passive.
    const basePassives = species.getPassiveAbilities();
    baseForm.setPassives(basePassives);
    const baseMut = baseForm as unknown as { speciesId: number; formIndex: number; generation: number };
    baseMut.speciesId = species.speciesId;
    baseMut.formIndex = 0;
    baseMut.generation = species.generation;
    (species.forms as unknown as PokemonForm[]).push(baseForm);
  }

  for (const { suffix, formKey, formName } of ER_FORM_SUFFIXES) {
    const erConst = `${draft.speciesConst}${suffix}`;
    const formDraft = erDraftByConst.get(erConst);
    if (!formDraft || isPlaceholderArtMegaTarget(formDraft.id)) {
      continue;
    }
    // Already present as a form? Existing-form loop handled it.
    if (species.forms.some(f => f.formKey === formKey)) {
      continue;
    }

    const formType1 = mapErType(formDraft.types[0]);
    if (formType1 === null) {
      continue;
    }
    const formType2 = mapErType(formDraft.types[1]);
    const ab1 = mapAbilityId(formDraft.abilities[0]);
    const ab2 = mapAbilityId(formDraft.abilities[1]);
    const abH = mapAbilityId(formDraft.abilities[2]);
    const [hp, atk, def, spatk, spdef, spd] = formDraft.baseStats;
    const baseTotal = hp + atk + def + spatk + spdef + spd;
    const form = new PokemonForm(
      formName,
      formKey,
      formType1,
      formType2,
      species.height, // height — reuse base; ER source dump doesn't ship per-form hw
      species.weight,
      ab1,
      ab2,
      abH,
      baseTotal,
      hp,
      atk,
      def,
      spatk,
      spdef,
      spd,
      species.catchRate,
      species.baseFriendship,
      species.baseExp,
      false, // genderDiffs
      null, // formSpriteKey — pokerogue derives from formKey
      // Redux variants are region-variant-style forms chosen AT START (like
      // Alolan/Galarian), so they must be starter-selectable — otherwise a player
      // who only owns the Redux form (caught before the base) can't use it. Mega /
      // Primal / Origin etc. stay non-selectable (battle/evolution-only forms).
      formKey === "redux", // isStarterSelectable
      false, // isUnobtainable
    );
    // Wire the 3-passive override (PokemonForm extends PokemonSpeciesForm so
    // setPassives is available). Stats / types are already set via constructor;
    // setActiveAbilities is redundant but harmless if called.
    form.setPassives(
      upgradePrimalCascoonPassives(species.speciesId, form.formKey, [
        mapAbilityId(formDraft.innates[0]),
        mapAbilityId(formDraft.innates[1]),
        mapAbilityId(formDraft.innates[2]),
      ]),
    );
    // PokemonForm-private fields (speciesId, formIndex, generation) are
    // assigned by the PokemonSpecies constructor's `forms.forEach` block —
    // since we're pushing after construction, we set them here.
    const formMut = form as unknown as { speciesId: number; formIndex: number; generation: number };
    formMut.speciesId = species.speciesId;
    formMut.formIndex = species.forms.length;
    formMut.generation = species.generation;

    (species.forms as unknown as PokemonForm[]).push(form);

    // Redirect the injected mega form's sprite/icon to its ER-custom art. ER-new
    // megas (species with no vanilla mega) would otherwise resolve to the vanilla
    // `{speciesId}-{formKey}` path (e.g. `6706-mega` for Goodra Hisuian Mega),
    // which has no asset → 403 → substitute placeholder + a loader stall on the
    // live build. The ER art lives under the slug, so point the form at it.
    const megaSlug = ER_SLUG_BY_ER_ID.get(formDraft.id);
    if (megaSlug) {
      installErFormSpriteRedirect(form, megaSlug);
    }

    result.formCount++;
  }
}

/**
 * ER source abilities that must resolve to an already-implemented VANILLA
 * pokerogue ability rather than an ER-custom slot.
 *
 * The auto-generated ER export collapsed both "As One" variants onto id 266 and
 * dropped id 267, so `ER_ID_MAP.abilities` sends 266→5004 / 267→5005 — ER-custom
 * slots that are either a no-op placeholder (As One's archetype is "unknown", so
 * the dispatcher wires zero AbAttrs) or never built at all (267 has no draft).
 * Result: Calyrex Ice/Shadow Rider rendered a blank, non-functional main ability
 * (user report + Pokédex crash). ER "As One" is mechanically identical to the
 * vanilla ability (Unnerve + Chilling/Grim Neigh), which pokerogue already
 * implements fully — so remap to the real abilities to get correct name,
 * description, AND behavior.
 */
const ER_ABILITY_ID_REMAP: Readonly<Record<number, AbilityId>> = {
  266: AbilityId.AS_ONE_GLASTRIER, // As One (Unnerve + Chilling Neigh) — Calyrex Ice Rider
  267: AbilityId.AS_ONE_SPECTRIER, // As One (Unnerve + Grim Neigh) — Calyrex Shadow Rider
};

/**
 * Resolve an ER ability id to a pokerogue `AbilityId`. Returns `AbilityId.NONE`
 * for empty slots (ER stores `0` for "no innate") and for unmapped ids
 * (defensive — shouldn't happen if `er-id-map.ts` is complete).
 */
export function mapErAbilityId(erAbilityId: number): AbilityId {
  return mapAbilityId(erAbilityId);
}

function mapAbilityId(erAbilityId: number): AbilityId {
  if (erAbilityId === 0) {
    return AbilityId.NONE;
  }
  // er-species refs are array POSITIONS; the engine / ER_ID_MAP are keyed by the
  // dex id-FIELD. Translate before lookup (identity for all but 81 abilities) so
  // mega/primal forms resolve to the right ability. See er-ability-position-map.
  const id = dexAbilityId(erAbilityId);
  const remapped = ER_ABILITY_ID_REMAP[id];
  if (remapped !== undefined) {
    return remapped;
  }
  const mapped = ER_ID_MAP.abilities[id];
  if (mapped === undefined) {
    return AbilityId.NONE;
  }
  return mapped as AbilityId;
}

function upgradePrimalCascoonPassives(
  speciesId: SpeciesId,
  formKey: string,
  passives: readonly [AbilityId, AbilityId, AbilityId],
): readonly [AbilityId, AbilityId, AbilityId] {
  // ER: Primal Cascoon (the Elite/Hell classic final-boss form) ships the plain
  // Color Change innate, but ER intends the upgraded Prismatic Fur (Color Change
  // + Protean + Fur Coat + Ice Scales). Swap just that one innate, gated tightly
  // to Cascoon's "primal" form so no other species/form is touched. This helper
  // is used by both existing-form and injected-form paths.
  if (speciesId !== SpeciesId.CASCOON || formKey !== "primal") {
    return passives;
  }
  const prismaticFur = mapAbilityId(440);
  const swap = (abilityId: AbilityId): AbilityId => (abilityId === AbilityId.COLOR_CHANGE ? prismaticFur : abilityId);
  return [swap(passives[0]), swap(passives[1]), swap(passives[2])];
}

/**
 * Seed a "Normal" base form (formKey "") at index 0 onto a species whose forms
 * array is empty, mirroring the species' own stats/types/abilities. Pokerogue
 * requires formIndex 0 to be the base form; injecting a Mega onto an
 * empty-forms species without this makes the dex default to formIndex 0 = Mega,
 * crashing sprite/evolution renders.
 */
function seedNormalBaseForm(species: (typeof allSpecies)[number]): void {
  const baseForm = new PokemonForm(
    "Normal",
    "",
    species.type1,
    species.type2,
    species.height,
    species.weight,
    species.ability1,
    species.ability2,
    species.abilityHidden,
    species.baseTotal,
    species.baseStats[0],
    species.baseStats[1],
    species.baseStats[2],
    species.baseStats[3],
    species.baseStats[4],
    species.baseStats[5],
    species.catchRate,
    species.baseFriendship,
    species.baseExp,
    species.genderDiffs,
    null,
    true,
    false,
  );
  baseForm.setPassives(species.getPassiveAbilities());
  const baseMut = baseForm as unknown as { speciesId: number; formIndex: number; generation: number };
  baseMut.speciesId = species.speciesId;
  baseMut.formIndex = 0;
  baseMut.generation = species.generation;
  (species.forms as unknown as PokemonForm[]).push(baseForm);

  // For an ER-CUSTOM base species, seeding this base form makes getSpeciesForm(0)
  // return THIS plain PokemonForm instead of the ErCustomSpecies (which carries
  // the slug-based sprite overrides) — so the base form would 404 on the vanilla
  // `{speciesId}` scheme. Redirect it back to the base species' ER slug.
  const baseSlug = getErSpriteSlug(species.speciesId);
  if (baseSlug) {
    installErFormSpriteRedirect(baseForm, baseSlug);
  }
}

/** Outcome of the data-driven mega-form injection pass. */
export interface InjectErMegaFormsResult {
  /** New mega/primal/origin forms injected. */
  injected: number;
  /** Entries whose form key already existed (legacy injector / vanilla). */
  skippedExisting: number;
  /** Non-fatal issues (unmapped base, missing target draft, etc.). */
  errors: string[];
}

/**
 * Data-driven mega / primal / origin FORM injection. The legacy name-suffix
 * matcher (injectMissingErMegaForms) silently missed ~97 forms:
 *   - non-standard target consts (Espeon's primal is SPECIES_ESPEON_GALAXY),
 *   - regional-mega const mismatches (Slowbro-Galarian's mega is
 *     SPECIES_SLOWBRO_MEGA_GALARIAN, not SPECIES_SLOWBRO_GALARIAN_MEGA),
 *   - and EVERY ER-custom (Redux) mega, because the main species pass skips
 *     custom species (pokerogue id >= VANILLA_ID_CUTOFF) entirely.
 *
 * This pass is driven by {@linkcode ER_MEGA_FORMS} — generated from ER's actual
 * mega/primal/move-mega evolution entries — so every base species receives
 * exactly the forms ER says it evolves into, with stats/types/abilities/innates
 * sourced from the target form's own ER species record (by id, not by guessed
 * name). MUST run AFTER {@linkcode initEliteReduxCustomSpecies} so custom bases
 * are present in `allSpecies`. Idempotent: a form whose key already exists (e.g.
 * the vanilla megas already wired) is skipped, so it never double-injects.
 */
export function injectAllErMegaForms(): InjectErMegaFormsResult {
  const result: InjectErMegaFormsResult = { injected: 0, skippedExisting: 0, errors: [] };
  const erDraftById = new Map<number, (typeof ER_SPECIES)[number]>();
  for (const draft of ER_SPECIES) {
    erDraftById.set(draft.id, draft);
  }
  const byId = new Map<number, (typeof allSpecies)[number]>();
  for (const s of allSpecies) {
    byId.set(s.speciesId, s);
  }

  for (const entry of ER_MEGA_FORMS) {
    if (isPlaceholderArtMegaTarget(entry.targetErId)) {
      continue;
    }
    const pokerogueId = ER_ID_MAP.species[entry.baseErId];
    if (pokerogueId === undefined) {
      continue; // base species unmapped (id-map drift) — nothing to attach to
    }
    const species = byId.get(pokerogueId);
    if (!species) {
      continue;
    }
    if (species.forms.some(f => f.formKey === entry.formKey)) {
      result.skippedExisting++;
      continue;
    }
    const targetDraft = erDraftById.get(entry.targetErId);
    if (!targetDraft) {
      result.errors.push(
        `ER mega target ${entry.targetErId} (${entry.formName} of ER ${entry.baseErId}) not found in ER_SPECIES`,
      );
      continue;
    }
    const formType1 = mapErType(targetDraft.types[0]);
    if (formType1 === null) {
      result.errors.push(`ER mega target ${entry.targetErId} has no primary type`);
      continue;
    }
    // Base form must exist at index 0 before any mega lands at index >= 1.
    if (species.forms.length === 0) {
      seedNormalBaseForm(species);
    }
    const formType2 = mapErType(targetDraft.types[1]);
    const [hp, atk, def, spatk, spdef, spd] = targetDraft.baseStats;
    const form = new PokemonForm(
      entry.formName,
      entry.formKey,
      formType1,
      formType2,
      species.height, // ER dump ships no per-form h/w — reuse base.
      species.weight,
      mapAbilityId(targetDraft.abilities[0]),
      mapAbilityId(targetDraft.abilities[1]),
      mapAbilityId(targetDraft.abilities[2]),
      hp + atk + def + spatk + spdef + spd,
      hp,
      atk,
      def,
      spatk,
      spdef,
      spd,
      species.catchRate,
      species.baseFriendship,
      species.baseExp,
      false, // genderDiffs
      null, // formSpriteKey — pokerogue derives from formKey
      false, // isStarterSelectable
      false, // isUnobtainable
    );
    form.setPassives(
      upgradePrimalCascoonPassives(species.speciesId, form.formKey, [
        mapAbilityId(targetDraft.innates[0]),
        mapAbilityId(targetDraft.innates[1]),
        mapAbilityId(targetDraft.innates[2]),
      ]),
    );
    const formMut = form as unknown as { speciesId: number; formIndex: number; generation: number };
    formMut.speciesId = species.speciesId;
    formMut.formIndex = species.forms.length;
    formMut.generation = species.generation;
    (species.forms as unknown as PokemonForm[]).push(form);

    // Redirect the injected mega/primal/origin form's sprite to its ER art. The
    // form uses formSpriteKey null → vanilla `{speciesId}-{formKey}` path, which
    // for ER-new megas (and ALL Redux-custom megas) has no asset → 404/403 →
    // substitute + loader stall. The target form's ER art lives under its slug.
    const megaSlug = ER_SLUG_BY_ER_ID.get(entry.targetErId);
    if (megaSlug) {
      installErFormSpriteRedirect(form, megaSlug);
    }

    result.injected++;
  }
  return result;
}

/**
 * Install the ER `elite-redux/{slug}` sprite redirect on EVERY ER mega/primal/
 * origin form, regardless of which pass registered it.
 *
 * {@linkcode injectAllErMegaForms} only redirects the forms IT injects; a mega
 * whose form already existed (seeded by a custom-species build or an earlier
 * pass) is SKIPPED there (`skippedExisting`) and otherwise keeps the vanilla
 * `{speciesId}-{formKey}` sprite path. That path 404s for ER art (which lives
 * under `elite-redux/{slug}/`), so the form falls back to the BASE sprite - the
 * "mega shows the normal mon" bug (e.g. Wigglytuff Mega Y). The sprite manifest
 * maps every mega target id to its slug and the art exists for all of them, so
 * this sweep makes 100% resolve. `installErFormSpriteRedirect` is idempotent, so
 * forms already redirected by injection are untouched. MUST run AFTER all form
 * registration (mega injection + ER-custom form changes).
 */
export function installAllErMegaSpriteRedirects(): { applied: number; missing: number } {
  const byId = new Map<number, (typeof allSpecies)[number]>();
  for (const s of allSpecies) {
    byId.set(s.speciesId, s);
  }
  let applied = 0;
  let missing = 0;
  for (const entry of ER_MEGA_FORMS) {
    const pokerogueId = ER_ID_MAP.species[entry.baseErId];
    if (pokerogueId === undefined) {
      continue; // base species unmapped (id-map drift) — nothing to attach to
    }
    const species = byId.get(pokerogueId);
    if (!species) {
      continue;
    }
    const form = species.forms.find(f => f.formKey === entry.formKey);
    const slug = ER_SLUG_BY_ER_ID.get(entry.targetErId);
    if (!form || !slug) {
      missing++;
      continue;
    }
    installErFormSpriteRedirect(form, slug); // idempotent — no-op if already redirected
    // Also bridge the SPECIES-level sprite path (starter select / Pokedex / party
    // UI call species.getSpriteAtlasPath(formIndex), which bypasses the per-form
    // patch and produces the vanilla {id}-{formKey} 404). Idempotent per species.
    installErSpeciesFormSpriteDispatch(species);
    applied++;
  }
  return { applied, missing };
}

/**
 * Companion to {@linkcode installAllErMegaSpriteRedirects} for ER "redux" forms.
 * A vanilla species wearing its injected "redux" form has the per-form sprite
 * redirect installed (so the BATTLE path resolves), but the SPECIES-level path
 * used by the starter/Pokedex/party UI builds the vanilla `{id}-redux` key, which
 * 404s and falls back to whatever ER redux texture is resident in the shared atlas
 * cache (e.g. Redux Litwick rendering Redux Pansear art). Installing the species
 * dispatch makes the UI delegate to the redirected redux form. The dispatch's
 * own `formFor` checks the per-form redirect flag, so a redux form without art
 * safely falls back. Idempotent per species; MUST run AFTER all form registration.
 */
export function installAllErReduxSpriteRedirects(): number {
  let applied = 0;
  for (const species of allSpecies) {
    if (species.speciesId >= 10000) {
      continue; // ER-custom dump species render via their own ErCustomSpecies overrides
    }
    if (species.forms.some(f => f.formKey === "redux")) {
      installErSpeciesFormSpriteDispatch(species);
      applied++;
    }
  }
  return applied;
}
