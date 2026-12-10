import { getPokemonNameWithAffix } from "#app/messages";
import {
  formatConditionMessage,
  getCustomTerrainConfig,
  getCustomTerrainEntry,
  hexToRgbArray,
  pokemonTypeKey,
} from "#data/elite-redux/condition-studio/condition-registry";
import type { BattlerIndex } from "#enums/battler-index";
import { PokemonType } from "#enums/pokemon-type";
import type { Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import { isFieldTargeted } from "#moves/move-utils";
import type { RGBArray } from "#types/sprite-types";
import i18next from "i18next";

export enum TerrainType {
  NONE,
  MISTY,
  ELECTRIC,
  GRASSY,
  PSYCHIC,
  /**
   * Elite Redux custom terrain. v2.65.3b ships no toxic-terrain background asset
   * (only the four canonical terrains exist in the ROM's battle engine), so it
   * renders by reusing the Psychic Terrain animation tinted poison-violet via
   * {@linkcode getTerrainColor}. Boosts Poison-type moves ×1.3 and chips
   * grounded non-Poison Pokémon for 1/16 max HP each turn — per the in-game
   * description "Boosts Poison-type moves for 8 turns and deals 1/16 HP damage."
   */
  TOXIC,
}

export interface SerializedTerrain {
  terrainType: TerrainType;
  turnsLeft: number;
}

export class Terrain {
  public terrainType: TerrainType;
  public turnsLeft: number;
  public maxDuration: number;
  /** Public provenance for battle-state consumers; null means biome/override/legacy source. */
  public sourceEntityId: number | null;
  public sourcePlayer: boolean | null;

  constructor(
    terrainType: TerrainType,
    turnsLeft = 0,
    maxDuration: number = turnsLeft,
    sourceEntityId: number | null = null,
    sourcePlayer: boolean | null = null,
  ) {
    this.terrainType = terrainType;
    this.turnsLeft = turnsLeft;
    this.maxDuration = maxDuration;
    this.sourceEntityId = sourceEntityId;
    this.sourcePlayer = sourcePlayer;
  }

  /**
   * Tick down this terrain's duration.
   * @returns Whether the current terrain should remain active (`turnsLeft > 0`)
   */
  lapse(): boolean {
    // TODO: Add separate flag for infinite duration terrains
    if (this.turnsLeft) {
      return !!--this.turnsLeft;
    }

    return true;
  }

  getAttackTypeMultiplier(attackType: PokemonType): number {
    switch (this.terrainType) {
      case TerrainType.ELECTRIC:
        if (attackType === PokemonType.ELECTRIC) {
          return 1.3;
        }
        break;
      case TerrainType.GRASSY:
        if (attackType === PokemonType.GRASS) {
          return 1.3;
        }
        break;
      case TerrainType.PSYCHIC:
        if (attackType === PokemonType.PSYCHIC) {
          return 1.3;
        }
        break;
      case TerrainType.TOXIC:
        if (attackType === PokemonType.POISON) {
          return 1.3;
        }
        break;
    }
    const custom = getCustomTerrainConfig(this.terrainType);
    if (custom?.typeMultipliers) {
      const m = custom.typeMultipliers[pokemonTypeKey(attackType) as keyof typeof custom.typeMultipliers];
      if (typeof m === "number" && Number.isFinite(m)) {
        return m;
      }
    }
    return 1;
  }

  /** Whether this terrain chips grounded Pokémon at end of turn (Toxic Terrain or Custom Terrain). */
  isDamaging(): boolean {
    if (this.terrainType === TerrainType.TOXIC) {
      return true;
    }
    const custom = getCustomTerrainConfig(this.terrainType);
    return !!(custom && typeof custom.endTurnDamageFraction === "number" && custom.endTurnDamageFraction > 0);
  }

  /**
   * Whether a Pokémon of {@linkcode type} is immune to this terrain's end-of-turn
   * chip. In Toxic Terrain, grounded Pokémon take 1/16 max HP UNLESS they are
   * Poison- OR Steel-type (dex rom_detail: "grounded non-Poison and non-Steel
   * Pokémon take 1/16 damage"). Poison/Steel are at home in the poison terrain.
   */
  isTypeDamageImmune(type: PokemonType): boolean {
    if (this.terrainType === TerrainType.TOXIC) {
      return type === PokemonType.POISON || type === PokemonType.STEEL;
    }
    const custom = getCustomTerrainConfig(this.terrainType);
    if (custom?.damageImmuneTypes?.length > 0) {
      return custom.damageImmuneTypes.includes(pokemonTypeKey(type) as never);
    }
    return false;
  }

  isMoveTerrainCancelled(user: Pokemon, targets: BattlerIndex[], move: Move): boolean {
    if (this.terrainType === TerrainType.PSYCHIC || getCustomTerrainConfig(this.terrainType)?.blocksPriorityMoves) {
      const groundedOnly =
        this.terrainType === TerrainType.PSYCHIC || getCustomTerrainConfig(this.terrainType)?.groundedOnly !== false;
      return (
        !isFieldTargeted(move)
        && move.getPriority(user) > 0
        && user.getOpponents(true).some(o => targets.includes(o.getBattlerIndex()) && (!groundedOnly || o.isGrounded()))
      );
    }

    return false;
  }
}

export function getTerrainName(terrainType: TerrainType): string {
  switch (terrainType) {
    case TerrainType.MISTY:
      return i18next.t("terrain:misty");
    case TerrainType.ELECTRIC:
      return i18next.t("terrain:electric");
    case TerrainType.GRASSY:
      return i18next.t("terrain:grassy");
    case TerrainType.PSYCHIC:
      return i18next.t("terrain:psychic");
    case TerrainType.TOXIC:
      // ER custom terrain — English-only (shared locales submodule has no key).
      return "Toxic";
  }
  const custom = getCustomTerrainEntry(terrainType);
  if (custom) {
    return custom.blueprint.name;
  }
  return "";
}

export function getTerrainColor(terrainType: TerrainType): RGBArray {
  switch (terrainType) {
    case TerrainType.MISTY:
      return [232, 136, 200];
    case TerrainType.ELECTRIC:
      return [248, 248, 120];
    case TerrainType.GRASSY:
      return [120, 200, 80];
    case TerrainType.PSYCHIC:
      return [160, 64, 160];
    case TerrainType.TOXIC:
      // Poison-violet tint (recolours the reused Psychic Terrain visual).
      return [148, 56, 188];
  }
  const custom = getCustomTerrainEntry(terrainType);
  if (custom?.blueprint.vfx.groundColor) {
    return hexToRgbArray(custom.blueprint.vfx.groundColor, [120, 180, 140]);
  }
  return [0, 0, 0];
}

/**
 * Return the message associated with a terrain effect starting.
 * @param terrainType - The {@linkcode TerrainType} starting.
 * @returns A string containing the appropriate terrain start text.
 */
export function getTerrainStartMessage(terrainType: TerrainType): string {
  switch (terrainType) {
    case TerrainType.MISTY:
      return i18next.t("terrain:mistyStartMessage");
    case TerrainType.ELECTRIC:
      return i18next.t("terrain:electricStartMessage");
    case TerrainType.GRASSY:
      return i18next.t("terrain:grassyStartMessage");
    case TerrainType.PSYCHIC:
      return i18next.t("terrain:psychicStartMessage");
    case TerrainType.TOXIC:
      // ER custom terrain — English-only (shared locales submodule has no key).
      return "Toxins flooded the battlefield!";
    case TerrainType.NONE:
    default: {
      const custom = getCustomTerrainEntry(terrainType);
      if (custom) {
        return formatConditionMessage(
          custom.blueprint.terrain?.messages?.start,
          `${custom.blueprint.name} covered the battlefield!`,
          {
            name: custom.blueprint.name,
          },
        );
      }
      console.warn(`${terrainType} unexpectedly provided as terrain type to getTerrainStartMessage!`);
      return "";
    }
  }
}

/**
 * Return the message associated with a terrain effect ceasing to exist.
 * @param terrainType - The {@linkcode TerrainType} being cleared.
 * @returns A string containing the appropriate terrain clear text.
 */
export function getTerrainClearMessage(terrainType: TerrainType): string {
  switch (terrainType) {
    case TerrainType.MISTY:
      return i18next.t("terrain:mistyClearMessage");
    case TerrainType.ELECTRIC:
      return i18next.t("terrain:electricClearMessage");
    case TerrainType.GRASSY:
      return i18next.t("terrain:grassyClearMessage");
    case TerrainType.PSYCHIC:
      return i18next.t("terrain:psychicClearMessage");
    case TerrainType.TOXIC:
      return "The toxins drained away.";
    case TerrainType.NONE:
    default: {
      const custom = getCustomTerrainEntry(terrainType);
      if (custom) {
        return formatConditionMessage(
          custom.blueprint.terrain?.messages?.clear,
          `${custom.blueprint.name} faded from the battlefield.`,
          {
            name: custom.blueprint.name,
          },
        );
      }
      console.warn(`${terrainType} unexpectedly provided as terrain type to getTerrainClearMessage!`);
      return "";
    }
  }
}

/**
 * Return the message associated with a terrain-induced move/effect blockage.
 * @param pokemon - The {@linkcode Pokemon} being protected.
 * @param terrainType - The {@linkcode TerrainType} in question
 * @returns A string containing the appropriate terrain block text.
 */
export function getTerrainBlockMessage(pokemon: Pokemon, terrainType: TerrainType): string {
  switch (terrainType) {
    case TerrainType.MISTY:
      return i18next.t("terrain:mistyBlockMessage", {
        pokemonNameWithAffix: getPokemonNameWithAffix(pokemon),
      });
    case TerrainType.ELECTRIC:
    case TerrainType.GRASSY:
    case TerrainType.PSYCHIC:
      return i18next.t("terrain:defaultBlockMessage", {
        pokemonNameWithAffix: getPokemonNameWithAffix(pokemon),
        terrainName: getTerrainName(terrainType),
      });
    case TerrainType.TOXIC:
      console.warn(`${terrainType} unexpectedly provided as terrain type to getTerrainBlockMessage!`);
      return "";
    case TerrainType.NONE:
    default: {
      const custom = getCustomTerrainEntry(terrainType);
      if (custom) {
        return formatConditionMessage(
          custom.blueprint.terrain?.messages?.block,
          `{{pokemon}} is protected by ${custom.blueprint.name}!`,
          { pokemon: getPokemonNameWithAffix(pokemon), name: custom.blueprint.name },
        );
      }
      console.warn(`${terrainType} unexpectedly provided as terrain type to getTerrainBlockMessage!`);
      return "";
    }
  }
}
