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
import { allMoves } from "#data/data-lists";
import {
  ER_PERENNIAL_ABILITY_ID,
  ER_SHARE_THE_SPOILS_ABILITY_ID,
  ER_WAR_GODDESS_ABILITY_ID,
} from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { EnsnareSelfTrapAbAttr } from "#data/elite-redux/abilities/gigatriage-batch0-mechanics";
import { PostSummonScriptedMoveAbAttr } from "#data/elite-redux/archetypes/post-summon-scripted-move";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import type { Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";

const WAR_GODDESS_STAMP = Symbol("WarGoddess.shared");

/** Wave, turn, stats and stages of one shared boost: a copy carries it so it is never shared again. */
function shareKey(stats: readonly number[], stages: number): string {
  return `${globalScene.currentBattle?.waveIndex}:${globalScene.currentBattle?.turn}:${stats.join(",")}:${stages}`;
}

/** The holder's last move raised the holder's own stats (Swords Dance, Power-Up Punch), not an ability or item. */
function lastMoveRaisedOwnStats(pokemon: Pokemon): boolean {
  const last = pokemon.getLastXMoves(1)[0];
  const move = last ? allMoves[last.move] : undefined;
  return !!move?.getAttrs("StatStageChangeAttr").some(attr => attr.selfTarget && attr.stages > 0);
}

/**
 * War Goddess: when the holder raises its own stats with a move, each ally gets the same boost. The copy is queued with
 * `canBeCopied` off (so Opportunist does not take it) and is stamped, so an ally that also holds the ability does not
 * share it back.
 */
export class WarGoddessShareAbAttr extends PostStatStageChangeAbAttr {
  constructor() {
    super(true);
  }

  override canApply({ pokemon, stages, selfTarget }: PostStatStageChangeAbAttrParams): boolean {
    return (
      selfTarget && stages > 0 && lastMoveRaisedOwnStats(pokemon) && pokemon.getAllies().some(ally => !ally.isFainted())
    );
  }

  override apply({ pokemon, stats, stages, simulated }: PostStatStageChangeAbAttrParams): void {
    const key = shareKey(stats, stages);
    if (simulated || (pokemon as unknown as Record<symbol, string>)[WAR_GODDESS_STAMP] === key) {
      return;
    }
    for (const ally of pokemon.getAllies().filter(a => !a.isFainted())) {
      (ally as unknown as Record<symbol, string>)[WAR_GODDESS_STAMP] = key;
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
