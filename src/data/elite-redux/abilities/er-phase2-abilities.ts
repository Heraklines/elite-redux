import { MoveFlags } from "#enums/move-flags";
import type { Move } from "#data/moves/move";

export interface ErPhase2AbilitySpec {
  readonly key: string;
  readonly name: string;
  readonly description: string;
}

export const ER_PHASE2_CUSTOM_ABILITIES: readonly ErPhase2AbilitySpec[] = [
  {
    key: "SHARPENED_NOISE",
    name: "Sharpened Noise",
    description:
      "Sound moves also count as Slicing moves and Slicing moves also count as Sound moves; both gain +20% power.",
  },
  {
    key: "ANTI_THIEF",
    name: "Anti-Thief",
    description:
      "Blocks item theft against the holder and counter-steals a held item from the would-be thief.",
  },
];

/**
 * Sharpened Noise: returns `true` when a move benefits from Sound <-> Slicing
 * cross-tagging (gains both flags and a 1.2x power boost).
 */
export function isSharpenedNoiseMove(move: Pick<Move, "hasFlag">): boolean {
  return move.hasFlag(MoveFlags.SOUND_BASED) || move.hasFlag(MoveFlags.SLICING_MOVE);
}

export function getSharpenedNoisePowerMultiplier(move: Pick<Move, "hasFlag">): number {
  return isSharpenedNoiseMove(move) ? 1.2 : 1;
}
