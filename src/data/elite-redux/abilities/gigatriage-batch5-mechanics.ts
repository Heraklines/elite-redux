/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Gigatriage batch 5 (species and forms): Dynamight, Cluster Bomb, Apparition, Death Omen, Leg Sweep, Formless Kick,
// Cataclysm. True Fear and Cryptoglyph are composites (composite-newcomers.ts); Cryptoglyph's form edges are
// registered by registerMissingnoPairFormChanges (er-newcomer-forms.ts).

import {
  AbAttr,
  MovePowerBoostAbAttr,
  SetMoveAccuracyAbAttr,
  type SetMoveAccuracyAbAttrParams,
  SpreadTargetByFlagAbAttr,
} from "#abilities/ab-attrs";
import type { AbBuilder } from "#abilities/ability";
import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import {
  ER_APPARITION_ABILITY_ID,
  ER_CATACLYSM_ABILITY_ID,
  ER_CLUSTER_BOMB_ABILITY_ID,
  ER_DYNAMIGHT_ABILITY_ID,
  ER_FORMLESS_KICK_ABILITY_ID,
  ER_HARBINGER_MANIDAMOTH_ABILITY_ID,
  ER_LEG_SWEEP_ABILITY_ID,
} from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { AttackStatSubstituteAbAttr } from "#data/elite-redux/archetypes/attack-stat-substitute";
import { EntryEffectAbAttr } from "#data/elite-redux/archetypes/entry-effect";
import { FlagDamageBoostAbAttr } from "#data/elite-redux/archetypes/flag-damage-boost";
import { PostFaintSpreadDetonateAbAttr } from "#data/elite-redux/archetypes/post-faint-spread-detonate";
import { SelfHighestStatMultiplierAbAttr } from "#data/elite-redux/archetypes/self-highest-stat-multiplier";
import { TypeDamageBoostAbAttr } from "#data/elite-redux/archetypes/type-damage-boost";
import { getRegisteredCustomMoveBySlug } from "#data/elite-redux/move-studio/init-custom-moves";
import { TerrainType } from "#data/terrain";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { Stat } from "#enums/stat";
import { WeatherType } from "#enums/weather-type";
import type { Move } from "#moves/move";

/** Dynamight's damage multiplier. */
export const DYNAMIGHT_MULTIPLIER = 1.3;
/** The four moves Damp blocks (the explosive half of Dynamight; the bullet half is the Bullet Move flag). */
export const EXPLOSIVE_MOVES: readonly MoveId[] = [
  MoveId.EXPLOSION,
  MoveId.SELF_DESTRUCT,
  MoveId.MISTY_EXPLOSION,
  MoveId.MIND_BLOWN,
];

/** Internal id of Death Omen's free cast: an 80 power, never-missing clone of Grave Glimpse (Forewarn's shape). */
export const DEATH_OMEN_GRAVE_GLIMPSE_ID = 9501 as MoveId;

/**
 * Registers the 80 power, always-hit Grave Glimpse clone. The delayed hit resolves through `allMoves[sourceMove]`, so a
 * per-cast power override could not reach it (same reason as Forewarn's Future Sight clone). Must run after
 * initCustomMoves, which writes the real move. Idempotent.
 */
export function registerDeathOmenGraveGlimpse(): void {
  if (allMoves[DEATH_OMEN_GRAVE_GLIMPSE_ID]) {
    return;
  }
  const realId = getRegisteredCustomMoveBySlug("grave_glimpse")?.id;
  const base = realId === undefined ? undefined : allMoves[realId as MoveId];
  if (!base) {
    return;
  }
  const clone = Object.assign(Object.create(Object.getPrototypeOf(base)), base) as Move;
  const w = clone as unknown as { id: number; power: number; accuracy: number; name: string; effect: string };
  w.id = DEATH_OMEN_GRAVE_GLIMPSE_ID;
  w.power = 80;
  w.accuracy = -1;
  // The clone has no MoveId enum entry, so a language reload would blank its name: mirror the real move instead.
  const relocalize = (): void => {
    const real = allMoves[realId as MoveId] as unknown as { name?: string; effect?: string } | undefined;
    w.name = real?.name ?? "Grave Glimpse";
    w.effect = real?.effect ?? w.name;
  };
  relocalize();
  (clone as unknown as { localize: () => void }).localize = relocalize;
  (allMoves as Move[])[DEATH_OMEN_GRAVE_GLIMPSE_ID] = clone;
}

