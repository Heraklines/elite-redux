import { applyFilteredAbAttrs } from "#abilities/apply-ab-attrs";
import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { getCoopController, isAuthoritativeBattleSession } from "#data/elite-redux/coop/coop-runtime";
import { beginCoopRecording } from "#data/elite-redux/coop/coop-turn-recorder";
import { EntryEffectAbAttr } from "#data/elite-redux/archetypes/entry-effect";
import { PostSummonScriptedMoveAbAttr } from "#data/elite-redux/archetypes/post-summon-scripted-move";
import { applyErEndlessBattleStart } from "#data/elite-redux/er-endless-rift-runtime";
import { allMoves } from "#data/data-lists";
import { BattleType } from "#enums/battle-type";
import { MoveCategory } from "#enums/move-category";

/**
 * Phase to handle actions on a new encounter that must take place after other setup
 * (i.e. queue {@linkcode PostSummonPhase}s)
 */
export class InitEncounterPhase extends Phase {
  public override readonly phaseName = "InitEncounterPhase";

  public override start(): void {
    // Every battle reaches InitEncounter before its PostSummon entry-effect chain, including later waves
    // that reuse the existing player field and therefore queue no SummonPhase. SummonPhase opens this same
    // scoped recorder earlier when a real summon exists (capturing PreSummon cues); this call is idempotent
    // for that scope and is the mandatory backstop for no-resummon waves.
    const controller = getCoopController();
    if (isAuthoritativeBattleSession() && controller?.role === "host") {
      beginCoopRecording(
        globalScene.currentBattle.turn,
        `${controller.sessionEpoch}:${globalScene.currentBattle.waveIndex}`,
      );
    }
    applyErEndlessBattleStart();
    const isWild = globalScene.currentBattle?.battleType === BattleType.WILD;
    for (const pokemon of globalScene.getField(true)) {
      if (pokemon.isEnemy() || pokemon.turnData.summonedThisTurn) {
        globalScene.phaseManager.unshiftNew("PostSummonPhase", pokemon.getBattlerIndex());
      } else if (isWild && !pokemon.isFainted()) {
        // Re-trigger non-damaging utility entry abilities (e.g. Monster Mash / Trick-or-Treat,
        // Woodland Curse / Forest's Curse, Dust Cloud, field/hazard setters) on new wild waves
        // for player Pokémon that stayed on the field, without firing damaging entry effects
        // that could KO wild shinies or stacking self-stat-boosts.
        applyFilteredAbAttrs("PostSummonAbAttr", { pokemon }, attr => {
          if (attr instanceof PostSummonScriptedMoveAbAttr) {
            return allMoves[attr.getMoveId()]?.category === MoveCategory.STATUS;
          }
          if (attr instanceof EntryEffectAbAttr) {
            const effect = attr.getEffect();
            if (effect.kind === "scripted-move") {
              return allMoves[effect.move]?.category === MoveCategory.STATUS;
            }
            return (
              effect.kind === "set-weather"
              || effect.kind === "set-terrain"
              || effect.kind === "set-terrain-random"
              || effect.kind === "set-hazard"
              || effect.kind === "set-screen-or-room"
            );
          }
          return false;
        });
      }
    }

    super.end();
  }
}
