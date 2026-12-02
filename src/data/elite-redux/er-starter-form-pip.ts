import type { PokemonSpecies, PokemonSpeciesForm } from "#data/pokemon-species";

export type StarterFormPipKind = "redux" | "mechanical" | "cosmetic";

export interface StarterFormPip {
  kind: StarterFormPipKind;
  letter: "R" | "F" | "C";
  /** Hex color matching the muted Option D palette. */
  color: string;
  /** Number of starter-selectable forms currently unlocked by the player. */
  unlockedCount: number;
}

const PIP_STYLE: Record<StarterFormPipKind, { letter: "R" | "F" | "C"; color: string }> = {
  redux: { letter: "R", color: "#D8B4FE" },
  mechanical: { letter: "F", color: "#7DD3FC" },
  cosmetic: { letter: "C", color: "#CBD5E1" },
};

function formBit(formIndex: number): bigint {
  return 1n << BigInt(7 + formIndex);
}

function isReduxForm(form: PokemonSpeciesForm): boolean {
  const key = ("formKey" in form ? String((form as { formKey?: string }).formKey ?? "") : "").toLowerCase();
  const name = ("formName" in form ? String((form as { formName?: string }).formName ?? "") : "").toLowerCase();
  return key.includes("redux") || name.includes("redux");
}

function hasMechanicalDifference(
  species: PokemonSpecies,
  baseIndex: number,
  baseForm: PokemonSpeciesForm,
  otherIndex: number,
  otherForm: PokemonSpeciesForm,
): boolean {
  if (
    baseForm.type1 !== otherForm.type1
    || baseForm.type2 !== otherForm.type2
    || baseForm.ability1 !== otherForm.ability1
    || baseForm.ability2 !== otherForm.ability2
    || baseForm.abilityHidden !== otherForm.abilityHidden
  ) {
    return true;
  }

  if (baseForm.baseStats && otherForm.baseStats) {
    for (let i = 0; i < Math.max(baseForm.baseStats.length, otherForm.baseStats.length); i++) {
      if (baseForm.baseStats[i] !== otherForm.baseStats[i]) {
        return true;
      }
    }
  }

  const basePassives = species.getPassiveAbilities(baseIndex);
  const otherPassives = species.getPassiveAbilities(otherIndex);
  for (let i = 0; i < Math.max(basePassives.length, otherPassives.length); i++) {
    if (basePassives[i] !== otherPassives[i]) {
      return true;
    }
  }

  return false;
}

/**
 * Regional species ID offsets used by PokeRogue's SpeciesId enum:
 * +2000 = Alola, +4000 = Galar, +6000 = Hisui, +8000 = Paldea.
 */
const REGIONAL_SPECIES_OFFSETS = [2000, 4000, 6000, 8000] as const;

/** Grotom (10069) + its 5 separate-ID forms consolidated onto the base Grotom tile (matching Rotom). */
export const GROTOM_FAMILY_IDS: readonly number[] = [10069, 10632, 10633, 10634, 10635, 10636];
const GROTOM_FORM_LABELS: Readonly<Record<number, string>> = {
  10069: "Normal",
  10632: "Glass",
  10633: "Roll",
  10634: "Drum",
  10635: "Kick",
  10636: "Fill",
};

/**
 * Return all separate-ID starter sibling species IDs that share a single consolidated
 * tile with `speciesId` (regional Alola/Galar/Hisui/Paldea siblings + Grotom forms).
 */
export function getStarterSiblingIds(speciesId: number): number[] {
  if (GROTOM_FAMILY_IDS.includes(speciesId)) {
    return [...GROTOM_FAMILY_IDS];
  }
  if (speciesId > 0 && speciesId < 10000) {
    const baseId = speciesId % 2000;
    return [baseId, ...REGIONAL_SPECIES_OFFSETS.map(o => baseId + o)];
  }
  return [speciesId];
}