/** Marker read by name in the Eerie Fog end-of-turn decay (weather-effect-phase.ts): the holder keeps its stat boosts. */
export class FogDecayImmuneAbAttr extends AbAttr {
  constructor() {
    super(false);
  }
}

/** Leg Sweep: kick moves never miss (the both-foes half is a SpreadTargetByFlagAbAttr). */
export class FlagAlwaysHitAbAttr extends SetMoveAccuracyAbAttr {
  private readonly hitFlag: MoveFlags;

  constructor(flag: MoveFlags) {
    super([], 100);
    this.hitFlag = flag;
  }

  override canApply({ move, accuracy }: SetMoveAccuracyAbAttrParams): boolean {
    return accuracy.value !== -1 && move.hasFlag(this.hitFlag);
  }

  override apply({ accuracy }: SetMoveAccuracyAbAttrParams): void {
    accuracy.value = -1;
  }
}

const FOG_WEATHERS = [WeatherType.FOG, WeatherType.EERIE_FOG];
const RAIN_OR_SUN = [WeatherType.RAIN, WeatherType.HEAVY_RAIN, WeatherType.SUNNY, WeatherType.HARSH_SUN];

/** Wires the Gigatriage batch 5 abilities (species and forms). */
export function wireGigatriageBatch5Ability(builder: AbBuilder, id: number): void {
  switch (id) {
    case ER_DYNAMIGHT_ABILITY_ID:
      builder.attr(
        MovePowerBoostAbAttr,
        (_user: unknown, _target: unknown, move: Move) =>
          move.hasFlag(MoveFlags.BALLBOMB_MOVE) || EXPLOSIVE_MOVES.includes(move.id),
        DYNAMIGHT_MULTIPLIER,
      );
      break;
    case ER_CLUSTER_BOMB_ABILITY_ID:
      // Two 50 power blasts on any KO (Victory Bomb's shape, Normal type).
      builder.attr(PostFaintSpreadDetonateAbAttr, { power: 50, hits: 2, flinch: false, type: PokemonType.NORMAL });
      builder.bypassFaint();
      break;
    case ER_APPARITION_ABILITY_ID:
      // Ectoplasm's boost, plus the Ghost/Psychic exemption from Eerie Fog's stat decay.
      builder.attr(SelfHighestStatMultiplierAbAttr, {
        candidates: [Stat.ATK, Stat.SPATK],
        multiplier: 1.5,
        weathers: FOG_WEATHERS,
      });
      builder.attr(FogDecayImmuneAbAttr);
      break;
    case ER_HARBINGER_MANIDAMOTH_ABILITY_ID:
      builder.attr(EntryEffectAbAttr, { kind: "scripted-move", move: DEATH_OMEN_GRAVE_GLIMPSE_ID });
      break;
    case ER_LEG_SWEEP_ABILITY_ID:
      builder.attr(SpreadTargetByFlagAbAttr, MoveFlags.KICKING_MOVE);
      builder.attr(FlagAlwaysHitAbAttr, MoveFlags.KICKING_MOVE);
      break;
    case ER_FORMLESS_KICK_ABILITY_ID:
      // Megabite's shape with kicks.
      builder.attr(FlagDamageBoostAbAttr, { flag: MoveFlags.KICKING_MOVE, multiplier: 1.3 });
      builder.attr(AttackStatSubstituteAbAttr, { physicalStat: Stat.SPATK, flag: MoveFlags.KICKING_MOVE });
      break;
    case ER_CATACLYSM_ABILITY_ID:
      // Catastrophe comes from the composite.
      builder.attr(
        MovePowerBoostAbAttr,
        (user: { getMoveType: (move: Move) => PokemonType }, _target: unknown, move: Move) => {
          const type = user.getMoveType(move);
          return (
            globalScene.arena.terrainType === TerrainType.ELECTRIC
            && (type === PokemonType.FIRE || type === PokemonType.WATER)
          );
        },
        1.3,
      );
      builder.attr(TypeDamageBoostAbAttr, { type: PokemonType.ELECTRIC, multiplier: 1.5, weathers: RAIN_OR_SUN });
      break;
  }
}
