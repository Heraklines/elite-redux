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
  const key = (form.formKey ?? "").toLowerCase();
  const name = (form.formName ?? "").toLowerCase();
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
 * Computes the Option D starter-grid form indicator pip for a species given the
 * player's unlocked `caughtAttr` bitmask.
 *
 * Returns `null` when fewer than 2 starter-selectable forms are unlocked so the
 * grid stays clean and never spoils unowned forms.
 *
 * Priority when 2+ selectable forms are unlocked:
 *   1. `"R"` (soft lavender) — at least one unlocked form is a Redux form.
 *   2. `"F"` (soft sky)      — at least one unlocked form differs mechanically
 *                              (types, base stats, abilities, or innates).
 *   3. `"C"` (muted silver)  — all unlocked forms are purely cosmetic.
 */
export function getStarterFormPip(species: PokemonSpecies, caughtAttr: bigint): StarterFormPip | null {
  if (!caughtAttr || !species.forms || species.forms.length < 2) {
    return null;
  }

  const unlockedIndices: number[] = [];
  for (let i = 0; i < species.forms.length; i++) {
    const form = species.forms[i];
    if (form?.isStarterSelectable && (caughtAttr & formBit(i)) !== 0n) {
      unlockedIndices.push(i);
    }
  }

  if (unlockedIndices.length < 2) {
    return null;
  }

  let hasRedux = false;
  let hasMechanical = false;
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

  const kind: StarterFormPipKind = hasRedux ? "redux" : hasMechanical ? "mechanical" : "cosmetic";
  const style = PIP_STYLE[kind];
  return {
    kind,
    letter: style.letter,
    color: style.color,
    unlockedCount: unlockedIndices.length,
  };
}

/**
 * Formats the left-panel form label on the starter-select screen.
 * Wraps the current form name in `< ... >` arrows whenever the player has 2+
 * unlocked selectable forms so it is immediately clear the form can be cycled
 * (including when viewing Form 0 / "Normal").
 */
export function formatStarterFormLabel(
  formText: string,
  species: PokemonSpecies,
  caughtAttr: bigint,
): string {
  const pip = getStarterFormPip(species, caughtAttr);
  if (!pip) {
    return formText;
  }
  const display = formText.trim().length > 0 ? formText.trim() : "Normal";
  return `< ${display} >`;
}