/**
 * Computes the Option D starter-grid form indicator pip for a species given the
 * player's unlocked `caughtAttr` bitmask (plus optional unlocked-species lookup
 * to detect PokeRogue's separate-ID regional forms like Galarian Zigzagoon).
 *
 * Returns `null` when fewer than 2 starter-selectable forms are unlocked so the
 * grid stays clean and never spoils unowned forms.
 *
 * Priority when 2+ selectable forms are unlocked:
 *   1. `"R"` (soft lavender) — at least one unlocked form is a Redux form
 *                              (also covers species that have both Redux + Regional).
 *   2. `"F"` (soft sky)      — at least one unlocked Regional or mechanically
 *                              distinct alternate form (types, stats, abilities, innates).
 *   3. `"C"` (muted silver)  — all unlocked forms are purely cosmetic.
 */
export function getStarterFormPip(
  species: PokemonSpecies,
  caughtAttr: bigint,
  isSpeciesUnlocked?: (speciesId: number) => boolean,
): StarterFormPip | null {
  if (!caughtAttr) {
    return null;
  }

  const unlockedIndices: number[] = [];
  if (species.forms && species.forms.length > 0) {
    for (let i = 0; i < species.forms.length; i++) {
      const form = species.forms[i];
      if (form?.isStarterSelectable && (caughtAttr & formBit(i)) !== 0n) {
        unlockedIndices.push(i);
      }
    }
  }

  // Also check separate-ID sibling species (Alola/Galar/Hisui/Paldea regionals + Grotom forms).
  let unlockedRegionalCount = 0;
  if (isSpeciesUnlocked) {
    const siblingIds = getStarterSiblingIds(species.speciesId);
    if (siblingIds.length > 1) {
      for (const sid of siblingIds) {
        if (sid !== species.speciesId && isSpeciesUnlocked(sid)) {
          unlockedRegionalCount++;
        }
      }
    }
  }

  const totalUnlocked = Math.max(unlockedIndices.length, 1) + unlockedRegionalCount;
  if (unlockedIndices.length < 2 && unlockedRegionalCount === 0) {
    return null;
  }

  let hasRedux = false;
  let hasMechanical = unlockedRegionalCount > 0;
  if (unlockedIndices.length >= 1) {
    const firstIdx = unlockedIndices[0];
    const firstForm = species.forms[firstIdx];
    for (const idx of unlockedIndices) {
      const form = species.forms[idx];
      if (isReduxForm(form)) {
        hasRedux = true;
        break;
      }
      if (idx !== firstIdx && hasMechanicalDifference(species, firstIdx, firstForm, idx, form)) {
        hasMechanical = true;
      }
    }
  }

  const kind: StarterFormPipKind = hasRedux ? "redux" : hasMechanical ? "mechanical" : "cosmetic";
  const style = PIP_STYLE[kind];
  return {
    kind,
    letter: style.letter,
    color: style.color,
    unlockedCount: totalUnlocked,
  };
}

function getRegionalLabel(speciesId: number): string | null {
  if (GROTOM_FORM_LABELS[speciesId]) {
    return GROTOM_FORM_LABELS[speciesId];
  }
  if (speciesId >= 2000 && speciesId < 4000) {
    return "Alola";
  }
  if (speciesId >= 4000 && speciesId < 6000) {
    return "Galar";
  }
  if (speciesId >= 6000 && speciesId < 8000) {
    return "Hisui";
  }
  if (speciesId >= 8000 && speciesId < 10000) {
    return "Paldea";
  }
  return null;
}

/**
 * Formats the left-panel form label on the starter-select screen.
 * Wraps the current form name in `< ... >` arrows whenever the player has 2+
 * unlocked selectable forms (including regional siblings) so it is immediately
 * clear the form can be cycled in-place.
 */
export function formatStarterFormLabel(
  formText: string,
  species: PokemonSpecies,
  caughtAttr: bigint,
  isSpeciesUnlocked?: (speciesId: number) => boolean,
): string {
  const regional = getRegionalLabel(species.speciesId);
  const pip = getStarterFormPip(species, caughtAttr, isSpeciesUnlocked);
  if (!pip && !regional) {
    return formText;
  }
  const baseLabel = formText.trim().length > 0 ? formText.trim() : regional ?? "Normal";
  return `< ${baseLabel} >`;
}
