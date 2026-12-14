import { allSpecies } from "#data/data-lists";
import { enSpeciesName } from "#data/elite-redux/er-canonical-names";
import { getErReduxCounterpartId } from "#data/elite-redux/er-redux-dex-redirect";

/**
 * Starter "families": a base starter plus its separate-ID regional variants
 * (Alola / Galar / Hisui / Paldea, ids base + 2000n), the Grotom forms and the base's
 * 10xxx "<X> Redux" counterpart. The starter grid shows ONE tile per family (a form
 * pip and the form-cycle button switch between members) unless the player turned on
 * "Show all forms separately". Every member stays its own species everywhere else
 * (dex, candy, prefs, team), so a tile is just "which member is on display".
 */

const GROTOM_ROOT = 10069;
const GROTOM_LABELS: Readonly<Record<number, string>> = {
  10069: "Normal",
  10632: "Glass",
  10633: "Roll",
  10634: "Drum",
  10635: "Kick",
  10636: "Fill",
};
const REGION_LABELS = ["Alola", "Galar", "Hisui", "Paldea"] as const;
/** Ids in the regional range (2000-9999) that are not regional forms. */
const OTHER_LABELS: Readonly<Record<number, string>> = { 2670: "Eternal", 8901: "Bloodmoon" };

function isRegionalId(id: number): boolean {
  return id >= 2000 && id < 10000 && !(id in OTHER_LABELS);
}

/** Lazily built: custom "<X> Redux" species id -> the line root of vanilla <X> (Ponyta Redux -> Ponyta). */
let namedReduxRoots: Map<number, number> | null = null;

/**
 * The vanilla line a custom species named "<X> Redux" belongs to, for Redux mons that are their own species rather
 * than a "redux" form of the vanilla one (Fakemon pitches such as Ponyta Redux, Dreepy Redux).
 */
export function getNamedReduxBaseRoot(id: number): number | undefined {
  // Not cached until the species list exists, so an early call cannot freeze an empty map.
  if (namedReduxRoots === null || namedReduxRoots.size === 0) {
    const vanillaByName = new Map<string, number>();
    // Ascending ids, first wins: Kanto Ponyta (77) over Galarian Ponyta (4077), also named "Ponyta".
    for (const sp of [...allSpecies].sort((a, b) => a.speciesId - b.speciesId)) {
      const name = enSpeciesName(sp).toLowerCase();
      if (sp.speciesId < 10000 && !vanillaByName.has(name)) {
        vanillaByName.set(name, sp.getRootSpeciesId());
      }
    }
    namedReduxRoots = new Map();
    for (const sp of allSpecies) {
      const match = sp.speciesId >= 10000 ? /^(.+) redux$/u.exec(enSpeciesName(sp).toLowerCase()) : null;
      const root = match ? vanillaByName.get(match[1]) : undefined;
      if (root !== undefined) {
        namedReduxRoots.set(sp.speciesId, root);
      }
    }
  }
  return namedReduxRoots.get(id);
}

export interface StarterFamilies {
  /** member species id -> family root id (the base starter; a member with no siblings maps to itself) */
  rootOf: ReadonlyMap<number, number>;
  /** family root id -> members, base first then ascending id */
  members: ReadonlyMap<number, readonly number[]>;
}

/** @param reduxCounterpart the 10xxx Redux species id for a vanilla starter id, if any */
export function buildStarterFamilies(
  starterIds: readonly number[],
  reduxCounterpart: (id: number) => number | undefined = id => getErReduxCounterpartId(id, "redux"),
  namedReduxRoot: (id: number) => number | undefined = getNamedReduxBaseRoot,
): StarterFamilies {
  const present = new Set(starterIds);
  const rootOf = new Map<number, number>();
  for (const id of starterIds) {
    let root = id;
    if (id in GROTOM_LABELS && present.has(GROTOM_ROOT)) {
      root = GROTOM_ROOT;
    } else if (id >= 2000 && id < 10000 && present.has(id % 2000)) {
      root = id % 2000;
    }
    rootOf.set(id, root);
  }
  for (const id of starterIds) {
    const redux = id < 10000 ? reduxCounterpart(id) : undefined;
    if (redux !== undefined && present.has(redux) && rootOf.get(redux) === redux) {
      rootOf.set(redux, rootOf.get(id) ?? id);
    }
  }
  // Redux mons that are their own species join the vanilla line's tile by name.
  for (const id of starterIds) {
    const base = id >= 10000 && rootOf.get(id) === id ? namedReduxRoot(id) : undefined;
    if (base !== undefined && present.has(base)) {
      rootOf.set(id, rootOf.get(base) ?? base);
    }
  }
  const members = new Map<number, number[]>();
  for (const id of [...starterIds].sort((a, b) => a - b)) {
    const root = rootOf.get(id) ?? id;
    const list = members.get(root) ?? [];
    // root first, the rest stay in ascending id order
    id === root ? list.unshift(id) : list.push(id);
    members.set(root, list);
  }
  return { rootOf, members };
}

