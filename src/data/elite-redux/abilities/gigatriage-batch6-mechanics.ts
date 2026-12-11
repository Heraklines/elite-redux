/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Gigatriage batch 6 (Hydranea and Mega Meganium Y): War Goddess, Share the Spoils, Perennial. Always Sunny and
// Fields of Posies are plain composites (composite-newcomers.ts).

import {
  AbAttr,
  ArenaTrapAbAttr,
  PostStatStageChangeAbAttr,
  type PostStatStageChangeAbAttrParams,
} from "#abilities/ab-attrs";
import type { AbBuilder } from "#abilities/ability";
import { globalScene } from "#app/global-scene";
import {
  ER_PERENNIAL_ABILITY_ID,
  ER_SHARE_THE_SPOILS_ABILITY_ID,
  ER_WAR_GODDESS_ABILITY_ID,
} from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { EnsnareSelfTrapAbAttr } from "#data/elite-redux/abilities/gigatriage-batch0-mechanics";
import { PostSummonScriptedMoveAbAttr } from "#data/elite-redux/archetypes/post-summon-scripted-move";
import { hasMoveSelfBoost, moveSelfBoostKey, takeMoveSelfBoost } from "#data/elite-redux/move-self-boost-marker";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import type { Move } from "#moves/move";

/** This raise came from the holder's own move (Swords Dance, Power-Up Punch), not an ability or item. */
function boostKey(stats: readonly number[]): string {
  return moveSelfBoostKey(globalScene.currentBattle?.waveIndex, globalScene.currentBattle?.turn, stats);
}

/**
 * War Goddess: when the holder raises its own stats with a move, each ally gets the same boost. The copy is queued with
 * `canBeCopied` off (so Opportunist does not take it). Only a raise marked by the holder's own StatStageChangeAttr
 * counts, so the shared copy (and Speed Boost, Moxie, Weakness Policy) never spreads further.
 */
export class WarGoddessShareAbAttr extends PostStatStageChangeAbAttr {
  constructor() {
    super(true);
  }

  override canApply({ pokemon, stats, stages, selfTarget }: PostStatStageChangeAbAttrParams): boolean {
    return (
      selfTarget && stages > 0 && hasMoveSelfBoost(pokemon, boostKey(stats)) && pokemon.getAllies().some(ally => !ally.isFainted())
    );
  }

  override apply({ pokemon, stats, stages, simulated }: PostStatStageChangeAbAttrParams): void {
    if (simulated || !takeMoveSelfBoost(pokemon, boostKey(stats))) {
      return;
    }
    for (const ally of pokemon.getAllies().filter(a => !a.isFainted())) {
      globalScene.phaseManager.unshiftNew(
        "StatStageChangePhase",
        ally.getBattlerIndex(),
        true,
        stats,
        stages,
        true,
        false,
        false,
      );
    }
  }
}

/**
 * Share the Spoils: the holder's draining moves are physical (read by name in Pokemon.getAttackDamage like Mystic
 * Blades), and HitHealAttr heals every ally by the same amount (it looks for this class by name).
 */
export class ShareTheSpoilsAbAttr extends AbAttr {
  constructor() {
    super(false);
  }

  public resolveCategory(move: Move): MoveCategory | null {
    return move.hasAttr("HitHealAttr") ? MoveCategory.PHYSICAL : null;
  }
}

/** Wires the Gigatriage batch 6 abilities. */
export function wireGigatriageBatch6Ability(builder: AbBuilder, id: number): void {
  switch (id) {
    case ER_WAR_GODDESS_ABILITY_ID:
      // Friend Guard comes from the composite.
      builder.attr(WarGoddessShareAbAttr);
      break;
    case ER_SHARE_THE_SPOILS_ABILITY_ID:
      builder.attr(ShareTheSpoilsAbAttr);
      break;
    case ER_PERENNIAL_ABILITY_ID:
      // Ingrain on entry, then Ensnare's two-way trap (Ghost and Run Away stay exempt).
      builder.attr(PostSummonScriptedMoveAbAttr, { moveId: MoveId.INGRAIN, targetsSelf: true });
      builder.attr(ArenaTrapAbAttr, () => true);
      builder.attr(EnsnareSelfTrapAbAttr);
      break;
  }
}
