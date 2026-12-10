/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import type { AbilityStudioEffect, AbilityStudioTarget } from "#data/elite-redux/ability-studio/ability-blueprint";
import type { AbilityStudioRuleContext } from "#data/elite-redux/ability-studio/rule-ab-attrs";
import {
  resolveBattlerTagType,
  resolveStatusEffect,
  resolveTerrainType,
  resolveWeatherType,
} from "#data/elite-redux/ability-studio/vocabulary/evaluate/conditions";
import { getCustomVolatileStatusConfig } from "#data/elite-redux/condition-studio/condition-registry";
import { TerrainType } from "#data/terrain";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";
import { toDmgValue } from "#utils/common";

export function resolveTargets(target: AbilityStudioTarget, context: AbilityStudioRuleContext): Pokemon[] {
  switch (target) {
    case "holder":
      return [context.holder];
    case "other":
      return context.other === undefined
        ? context.holder
            .getOpponents()
            .filter(pokemon => !pokemon.isFainted())
            .slice(0, 1)
        : [context.other];
    case "holder-side":
      return [context.holder, ...context.holder.getAllies()].filter(pokemon => !pokemon.isFainted());
    case "opposing-side":
      return context.holder.getOpponents().filter(pokemon => !pokemon.isFainted());
  }
}

function applyTargetEffect(effect: AbilityStudioEffect, context: AbilityStudioRuleContext): void {
  if (!("target" in effect)) {
    return;
  }
  for (const target of resolveTargets(effect.target, context)) {
    switch (effect.kind) {
      case "stat-stage":
        globalScene.phaseManager.unshiftNew(
          "StatStageChangePhase",
          target.getBattlerIndex(),
          target === context.holder || !context.holder.isOpponent(target),
          [Stat[effect.stat]],
          effect.stages,
        );
        break;
      case "status": {
        const eff =
          StatusEffect[effect.status as keyof typeof StatusEffect] ?? resolveStatusEffect(String(effect.status));
        if (eff === undefined) {
          const vTag = resolveBattlerTagType(String(effect.status));
          if (vTag !== undefined) {
            const cfg = getCustomVolatileStatusConfig(vTag);
            const turns = cfg ? (cfg.defaultTurns && cfg.defaultTurns > 0 ? cfg.defaultTurns : 99) : 3;
            target.addTag(vTag, turns);
          }
        } else {
          target.trySetStatus(eff, context.holder);
        }
        break;
      }
      case "heal-percent":
        globalScene.phaseManager.unshiftNew(
          "PokemonHealPhase",
          target.getBattlerIndex(),
          toDmgValue(target.getMaxHp() * (effect.percent / 100)),
          null,
          true,
        );
        break;
      case "cure-status": {
        const eff =
          effect.status === "ANY"
            ? undefined
            : (StatusEffect[effect.status as keyof typeof StatusEffect] ?? resolveStatusEffect(String(effect.status)));
        if (target.status != null && (effect.status === "ANY" || (eff !== undefined && target.status.effect === eff))) {
          target.cureStatus(target.status.effect);
        }
        break;
      }
    }
  }
}

export class AbilityStudioRuleEffectPhase extends Phase {
  public readonly phaseName = "AbilityStudioRuleEffectPhase";

  constructor(
    private readonly effects: readonly AbilityStudioEffect[],
    private readonly context: AbilityStudioRuleContext,
    private readonly index = 0,
  ) {
    super();
  }

  public override start(): void {
    const effect = this.effects[this.index];
    if (effect === undefined) {
      this.end();
      return;
    }
    if (effect.kind === "set-weather") {
      const w = WeatherType[effect.weather as keyof typeof WeatherType] ?? resolveWeatherType(String(effect.weather));
      if (w !== undefined) {
        globalScene.arena.trySetWeather(w, this.context.holder);
      }
    } else if (effect.kind === "set-terrain") {
      const t = TerrainType[effect.terrain as keyof typeof TerrainType] ?? resolveTerrainType(String(effect.terrain));
      if (t !== undefined) {
        globalScene.arena.trySetTerrain(t, false, this.context.holder);
      }
    } else {
      applyTargetEffect(effect, this.context);
    }
    if (this.index + 1 < this.effects.length) {
      globalScene.phaseManager.unshiftNew("AbilityStudioRuleEffectPhase", this.effects, this.context, this.index + 1);
    }
    this.end();
  }
}