/**
 * Which member a family tile shows: keep `current` while it passes every active
 * filter, else the first passing member (preferring ones the player owns).
 * `undefined` when no member passes (the tile is hidden).
 */
export function chooseFamilyMember(
  members: readonly number[],
  current: number | undefined,
  passes: (id: number) => boolean,
  preferred?: (id: number) => number | boolean,
): number | undefined {
  if (current !== undefined && passes(current)) {
    return current;
  }
  const ok = members.filter(passes);
  const rank = (id: number) => Number(preferred?.(id) ?? 0);
  // highest rank wins, ties go to the earliest member
  return ok.reduce<number | undefined>((best, id) => (best === undefined || rank(id) > rank(best) ? id : best), undefined);
}

/** Short label for a member in the form text ("Normal", "Hisui", "Redux", "Glass"...). */
export function starterFamilyMemberLabel(id: number, rootId: number): string {
  if (id === rootId) {
    return "Normal";
  }
  if (id in GROTOM_LABELS) {
    return GROTOM_LABELS[id];
  }
  if (id in OTHER_LABELS) {
    return OTHER_LABELS[id];
  }
  if (isRegionalId(id)) {
    return REGION_LABELS[Math.floor(id / 2000) - 1] ?? "Alt";
  }
  return "Redux";
}

/**
 * Regional separate-ID species are all just named "Growlithe", so the name search also tries
 * the player-facing name ("Hisuian Growlithe").
 */
export function starterRegionalSearchName(id: number, name: string): string {
  const adjective = isRegionalId(id) ? ["Alolan", "Galarian", "Hisuian", "Paldean"][Math.floor(id / 2000) - 1] : "";
  return adjective ? `${adjective} ${name}` : name;
}

/** Pip letter + colour for a multi-member family: R when a Redux counterpart is in it, else F. */
export function starterFamilyPip(members: readonly number[]): { letter: "R" | "F"; color: string } {
  const hasRedux = members.some(id => id >= 10000 && !(id in GROTOM_LABELS));
  return hasRedux ? { letter: "R", color: "#D8B4FE" } : { letter: "F", color: "#7DD3FC" };
}

/**
 * The next stop of the form-cycle button on a family tile. A member's own forms come round first and the
 * cycle only moves to the next member once they are back at the form the member was entered on
 * (`enteredForm`, default the member's first listed form), so no form is skipped.
 */
export function nextFamilyCycleEntry<S, T extends { species: S; formIndex: number }>(
  entries: readonly T[],
  current: { species: S; formIndex: number },
  enteredForm?: number,
): T | undefined {
  const pos = entries.findIndex(e => e.species === current.species && e.formIndex === current.formIndex);
  if (pos < 0) {
    return entries[0];
  }
  const own = entries.filter(e => e.species === current.species);
  const wrap = own[(own.findIndex(e => e.formIndex === current.formIndex) + 1) % own.length];
  const nextMember = [...entries.slice(pos + 1), ...entries.slice(0, pos)].find(e => e.species !== current.species);
  // An entered form that isn't a stop (a dropped duplicate) would never come round again and trap the cycle.
  const entered = own.some(e => e.formIndex === enteredForm) ? enteredForm : own[0].formIndex;
  return wrap.formIndex !== entered || !nextMember ? wrap : nextMember;
}
