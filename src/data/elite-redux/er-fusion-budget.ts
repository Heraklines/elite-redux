import { AbilityId } from "#enums/ability-id";
import { PokemonType } from "#enums/pokemon-type";

/**
 * Fusion Rarer-but-Better — Points-Budget Fusion Solver (Cody's F-Zero X concept):
 *
 * Vanilla DNA Splicers rigidly overwrite abilities/innates and average stats,
 * which frequently strips a Pokémon's best ER innates. This points-budget model
 * gives the player a fixed budget (default 100 pts) to allocate across:
 *   - Primary ability pick (from either parent)
 *   - Up to 3 innate picks (from the combined pool of both parents' 6 innates)
 *   - Primary & secondary type picks (from both parents)
 *   - Optional stat-bias slider (skew averaged stats toward Head or Body)
 */

export const FUSION_DEFAULT_POINT_BUDGET = 100;
export const FUSION_MAX_INNATES = 3;

export interface FusionParentSnapshot {
  readonly speciesName: string;
  readonly types: readonly PokemonType[];
  readonly activeAbility: AbilityId;
  readonly innates: readonly AbilityId[];
  readonly baseStats: readonly [number, number, number, number, number, number];
}

export interface FusionSelection {
  readonly activeAbility: AbilityId;
  readonly innates: readonly AbilityId[];
  readonly type1: PokemonType;
  readonly type2: PokemonType | null;
  /** -1 = lean toward Head stats, 0 = 50/50 average, +1 = lean toward Body stats. */
  readonly statBias: -1 | 0 | 1;
}

export interface FusionBudgetEvaluation {
  readonly valid: boolean;
  readonly pointsSpent: number;
  readonly pointsRemaining: number;
  readonly budget: number;
  readonly errors: readonly string[];
  readonly resultingStats: readonly [number, number, number, number, number, number];
}

/**
 * Point costs:
 * - Picking the Head's native active ability: 15 pts; Body's active ability: 20 pts
 * - Each kept innate: 15 pts for the first, 20 pts for the second, 25 pts for the third
 * - Keeping dual typing from both parents (cross-type combo): 15 pts; single/same parent: 5 pts
 * - Biasing stats toward stronger parent (statBias !== 0): 10 pts
 */
export function evaluateFusionBudget(
  head: FusionParentSnapshot,
  body: FusionParentSnapshot,
  selection: FusionSelection,
  budget = FUSION_DEFAULT_POINT_BUDGET,
): FusionBudgetEvaluation {
  const errors: string[] = [];
  let pointsSpent = 0;

  const legalAbilities = new Set<AbilityId>([head.activeAbility, body.activeAbility]);
  if (!legalAbilities.has(selection.activeAbility)) {
    errors.push("Active ability must come from either parent.");
  } else {
    pointsSpent += selection.activeAbility === head.activeAbility ? 15 : 20;
  }

  const legalInnates = new Set<AbilityId>([
    ...head.innates.filter(a => a !== AbilityId.NONE),
    ...body.innates.filter(a => a !== AbilityId.NONE),
  ]);
  if (selection.innates.length > FUSION_MAX_INNATES) {
    errors.push(`Cannot select more than ${FUSION_MAX_INNATES} innates.`);
  }
  const seenInnates = new Set<AbilityId>();
  const innateCosts = [15, 20, 25];
  selection.innates.forEach((innate, idx) => {
    if (innate === AbilityId.NONE) {
      return;
    }
    if (!legalInnates.has(innate)) {
      errors.push(`Innate ${innate} is not owned by either parent.`);
    } else if (seenInnates.has(innate)) {
      errors.push("Duplicate innate selected.");
    } else {
      seenInnates.add(innate);
      pointsSpent += innateCosts[idx] ?? 25;
    }
  });

  const legalTypes = new Set<PokemonType>([...head.types, ...body.types]);
  if (!legalTypes.has(selection.type1)) {
    errors.push("Primary type must come from either parent.");
  }
  if (selection.type2 !== null && !legalTypes.has(selection.type2)) {
    errors.push("Secondary type must come from either parent.");
  }
  if (selection.type2 !== null && selection.type2 === selection.type1) {
    errors.push("Primary and secondary types must be distinct.");
  }
  const crossParentTypes =
    selection.type2 !== null
    && ((head.types.includes(selection.type1) && body.types.includes(selection.type2))
      || (body.types.includes(selection.type1) && head.types.includes(selection.type2)));
  pointsSpent += crossParentTypes ? 15 : 5;

  if (selection.statBias !== 0) {
    pointsSpent += 10;
  }

  const headWeight = selection.statBias === -1 ? 0.6 : selection.statBias === 1 ? 0.4 : 0.5;
  const bodyWeight = 1 - headWeight;
  const resultingStats = head.baseStats.map((h, i) =>
    Math.ceil(h * headWeight + body.baseStats[i] * bodyWeight),
  ) as unknown as [number, number, number, number, number, number];

  const pointsRemaining = budget - pointsSpent;
  if (pointsRemaining < 0) {
    errors.push(`Exceeds fusion point budget by ${-pointsRemaining} pts.`);
  }

  return {
    valid: errors.length === 0,
    pointsSpent,
    pointsRemaining,
    budget,
    errors,
    resultingStats,
  };
}
