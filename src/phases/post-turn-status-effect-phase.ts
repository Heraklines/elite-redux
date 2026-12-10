import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { CommonBattleAnim } from "#data/battle-anims";
import {
  getCustomPrimaryStatusEntry,
  resolveConditionCommonAnim,
} from "#data/elite-redux/condition-studio/condition-registry";
import { recordDirectCoopCommonAnimPresentation } from "#data/elite-redux/coop/coop-common-anim-presentation";
import {
  applyMoodyRuntimeStatusDamage,
  notifyMoodyRuntimeDamageApplied,
} from "#data/elite-redux/moody/moody-runtime-field-engine";
import { getMoodySelfStatusDamageMultiplier } from "#data/elite-redux/moody/moody-scene-adapter";
import { getStatusEffectActivationText } from "#data/status-effect";
import type { BattlerIndex } from "#enums/battler-index";
import { CommonAnim } from "#enums/move-anims-common";
import { StatusEffect } from "#enums/status-effect";
import { PokemonPhase } from "#phases/pokemon-phase";
import { BooleanHolder, NumberHolder, toDmgValue } from "#utils/common";

export class PostTurnStatusEffectPhase extends PokemonPhase {
  public readonly phaseName = "PostTurnStatusEffectPhase";
  // biome-ignore lint/complexity/noUselessConstructor: Not unnecessary as it makes battlerIndex required
  constructor(battlerIndex: BattlerIndex) {
    super(battlerIndex);
  }

  start() {
    const pokemon = this.getPokemon();
    if (!pokemon?.isActive(true) || !pokemon.status?.isPostTurn() || pokemon.switchOutStatus) {
      this.end();
      return;
    }

    pokemon.status.incrementTurn();
    const cancelled = new BooleanHolder(false);
    applyAbAttrs("BlockNonDirectDamageAbAttr", { pokemon, cancelled });
    applyAbAttrs("BlockStatusDamageAbAttr", { pokemon, cancelled });

    if (cancelled.value) {
      this.end();
      return;
    }

    globalScene.phaseManager.queueMessage(
      getStatusEffectActivationText(pokemon.status.effect, getPokemonNameWithAffix(pokemon)),
    );

    const customEntry = getCustomPrimaryStatusEntry(pokemon.status.effect);
    const customCfg = customEntry?.blueprint.status;
    const damage = new NumberHolder(0);
    if (customCfg) {
      const frac = customCfg.endTurnDamageFraction ?? 0;
      const mult = customCfg.escalatingDamage ? pokemon.status.toxicTurnCount : 1;
      if (frac > 0) {
        damage.value = Math.max(1, toDmgValue(pokemon.getMaxHp() * Math.min(0.5, frac * mult)));
      } else if (frac < 0) {
        const heal = Math.max(1, toDmgValue(pokemon.getMaxHp() * Math.min(0.5, -frac * mult)));
        globalScene.phaseManager.unshiftNew("PokemonHealPhase", pokemon.getBattlerIndex(), heal, null, true);
      }
    } else {
      switch (pokemon.status.effect) {
        case StatusEffect.POISON:
          damage.value = toDmgValue(pokemon.getMaxHp() / 8);
          break;
        case StatusEffect.TOXIC:
          damage.value = toDmgValue((pokemon.getMaxHp() * pokemon.status.toxicTurnCount) / 16);
          break;
        case StatusEffect.BURN:
          damage.value = toDmgValue(pokemon.getMaxHp() / 16);
          applyAbAttrs("ReduceBurnDamageAbAttr", { pokemon, burnDamage: damage });
          break;
      }
    }

    if (damage.value) {
      damage.value = Math.max(1, Math.floor(damage.value * getMoodySelfStatusDamageMultiplier(pokemon)));
      damage.value = applyMoodyRuntimeStatusDamage(pokemon, damage.value, pokemon.status.effect);
      // Set preventEndure flag to avoid pokemon surviving thanks to focus band, sturdy, endure ...
      // TODO: Why doesn't this call `damageAndUpdate`?
      const dealt = pokemon.damage(damage.value, false, true);
      globalScene.damageNumberHandler.add(this.getPokemon(), dealt);
      notifyMoodyRuntimeDamageApplied(undefined, pokemon, dealt, false);
      pokemon.updateInfo();
      applyAbAttrs("PostDamageAbAttr", { pokemon, damage: damage.value });
    }
    if (
      customCfg?.defaultTurns
      && customCfg.defaultTurns > 0
      && pokemon.status.toxicTurnCount >= customCfg.defaultTurns
      && !pokemon.isFainted()
    ) {
      pokemon.cureStatus(pokemon.status.effect);
    }
    const customVfx = customEntry?.blueprint.vfx;
    const statusAnim = customVfx
      ? resolveConditionCommonAnim(customVfx, CommonAnim.POISON)
      : ((CommonAnim.POISON + (pokemon.status.effect - 1)) as CommonAnim);
    recordDirectCoopCommonAnimPresentation(statusAnim, pokemon);
    new CommonBattleAnim(statusAnim, pokemon, undefined, false, customVfx).play(false, () => this.end());
  }

  override end() {
    if (globalScene.currentBattle.isClassicFinalBoss) {
      globalScene.initFinalBossPhaseTwo(this.getPokemon());
    } else {
      super.end();
    }
  }
}
