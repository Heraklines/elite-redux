import { AbilityId } from "#enums/ability-id";
import { ModifierTier } from "#enums/modifier-tier";
import type { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";

/**
 * ER Fusion Builder: the saved build of one fused mon.
 * `null` / missing on a mon means legacy fusion rules (exactly the pre-builder code path).
 */

/** Which half of the fusion a ref points at: 0 = base (the mon that received the fusion), 1 = partner. */
export type FusionHalf = 0 | 1;
/** A reference to a slot of one half. Refs never store values, so evolution and form changes follow. */
export type FusionRef = [half: FusionHalf, slot: number];

/**
 * OPEN QUESTION: the tier the DNA Splicer sits in. Today `er-item-tuning.json` puts it in ULTRA (weight 2);
 * the right tier for splicers is not final. Change the JSON and this constant together
 * (a test checks the live pool matches it).
 */
export const FUSION_DNA_SPLICER_TIER = ModifierTier.ULTRA;

export type FusionItemKind = "scrap" | "dna" | "machine";

/** Part order used by `grades`. */
export const FUSION_PARTS = ["innates", "types", "stats", "moves", "ability"] as const;
export type FusionPart = (typeof FUSION_PARTS)[number];

/** Grade index 0 = A ... 5 = F. Cost of grade index g is `5 - g`. */
export const FUSION_GRADE_LETTERS = ["A", "B", "C", "D", "E", "F"] as const;
export const FUSION_GRADE_A = 0;
export const FUSION_GRADE_F = 5;
export const fusionGradeCost = (grade: number): number => 5 - grade;

export interface ErFusionBuild {
  v: 1;
  item: FusionItemKind;
  /** [innates, types, stats, moves, ability]; 0 = A ... 5 = F. */
  grades: [number, number, number, number, number];
  /** Kept innates in order (base first). */
  innates: FusionRef[];
  /** Kept types; `null` = all (grade A) or the base's types (grade F). */
  types: FusionRef[] | null;
  /** Doubled type (grade A only); the typing becomes that type alone, counted twice. */
  doubled: FusionRef | null;
  /** Chosen ability; `null` = the base's own. */
  ability: FusionRef | null;
  /** Grade D move picks (partner moves). */
  moves: MoveId[];
}

const isInt = (n: unknown, min: number, max: number): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;

function cloneRef(raw: unknown): FusionRef | null {
  if (!Array.isArray(raw) || raw.length !== 2 || (raw[0] !== 0 && raw[0] !== 1) || !isInt(raw[1], 0, 63)) {
    return null;
  }
  return [raw[0], raw[1]];
}

function cloneRefs(raw: unknown): FusionRef[] | null {
  if (!Array.isArray(raw)) {
    return null;
  }
  const out: FusionRef[] = [];
  for (const r of raw) {
    const ref = cloneRef(r);
    if (ref) {
      out.push(ref);
    }
  }
  return out;
}

/**
 * Validate and deep-copy a build read from a save, a relay or another mon. Anything malformed or
 * from a newer version returns `null`, so the mon plays as legacy instead of crashing.
 */
export function sanitizeErFusionBuild(raw: unknown): ErFusionBuild | null {
  const b = raw as Partial<ErFusionBuild> | null | undefined;
  if (!b || typeof b !== "object" || b.v !== 1) {
    return null;
  }
  if (b.item !== "scrap" && b.item !== "dna" && b.item !== "machine") {
    return null;
  }
  if (!Array.isArray(b.grades) || b.grades.length !== 5 || !b.grades.every(g => isInt(g, 0, 5))) {
    return null;
  }
  const innates = cloneRefs(b.innates);
  if (!innates) {
    return null;
  }
  const types = b.types == null ? null : cloneRefs(b.types);
  const moves = Array.isArray(b.moves) ? b.moves.filter(m => isInt(m, 0, 1_000_000)) : [];
  return {
    v: 1,
    item: b.item,
    grades: [...b.grades] as ErFusionBuild["grades"],
    innates,
    types,
    doubled: b.doubled == null ? null : cloneRef(b.doubled),
    ability: b.ability == null ? null : cloneRef(b.ability),
    moves: moves as MoveId[],
  };
}

// ---------------------------------------------------------------------------
// M2: rules engine. Pure functions over two "halves"; the game code builds the halves
// (see Pokemon.getFusionHalfData) and calls the resolvers. No scene access in here.
// ---------------------------------------------------------------------------

/**
 * Points per item (Scrap Splicer 6, DNA Splicer 9, Splicer Machine 12).
 * Read through `FusePokemonModifierType.budget`, so a later event-only mode can scale the machine's budget
 * with the money paid (max 12) without touching the builder.
 */
export const FUSION_BUDGETS: Record<FusionItemKind, number> = { scrap: 6, dna: 9, machine: 12 };

/** What the rules need to know about one half of a fusion (current species + form). */
export interface FusionHalfData {
  speciesId: number;
  /** Raw type slots [type1, type2, ...extras]; UNKNOWN / null / undefined = empty. Custom (ME) types already applied. */
  typeSlots: readonly (PokemonType | null | undefined)[];
  /** Innate ids by slot 0..2 of the current form; NONE = empty. */
  innates: readonly AbilityId[];
  /** [ability1, ability2, hidden] of the current form; NONE = empty. */
  abilities: readonly AbilityId[];
  /** Which of `abilities` this half currently uses (0..2). */
  abilityIndex: number;
  /** Six base stats [HP, Atk, Def, SpAtk, SpDef, Spe]. */
  baseStats: readonly number[];
}

export interface FusionPair {
  base: FusionHalfData;
  partner: FusionHalfData;
  /** False for abilities that can never be fused (NoFusionAbilityAbAttr). Default: everything but NONE. */
  allowed?: (id: AbilityId) => boolean;
}

/** Minimal view of a species form that the half builder needs (PokemonSpeciesForm satisfies it). */
interface FusionFormLike {
  type1: PokemonType;
  type2: PokemonType | null;
  baseStats: readonly number[];
  getExtraTypes(): readonly PokemonType[];
  getAbility(index: number): AbilityId;
}

/** Build one half from a species form. `customTypes` are the permanent (ME) type overrides, UNKNOWN = none. */
export function makeFusionHalf(
  form: FusionFormLike,
  species: { speciesId: number; getPassiveAbilities(formIndex: number): readonly AbilityId[] },
  formIndex: number,
  abilityIndex: number,
  customTypes: readonly PokemonType[] | undefined,
): FusionHalfData {
  const slots = [form.type1, form.type2, ...form.getExtraTypes()];
  return {
    speciesId: species.speciesId,
    typeSlots: slots.map((t, i) => {
      const c = customTypes?.[i];
      return c != null && c !== PokemonType.UNKNOWN ? c : t;
    }),
    innates: [...species.getPassiveAbilities(formIndex)],
    abilities: [form.getAbility(0), form.getAbility(1), form.getAbility(2)],
    abilityIndex,
    baseStats: form.baseStats,
  };
}

const halfOf = (pair: FusionPair, h: FusionHalf): FusionHalfData => (h === 0 ? pair.base : pair.partner);
const isAllowed = (pair: FusionPair, id: AbilityId): boolean =>
  id !== AbilityId.NONE && id != null && (pair.allowed?.(id) ?? true);
const isRealType = (t: PokemonType | null | undefined): t is PokemonType =>
  t != null && t !== PokemonType.UNKNOWN;

/** Offered grades for a part: grade g is offered unless a cheaper grade (higher index) gives the same result. F always. */
function offeredByKeys(keys: readonly string[]): boolean[] {
  return keys.map((k, g) => !keys.some((k2, g2) => g2 > g && k2 === k));
}

/** Offered grades by subset rule: greyed if everything it gives a cheaper grade also gives. */
function offeredBySubset(sets: readonly ReadonlySet<number>[]): boolean[] {
  return sets.map((s, g) => !sets.some((s2, g2) => g2 > g && [...s].every(x => s2.has(x))));
}

// ---- Innates ----

export const FUSION_INNATE_COUNTS = [6, 5, 4, 3, 2, 1] as const;

/** Distinct usable innates of both halves, base first. Refs are [half, slot]. */
export function fusionInnateCandidates(pair: FusionPair): { ref: FusionRef; id: AbilityId }[] {
  const out: { ref: FusionRef; id: AbilityId }[] = [];
  const seen = new Set<AbilityId>();
  for (const h of [0, 1] as const) {
    halfOf(pair, h).innates.forEach((id, slot) => {
      if (isAllowed(pair, id) && !seen.has(id)) {
        seen.add(id);
        out.push({ ref: [h, slot], id });
      }
    });
  }
  return out;
}

export function fusionInnateKeepCount(grade: number, candidateCount: number): number {
  return Math.min(FUSION_INNATE_COUNTS[grade], candidateCount);
}

// ---- Types ----

/** Distinct real types of both halves, base first. Refs are [half, raw slot]. */
export function fusionTypeCandidates(pair: FusionPair): { ref: FusionRef; type: PokemonType }[] {
  const out: { ref: FusionRef; type: PokemonType }[] = [];
  const seen = new Set<PokemonType>();
  for (const h of [0, 1] as const) {
    halfOf(pair, h).typeSlots.forEach((t, slot) => {
      if (isRealType(t) && !seen.has(t)) {
        seen.add(t);
        out.push({ ref: [h, slot], type: t });
      }
    });
  }
  return out;
}

/** Types kept at a grade. A keeps all N; then one fewer per grade; F is always exactly 1. */
export function fusionTypeKeepCount(grade: number, n: number): number {
  if (grade === FUSION_GRADE_F) {
    return 1;
  }
  return grade === FUSION_GRADE_A ? n : Math.max(1, n - grade);
}

// ---- Stats ----

/** One stat at a grade. `own` = the base mon's stat, `other` = the partner's. */
export function fusionStatValue(grade: number, own: number, other: number): number {
  const lo = Math.min(own, other);
  const hi = Math.max(own, other);
  switch (grade) {
    case 0:
      return hi;
    case 1:
      return Math.ceil(lo + 0.75 * (hi - lo));
    case 2:
      return Math.ceil((lo + hi) / 2);
    case 3:
      return Math.ceil(lo + 0.25 * (hi - lo));
    case 4:
      // A fixed step like B-D: "own" here let a strong base keep its stats for 1 point.
      return Math.ceil(lo + 0.125 * (hi - lo));
    default:
      return lo;
  }
}

// ---- Ability ----

export interface FusionAbilityChoice {
  ref: FusionRef;
  id: AbilityId;
  hidden: boolean;
}

/** Every ability of both halves (ability1, ability2, hidden), base first, duplicates and unusable dropped. */
export function fusionAbilityCandidates(pair: FusionPair): FusionAbilityChoice[] {
  const out: FusionAbilityChoice[] = [];
  const seen = new Set<AbilityId>();
  for (const h of [0, 1] as const) {
    halfOf(pair, h).abilities.forEach((id, index) => {
      if (isAllowed(pair, id) && !seen.has(id)) {
        seen.add(id);
        out.push({ ref: [h, index], id, hidden: index === 2 });
      }
    });
  }
  return out;
}

const currentAbilityId = (pair: FusionPair, h: FusionHalf): AbilityId => {
  const half = halfOf(pair, h);
  return half.abilities[half.abilityIndex] ?? AbilityId.NONE;
};

/**
 * Abilities the player may pick at a grade. Grade F is `[]`: no pick, the base's own ability stays (null ref).
 * The returned entries are the picks only; the base's own ability is always reachable through grade F.
 */
export function fusionAbilityChoices(pair: FusionPair, grade: number): FusionAbilityChoice[] {
  const all = fusionAbilityCandidates(pair);
  const baseCur = currentAbilityId(pair, 0);
  const partnerCur = currentAbilityId(pair, 1);
  // The candidate list dedupes base-first, so a shared ability keeps the base's ref: match by id, not by ref.
  const normalIds = (h: FusionHalf) => halfOf(pair, h).abilities.slice(0, 2);
  switch (grade) {
    case 0:
      return all;
    case 1:
      // Either current counts even when it is a hidden ability, so B holds everything C and D give.
      return all.filter(c => !c.hidden || normalIds(1).includes(c.id) || c.id === baseCur || c.id === partnerCur);
    case 2:
      // Nested: the base's normal abilities plus the partner's current (everything D gives, and more).
      return all.filter(c => normalIds(0).includes(c.id) || c.id === baseCur || c.id === partnerCur);
    case 3:
      return all.filter(c => c.id === baseCur || c.id === partnerCur);
    default:
      return all.filter(c => c.id === baseCur); // E and F: the base's current ability
  }
}

// ---- Moves ----

export interface FusionMovePolicy {
  /** Partner level-up moves: none, up to the current level, or any level (relearn pool only). */
  partnerLevelMoves: "none" | "reached" | "all";
  partnerTms: boolean;
  partnerEggMoves: boolean;
  /** What LearnMovePhase gets right after fusing. */
  offerNow: "partnerKnown" | "picks" | "none";
}

/**
 * Moves grade F's 3-move-slot lock is NOT built (the rule is unconfirmed). F behaves as plain
 * base-own, same as E, so E is greyed and the row offers A, B, C, D and F.
 */
export function fusionMovePolicy(grade: number): FusionMovePolicy {
  switch (grade) {
    case 0:
      return { partnerLevelMoves: "all", partnerTms: true, partnerEggMoves: true, offerNow: "partnerKnown" };
    case 1:
      return { partnerLevelMoves: "reached", partnerTms: true, partnerEggMoves: false, offerNow: "partnerKnown" };
    case 2:
      return { partnerLevelMoves: "reached", partnerTms: false, partnerEggMoves: false, offerNow: "partnerKnown" };
    case 3:
      return { partnerLevelMoves: "none", partnerTms: false, partnerEggMoves: false, offerNow: "picks" };
    default:
      return { partnerLevelMoves: "none", partnerTms: false, partnerEggMoves: false, offerNow: "none" };
  }
}

// ---- Offered / greyed grades per part ----

/** `offered[g]` for g = 0 (A) .. 5 (F), per part, for this pair. Greyed grades are `false`. */
export function fusionOfferedGrades(pair: FusionPair): Record<FusionPart, boolean[]> {
  const sameSpecies = pair.base.speciesId === pair.partner.speciesId;
  const m = fusionInnateCandidates(pair).length;
  const innates = offeredByKeys(FUSION_INNATE_COUNTS.map((_c, g) => String(fusionInnateKeepCount(g, m))));

  const n = fusionTypeCandidates(pair).length;
  // A is never greyed: only A offers a doubled type.
  const types = offeredByKeys(
    [0, 1, 2, 3, 4, 5].map(g => (g === FUSION_GRADE_A ? "A" : String(fusionTypeKeepCount(g, n)))),
  );

  const statRows = [0, 1, 2, 3, 4, 5].map(g =>
    pair.base.baseStats.map((s, i) => fusionStatValue(g, s, pair.partner.baseStats[i])),
  );
  const statTotals = statRows.map(r => r.reduce((a, b) => a + b, 0));
  // Also greyed: a grade whose total is lower than a cheaper grade's (e.g. E "base mon's own" beating D).
  const stats = offeredByKeys(statRows.map(r => r.join(","))).map(
    (on, g) => on && !statTotals.some((t, g2) => g2 > g && t > statTotals[g]),
  );

  // Same species: the partner adds nothing, every grade is plain base-own.
  const moves = offeredByKeys([0, 1, 2, 3, 4, 5].map(g => (sameSpecies ? "own" : g <= 3 ? String(g) : "own")));

  const abilityIds = [...new Set([0, 1, 2, 3, 4, 5].flatMap(g => fusionAbilityChoices(pair, g).map(c => c.id)))];
  const ability = offeredBySubset(
    [0, 1, 2, 3, 4, 5].map(g => {
      const ids = fusionAbilityChoices(pair, g).map(c => abilityIds.indexOf(c.id));
      if (g === 5) {
        // F always gives the base's own ability (even when it is NONE / unusable).
        ids.push(-1);
      }
      return new Set(ids);
    }),
  );
  // E gives the same as F by definition. F is never greyed.
  return { innates, types, stats, moves, ability };
}

/** Nearest offered grade at or below (cheaper than) `grade`; F is always offered. */
export function fusionNearestOffered(offered: readonly boolean[], grade: number): number {
  for (let g = grade; g <= FUSION_GRADE_F; g++) {
    if (offered[g]) {
      return g;
    }
  }
  return FUSION_GRADE_F;
}

// ---- Default picks and building ----

export interface FusionDefaultsInput {
  item: FusionItemKind;
  grades: ErFusionBuild["grades"];
  /** The partner's four known moves (grade D default picks). */
  partnerKnownMoves?: readonly MoveId[];
}

/** A valid build for `grades` with the default picks. */
export function defaultFusionBuild(pair: FusionPair, input: FusionDefaultsInput): ErFusionBuild {
  const [gInn, gTyp, , gMov, gAbi] = input.grades;

  // Ability first: innates may not repeat it.
  const choices = fusionAbilityChoices(pair, gAbi);
  // Default to keeping the base's current ability when the grade offers it, else the first choice.
  const keepCur = choices.find(c => c.id === currentAbilityId(pair, 0)) ?? choices[0];
  const ability: FusionRef | null = gAbi === FUSION_GRADE_F || gAbi === 4 ? null : (keepCur?.ref ?? null);
  const abilityId = ability ? (halfOf(pair, ability[0]).abilities[ability[1]] ?? AbilityId.NONE) : currentAbilityId(pair, 0);

  const innateCands = fusionInnateCandidates(pair).filter(c => c.id !== abilityId);
  const innates = innateCands.slice(0, fusionInnateKeepCount(gInn, innateCands.length)).map(c => c.ref);

  const typeCands = fusionTypeCandidates(pair);
  const types =
    gTyp === FUSION_GRADE_A ? null : typeCands.slice(0, fusionTypeKeepCount(gTyp, typeCands.length)).map(c => c.ref);

  const moves = gMov === 3 ? [...(input.partnerKnownMoves ?? [])].slice(0, 4) : [];
  return { v: 1, item: input.item, grades: [...input.grades], innates, types, doubled: null, ability, moves };
}

export interface FusionValidation {
  valid: boolean;
  spent: number;
  budget: number;
  errors: string[];
}

export function fusionSpent(grades: readonly number[]): number {
  return grades.reduce((a, g) => a + fusionGradeCost(g), 0);
}

const sameRef = (a: FusionRef, b: FusionRef) => a[0] === b[0] && a[1] === b[1];

/** Check a build against the pair, the budget and the offered grades. `movePool` = legal grade D picks. */
export function validateFusionBuild(
  pair: FusionPair,
  build: ErFusionBuild,
  budget: number,
  movePool?: readonly MoveId[],
): FusionValidation {
  const errors: string[] = [];
  const spent = fusionSpent(build.grades);
  if (spent > budget) {
    errors.push(`over budget by ${spent - budget}`);
  }
  const offered = fusionOfferedGrades(pair);
  FUSION_PARTS.forEach((part, i) => {
    if (!offered[part][build.grades[i]]) {
      errors.push(`${part}: grade ${FUSION_GRADE_LETTERS[build.grades[i]]} is not offered`);
    }
  });

  const [gInn, gTyp, , gMov, gAbi] = build.grades;

  // Ability
  const choices = fusionAbilityChoices(pair, gAbi);
  let abilityId = currentAbilityId(pair, 0);
  if (build.ability) {
    const c = choices.find(x => sameRef(x.ref, build.ability!));
    if (!c) {
      errors.push("ability: not allowed at this grade");
    } else {
      abilityId = c.id;
    }
  } else if (gAbi < 4 && choices.length > 0 && !choices.some(c => c.id === abilityId)) {
    // A null pick means "base's own"; only legal where the base's own is in the grade's choices (or F/E).
    errors.push("ability: a pick is required at this grade");
  }

  // Innates
  const innateCands = fusionInnateCandidates(pair).filter(c => c.id !== abilityId);
  const want = fusionInnateKeepCount(gInn, innateCands.length);
  if (build.innates.length !== want) {
    errors.push(`innates: need ${want}, have ${build.innates.length}`);
  }
  const usedInnate = new Set<number>();
  for (const r of build.innates) {
    const c = innateCands.find(x => sameRef(x.ref, r));
    if (!c) {
      errors.push("innates: unknown or duplicate innate");
    } else if (usedInnate.has(c.id)) {
      errors.push("innates: duplicate innate");
    } else {
      usedInnate.add(c.id);
    }
  }

  // Types
  const typeCands = fusionTypeCandidates(pair);
  if (build.doubled) {
    if (gTyp !== FUSION_GRADE_A) {
      errors.push("types: doubled is only allowed at grade A");
    } else if (!typeCands.some(c => sameRef(c.ref, build.doubled!))) {
      errors.push("types: unknown doubled type");
    }
  } else if (gTyp !== FUSION_GRADE_A) {
    const need = fusionTypeKeepCount(gTyp, typeCands.length);
    if (!build.types || build.types.length !== need) {
      errors.push(`types: need ${need}`);
    } else if (!build.types.every(r => typeCands.some(c => sameRef(c.ref, r)))) {
      errors.push("types: unknown type");
    }
  } else if (build.types) {
    errors.push("types: grade A keeps all types");
  }

  // Moves
  if (gMov === 3) {
    if (build.moves.length > 4 || new Set(build.moves).size !== build.moves.length) {
      errors.push("moves: up to 4 distinct picks");
    }
    if (movePool && !build.moves.every(m => movePool.includes(m))) {
      errors.push("moves: pick outside the pool");
    }
  } else if (build.moves.length > 0) {
    errors.push("moves: picks only apply at grade D");
  }

  return { valid: errors.length === 0, spent, budget, errors };
}

// ---- Resolvers (used by Pokemon) ----

/** Ability id the build gives, or `null` for "the base's own" (legacy path). */
export function resolveFusionAbility(pair: FusionPair, build: ErFusionBuild): AbilityId | null {
  if (!build.ability) {
    return null;
  }
  const id = halfOf(pair, build.ability[0]).abilities[build.ability[1]];
  return isAllowed(pair, id) ? id : null;
}

/** Kept innates in order with the ref each came from. Empty refs and duplicates are skipped, and so is the chosen ability. */
export function resolveFusionInnateEntries(
  pair: FusionPair,
  build: ErFusionBuild,
): { id: AbilityId; ref: FusionRef }[] {
  const abilityId = resolveFusionAbility(pair, build) ?? currentAbilityId(pair, 0);
  const out: { id: AbilityId; ref: FusionRef }[] = [];
  for (const ref of build.innates) {
    const id = halfOf(pair, ref[0]).innates[ref[1]];
    if (isAllowed(pair, id) && id !== abilityId && !out.some(e => e.id === id)) {
      out.push({ id, ref });
    }
  }
  return out;
}

/** Kept innate ids in order (see {@linkcode resolveFusionInnateEntries}). */
export function resolveFusionInnates(pair: FusionPair, build: ErFusionBuild): AbilityId[] {
  return resolveFusionInnateEntries(pair, build).map(e => e.id);
}

/** Resolved typing: the kept types in order, plus the doubled type if any. Never empty. */
export function resolveFusionTypes(
  pair: FusionPair,
  build: ErFusionBuild,
): { types: PokemonType[]; doubled: PokemonType | null } {
  const pick = (r: FusionRef): PokemonType | null => {
    const t = halfOf(pair, r[0]).typeSlots[r[1]];
    return isRealType(t) ? t : null;
  };
  const cands = fusionTypeCandidates(pair).map(c => c.type);
  const fallback = cands[0] ?? PokemonType.NORMAL;
  if (build.doubled && build.grades[1] === FUSION_GRADE_A) {
    const t = pick(build.doubled);
    if (t !== null) {
      return { types: [t], doubled: t };
    }
  }
  let types: PokemonType[];
  if (build.types === null || build.grades[1] === FUSION_GRADE_A) {
    types = build.grades[1] === FUSION_GRADE_A ? cands : [fallback];
  } else {
    types = [...new Set(build.types.map(pick).filter((t): t is PokemonType => t !== null))];
  }
  return { types: types.length > 0 ? types : [fallback], doubled: null };
}

/** The six base stats after the stat grade. */
export function resolveFusionStats(grade: number, own: readonly number[], other: readonly number[]): number[] {
  return own.map((s, i) => fusionStatValue(grade, s, other[i]));
}

// ---------------------------------------------------------------------------
// Co-op relay: a build travels as a flat list of integers, then comes back through the sanitizer.
// ---------------------------------------------------------------------------

/** Marks the start of an encoded build inside a relayed reward/shop pick. */
export const FUSION_BUILD_RELAY_TAG = 0x4642;
const ITEM_KINDS: FusionItemKind[] = ["scrap", "dna", "machine"];
const refCode = (r: FusionRef | null): number => (r ? r[0] * 64 + r[1] : -1);
const codeRef = (c: number): FusionRef | null => (c < 0 ? null : [c >= 64 ? 1 : 0, c % 64]);

/** `[TAG, item, g0..g4, nInnates, ...refs, nTypes(-1 = null), ...refs, doubled, ability, nMoves, ...ids]`. */
export function encodeErFusionBuild(b: ErFusionBuild): number[] {
  return [
    FUSION_BUILD_RELAY_TAG,
    ITEM_KINDS.indexOf(b.item),
    ...b.grades,
    b.innates.length,
    ...b.innates.map(refCode),
    b.types ? b.types.length : -1,
    ...(b.types ?? []).map(refCode),
    refCode(b.doubled),
    refCode(b.ability),
    b.moves.length,
    ...b.moves,
  ];
}

/** Reads a build back from `data[start]`, which must be `FUSION_BUILD_RELAY_TAG` (never searched for: money or cost may equal it); null when absent or malformed. */
export function decodeErFusionBuild(data: readonly number[], start: number): ErFusionBuild | null {
  if (data[start] !== FUSION_BUILD_RELAY_TAG) {
    return null;
  }
  let i = start + 1;
  const next = (): number => data[i++] ?? Number.NaN;
  const item = ITEM_KINDS[next()];
  const grades = [next(), next(), next(), next(), next()];
  // A count from the wire can never exceed the numbers left in the message, so a corrupt huge count cannot hang or exhaust memory.
  const room = (n: number): number => Math.max(0, Math.min(n, data.length - i));
  const refs = (n: number): FusionRef[] => Array.from({ length: room(n) }, () => codeRef(next()) ?? [0, 0]);
  const innates = refs(next());
  const nTypes = next();
  const types = nTypes < 0 ? null : refs(nTypes);
  const doubled = codeRef(next());
  const ability = codeRef(next());
  const moves = Array.from({ length: room(next()) }, () => next());
  if (!item || Number.isNaN(i)) {
    return null;
  }
  return sanitizeErFusionBuild({ v: 1, item, grades, innates, types, doubled, ability, moves });
}
