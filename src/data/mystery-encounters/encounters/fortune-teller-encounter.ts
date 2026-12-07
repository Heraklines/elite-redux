/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// ER #500 - The Fortune Teller (Xatu's Two Visions).
// Xatu gazes into both the future and the past, offering three real choices:
//   1. Right Eye (Future): names and guarantees a high-tier onward mystery
//      encounter, charts its biome onto the World Map, and grants a wave-scaled
//      foresight cash windfall.
//   2. Left Eye (Past): fully restores the party (HP, PP, status) and opens a
//      blessed Great-tier reward shop.
//   3. Challenge Xatu: face a catchable Boss Xatu with Future Sight for an
//      Ultra-tier reward payout.
// =============================================================================

import { CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { addErEventRevealedNode, getErPendingNodes } from "#data/elite-redux/er-biome-routing";
import type { BiomeId } from "#enums/biome-id";
import { ModifierTier } from "#enums/modifier-tier";
import { MoveId } from "#enums/move-id";
import { MysteryEncounterMode } from "#enums/mystery-encounter-mode";
import { MysteryEncounterOptionMode } from "#enums/mystery-encounter-option-mode";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { SpeciesId } from "#enums/species-id";
import {
  type EnemyPartyConfig,
  initBattleWithEnemyConfig,
  leaveEncounterWithoutBattle,
  setEncounterRewards,
  transitionMysteryEncounterIntroVisuals,
  updatePlayerMoney,
} from "#mystery-encounters/encounter-phase-utils";
import type { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterBuilder } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterOptionBuilder } from "#mystery-encounters/mystery-encounter-option";
import { formatMoney, getBiomeName, randSeedItem } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";

const namespace = "mysteryEncounters/fortuneTeller";

/** Chance (out of 100) the foretold encounter is forced to spawn. */
const PROPHECY_SPAWN_PERCENT = 100;
const FORESIGHT_MONEY_MULTIPLIER = 1.5;

// The biome->ME map + registry live in mystery-encounters.ts, which imports THIS
// file to register the encounter. Importing them back would form a module cycle
// (CI-gated), so mystery-encounters injects them via registerFortuneTellerLookups
// during initMysteryEncounters() instead. Read lazily at encounter time.
let biomeEncounterLookup: Map<BiomeId, MysteryEncounterType[]> | null = null;
let allEncounterLookup: Record<number, MysteryEncounter> | null = null;

/** Called once from initMysteryEncounters() so the seer can read the ME pools. */
export function registerFortuneTellerLookups(
  byBiome: Map<BiomeId, MysteryEncounterType[]>,
  all: Record<number, MysteryEncounter>,
): void {
  biomeEncounterLookup = byBiome;
  allEncounterLookup = all;
}

/** What Xatu resolved on init, read by the Right Eye option. */
interface FortuneMisc {
  /** The encounter Xatu foresaw, or null if no candidate could be found. */
  type: MysteryEncounterType | null;
  /** The biome it waits in (charted onto the map when heard). */
  biome: BiomeId;
  /** Wave-scaled foresight money bonus granted with the prophecy. */
  moneyReward: number;
}

/** Title-case a raw encounter enum name: ER_GLITTERING_VEIN -> "Glittering Vein". */
function prettyEncounterName(type: MysteryEncounterType): string {
  return MysteryEncounterType[type]
    .replace(/^ER_/, "")
    .toLowerCase()
    .split("_")
    .map(w => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

function eligibleEncountersFor(biome: BiomeId): MysteryEncounterType[] {
  return (biomeEncounterLookup?.get(biome) ?? []).filter(
    t => t !== MysteryEncounterType.ER_FORTUNE_TELLER && allEncounterLookup?.[t] != null,
  );
}

/** Prefer ROGUE/ULTRA encounters first, then GREAT, then any eligible encounter. */
function pickHighTierEncounter(pool: MysteryEncounterType[]): MysteryEncounterType | null {
  if (pool.length === 0) {
    return null;
  }
  const topTier = pool.filter(t => {
    const tier = allEncounterLookup?.[t]?.encounterTier ?? MysteryEncounterTier.COMMON;
    return tier >= MysteryEncounterTier.ULTRA;
  });
  if (topTier.length > 0) {
    return randSeedItem(topTier);
  }
  const midTier = pool.filter(t => {
    const tier = allEncounterLookup?.[t]?.encounterTier ?? MysteryEncounterTier.COMMON;
    return tier >= MysteryEncounterTier.GREAT;
  });
  if (midTier.length > 0) {
    return randSeedItem(midTier);
  }
  return randSeedItem(pool);
}

function readFortune(): FortuneMisc {
  const current = globalScene.arena.biomeId;
  // Prefer concrete onward nodes (unrevealed first so Xatu genuinely reveals new
  // territory on the map, then revealed onward nodes, then current biome fallback).
  const allOnward = getErPendingNodes().filter(n => n.biome !== current);
  const unrevealedOnward = allOnward.filter(n => !n.revealed);
  const onwardPool = unrevealedOnward.length > 0 ? unrevealedOnward : allOnward;
  const biome = onwardPool.length > 0 ? randSeedItem(onwardPool).biome : current;

  const eligible = eligibleEncountersFor(biome);
  const pool = eligible.length > 0 ? eligible : eligibleEncountersFor(current);
  const rawMoney =
    typeof globalScene.getWaveMoneyAmount === "function"
      ? globalScene.getWaveMoneyAmount(FORESIGHT_MONEY_MULTIPLIER)
      : 500;
  const moneyReward = Math.max(250, Math.floor(rawMoney / 10) * 10);

  return { type: pickHighTierEncounter(pool), biome, moneyReward };
}

function buildXatuBossConfig(): EnemyPartyConfig {
  const party = globalScene.getPlayerParty();
  const highestLevel = party.reduce((max, mon) => Math.max(max, mon.level), 10);
  const level = Math.max(12, highestLevel + 2);
  return {
    pokemonConfigs: [
      {
        species: getPokemonSpecies(SpeciesId.XATU),
        level,
        isBoss: true,
        bossSegments: 2,
        moveSet: [MoveId.FUTURE_SIGHT, MoveId.PSYCHIC, MoveId.AIR_SLASH, MoveId.CALM_MIND],
        shiny: false,
      },
    ],
  };
}

export const FortuneTellerEncounter: MysteryEncounter = MysteryEncounterBuilder.withEncounterType(
  MysteryEncounterType.ER_FORTUNE_TELLER,
)
  .withEncounterTier(MysteryEncounterTier.COMMON)
  .withSceneWaveRangeRequirement(...CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES)
  .withAutoHideIntroVisuals(false)
  .withIntroSpriteConfigs([
    { species: SpeciesId.XATU, spriteKey: "", fileRoot: "", hasShadow: true, repeat: true, y: 5 },
  ])
  .withIntroDialogue([
    { text: `${namespace}:intro` },
    { speaker: `${namespace}:speaker`, text: `${namespace}:introDialogue` },
  ])
  .withOnInit(() => {
    const encounter = globalScene.currentBattle.mysteryEncounter!;
    const fortune = readFortune();
    encounter.misc = fortune satisfies FortuneMisc;
    const ahead = fortune.biome !== globalScene.arena.biomeId;
    encounter.setDialogueToken("biomeName", ahead ? getBiomeName(fortune.biome) : "the lands ahead");
    encounter.setDialogueToken(
      "eventName",
      fortune.type == null ? "a rare meeting" : prettyEncounterName(fortune.type),
    );
    encounter.setDialogueToken("moneyAmount", formatMoney(globalScene.moneyFormat, fortune.moneyReward));
    return true;
  })
  .setLocalizationKey(`${namespace}`)
  .withTitle(`${namespace}:title`)
  .withDescription(`${namespace}:description`)
  .withQuery(`${namespace}:query`)
  .withOption(
    MysteryEncounterOptionBuilder.newOptionWithMode(MysteryEncounterOptionMode.DEFAULT)
      .withDialogue({
        buttonLabel: `${namespace}:option.1.label`,
        buttonTooltip: `${namespace}:option.1.tooltip`,
        selected: [{ text: `${namespace}:option.1.selected` }],
      })
      .withOptionPhase(async () => {
        const { type, biome, moneyReward } = globalScene.currentBattle.mysteryEncounter!.misc as FortuneMisc;
        if (type != null) {
          globalScene.mysteryEncounterSaveData.queuedEncounters.push({ type, spawnPercent: PROPHECY_SPAWN_PERCENT });
          if (biome !== globalScene.arena.biomeId) {
            addErEventRevealedNode(biome);
          }
        }
        if (moneyReward > 0) {
          updatePlayerMoney(moneyReward, true, false);
        }
        await transitionMysteryEncounterIntroVisuals(true, true);
        leaveEncounterWithoutBattle(true);
        return true;
      })
      .build(),
  )
  .withOption(
    MysteryEncounterOptionBuilder.newOptionWithMode(MysteryEncounterOptionMode.DEFAULT)
      .withDialogue({
        buttonLabel: `${namespace}:option.2.label`,
        buttonTooltip: `${namespace}:option.2.tooltip`,
        selected: [{ text: `${namespace}:option.2.selected` }],
      })
      .withOptionPhase(async () => {
        globalScene.phaseManager.unshiftNew("PartyHealPhase", true);
        setEncounterRewards({
          guaranteedModifierTiers: [ModifierTier.GREAT, ModifierTier.GREAT],
          fillRemaining: true,
        });
        await transitionMysteryEncounterIntroVisuals(true, true);
        leaveEncounterWithoutBattle(false, MysteryEncounterMode.NO_BATTLE);
        return true;
      })
      .build(),
  )
  .withOption(
    MysteryEncounterOptionBuilder.newOptionWithMode(MysteryEncounterOptionMode.DEFAULT)
      .withDialogue({
        buttonLabel: `${namespace}:option.3.label`,
        buttonTooltip: `${namespace}:option.3.tooltip`,
        selected: [{ text: `${namespace}:option.3.selected` }],
      })
      .withOptionPhase(async () => {
        setEncounterRewards({
          guaranteedModifierTiers: [ModifierTier.ULTRA, ModifierTier.GREAT],
          fillRemaining: true,
        });
        await transitionMysteryEncounterIntroVisuals(true, true);
        await initBattleWithEnemyConfig(buildXatuBossConfig());
        return true;
      })
      .build(),
  )
  .build();
