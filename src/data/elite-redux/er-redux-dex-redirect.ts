/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Elite Redux - Redux-form dex registration redirect (#410).
//
// Redux variants exist TWICE in this port:
//   - in battle/runs as a regional-style FORM on the vanilla species
//     (formKey "redux" on SPEAROW, PANSEAR, DRILBUR, ...), and
//   - in the collection as their own RDX custom species (id >= 10000,
//     "Spearow Redux", ...) - the entries eggs hatch and the RDX tab lists.
//
// Catching a redux-form mon used to stamp the VANILLA species' dex entry, so
// the gen 1 slot showed up "caught" as Redux (with vanilla candy/cost) while
// the real RDX entry stayed empty until an egg filled it - the live "Spearow
// Redux replaced gen 1 Spearow's location" report. The RDX custom species is
// the canonical collection home:
//   - NEW catches/hatches of a vanilla mon wearing the redux form register the
//     matching RDX custom species instead (see GameData.setPokemonCaught).
//   - On save load, ALREADY-hijacked vanilla entries are migrated: the redux
//     unlock (shiny/variant/gender bits) is copied onto the RDX counterpart
//     (and its line root), then the redux form bit is removed from the vanilla
//     entry. If redux was the ONLY caught form, the vanilla entry reverts to
//     uncaught and its candies move to the RDX root - nothing is lost, the
//     gen slot just shows vanilla again.
//
// SAVE SAFETY: the migration is exception-guarded, idempotent (keyed on the
// redux form bit, which it removes after copying) and never deletes entries -
// it only moves the one wrongly-placed unlock to where it belongs.
// =============================================================================

import { globalScene } from "#app/global-scene";
import { speciesEggMoves } from "#balance/moves/egg-moves";
import { pokemonPrevolutions } from "#balance/pokemon-evolutions";
import { getStarterValueFriendshipCap, speciesStarterCosts } from "#balance/starters";
import { MAX_STARTER_CANDY_COUNT } from "#constants/game-constants";
import { allSpecies } from "#data/data-lists";
import { enSpeciesName } from "#data/elite-redux/er-canonical-names";
import { mergeErShinyLabSaveData } from "#data/elite-redux/er-shiny-lab-effects";
import { DexAttr } from "#enums/dex-attr";
import { ErSpeciesId } from "#enums/er-species-id";
import { SpeciesId } from "#enums/species-id";
import type { PokemonSpecies } from "#data/pokemon-species";
import type { GameData } from "#system/game-data";
import { getPokemonSpecies } from "#utils/pokemon-utils";

const VANILLA_ID_CUTOFF = 10000;
/** Bits below DEFAULT_FORM: gender + shiny + variant. */
const NON_FORM_BITS = 127n;
const ER_REDUX_FORM_KEY = "redux";

/** Lazily-built map: vanilla speciesId (with a bridged redux form) -> [reduxFormIndex, RDX counterpart id]. */
let reduxCounterparts: ReadonlyMap<number, readonly [number, number]> | null = null;

function buildReduxCounterparts(): Map<number, readonly [number, number]> {
  const customByName = new Map<string, number>();
  for (const sp of allSpecies) {
    if (sp.speciesId >= VANILLA_ID_CUTOFF) {
      // #633: locale-INVARIANT (forced-English) key so co-op clients in any
      // language build the same redux-counterpart map (sp is a live PokemonSpecies).
      customByName.set(enSpeciesName(sp).toLowerCase(), sp.speciesId);
    }
  }
  const map = new Map<number, readonly [number, number]>();
  for (const sp of allSpecies) {
    if (sp.speciesId >= VANILLA_ID_CUTOFF || !sp.forms?.length) {
      continue;
    }
    const reduxFormIndex = sp.forms.findIndex(f => f.formKey === ER_REDUX_FORM_KEY);
    if (reduxFormIndex < 0) {
      continue;
    }
    // A few RDX customs have their own name (Clawitzer Redux is "Clawtificer"): fall back to the `<CONST>_REDUX` id.
    const counterpartId =
      customByName.get(`${enSpeciesName(sp).toLowerCase()} redux`)
      ?? (ErSpeciesId as Record<string, number>)[`${SpeciesId[sp.speciesId]}_REDUX`];
    if (counterpartId !== undefined) {
      map.set(sp.speciesId, [reduxFormIndex, counterpartId]);
    }
  }
  return map;
}

/**
 * The RDX custom species that owns a vanilla mon's redux-form collection entry,
 * or `undefined` when the species/form has no registered counterpart (then the
 * legacy vanilla registration stands - better than dropping the unlock).
 */
export function getErReduxCounterpartId(speciesId: number, formKey: string): SpeciesId | undefined {
  if (speciesId >= VANILLA_ID_CUTOFF || formKey !== ER_REDUX_FORM_KEY) {
    return;
  }
  if (reduxCounterparts === null) {
    reduxCounterparts = buildReduxCounterparts();
  }
  return reduxCounterparts.get(speciesId)?.[1] as SpeciesId | undefined;
}

/** The caught bits whose shiny tier sets the starter-select Luck: the RDX entry for a redux form, else the given one. */
export function getErStarterLuckAttr(
  speciesId: number,
  formKey: string | undefined,
  caughtAttr: bigint,
  dexData: Record<number, { caughtAttr: bigint } | undefined>,
): bigint {
  const counterpartId = getErReduxCounterpartId(speciesId, formKey ?? "");
  return counterpartId === undefined ? caughtAttr : (dexData[counterpartId]?.caughtAttr ?? 0n);
}

/** The starterData key (line root) a mon's candy, passives, eggs and wins belong to: the RDX line for a redux-form mon. */
export function getErStarterDataRootId(
  species: PokemonSpecies,
  formKey: string | null | undefined,
  forStarter = false,
): SpeciesId {
  const id = getErReduxCounterpartId(species.speciesId, formKey ?? "") ?? species.speciesId;
  // getRootStarterSpeciesId pools megas and Pikachu/Raichu the way getStarterDataEntry does.
  return forStarter ? getPokemonSpecies(id).getRootSpeciesId(true) : globalScene.gameData.getRootStarterSpeciesId(id);
}

function rootOf(speciesId: number): number {
  let cur = speciesId;
  let guard = 0;
  while (pokemonPrevolutions[cur as SpeciesId] !== undefined && guard++ < 10) {
    cur = pokemonPrevolutions[cur as SpeciesId] as unknown as number;
  }
  return cur;
}

/**
 * Move already-hijacked redux unlocks from vanilla dex entries to their RDX
 * counterparts. Runs on every system-data load (idempotent), after
 * `migrateErRemovedFormUnlocks`.
 */
export function migrateErReduxDexHijack(gameData: GameData): void {
  try {
    if (reduxCounterparts === null) {
      reduxCounterparts = buildReduxCounterparts();
    }
    for (const [vanillaId, [reduxFormIndex, counterpartId]] of reduxCounterparts) {
      const source = gameData.dexData[vanillaId];
      const reduxFormBit = DexAttr.DEFAULT_FORM << BigInt(reduxFormIndex);
      if (!source || !(source.caughtAttr & reduxFormBit)) {
        continue;
      }
      // Copy the unlock onto the counterpart and every stage down to its root
      // (so the RDX starter slot unlocks even when an evolved stage was caught).
      const movedBits = (source.caughtAttr & NON_FORM_BITS) | DexAttr.DEFAULT_FORM;
      let dest = counterpartId as number;
      let guard = 0;
      while (guard++ < 10) {
        const destEntry = gameData.dexData[dest];
        if (destEntry) {
          destEntry.caughtAttr |= movedBits;
          destEntry.seenAttr |= movedBits;
          destEntry.natureAttr |= source.natureAttr;
        }
        const prev = pokemonPrevolutions[dest as SpeciesId];
        if (prev === undefined) {
          break;
        }
        dest = prev as unknown as number;
      }
      // Remove the redux form bit from the vanilla entry.
      source.caughtAttr &= ~reduxFormBit;
      source.seenAttr &= ~reduxFormBit;
      // Redux was the ONLY caught form: the vanilla slot reverts to uncaught
      // and (for line roots) its candies/black-shiny move to the RDX root.
      const FORM_BITS = ~NON_FORM_BITS;
      if ((source.caughtAttr & FORM_BITS) === 0n) {
        source.caughtAttr = 0n;
        if (rootOf(vanillaId) === vanillaId) {
          const sourceStarter = gameData.starterData[vanillaId];
          const destStarter = gameData.starterData[rootOf(counterpartId)];
          if (sourceStarter && destStarter) {
            destStarter.candyCount += sourceStarter.candyCount ?? 0;
            sourceStarter.candyCount = 0;
            destStarter.abilityAttr |= sourceStarter.abilityAttr ?? 0;
            sourceStarter.abilityAttr = 0;
            if (sourceStarter.erBlackShiny) {
              destStarter.erBlackShiny = true;
              sourceStarter.erBlackShiny = false;
            }
          }
        }
      }
    }
  } catch (err) {
    // Migration must NEVER break a save load.
    console.error("[er-redux-dex-redirect] hijack migration failed:", err);
  }
}

/**
 * Repair pass for saves the first migration already ran on. That pass moved a redux-only line's
 * caught bits, candies, abilities and black shiny onto the RDX line, but left everything else bought
 * on the (now uncaught) vanilla starter there: passives, cost reduction, egg moves, Shiny Lab, wins and
 * friendship. It also never moved redux "seen" bits. Both are moved here.
 *
 * Only an UNCAUGHT vanilla line root is drained. Runs once per save (gameData.erReduxRepairDone): some
 * run code still credits the vanilla root for a redux-form mon, and draining that on every load would lose it.
 */
export function migrateErReduxStrandedProgress(gameData: GameData): void {
  if (gameData.erReduxRepairDone) {
    return;
  }
  gameData.erReduxRepairDone = true;
  try {
    if (reduxCounterparts === null) {
      reduxCounterparts = buildReduxCounterparts();
    }
    for (const [vanillaId, [reduxFormIndex, counterpartId]] of reduxCounterparts) {
      const source = gameData.dexData[vanillaId];
      if (!source) {
        continue;
      }
      const reduxFormBit = DexAttr.DEFAULT_FORM << BigInt(reduxFormIndex);
      if (source.seenAttr & reduxFormBit) {
        const dest = gameData.dexData[counterpartId];
        if (dest) {
          dest.seenAttr |= (source.seenAttr & NON_FORM_BITS) | DexAttr.DEFAULT_FORM;
        }
        source.seenAttr &= ~reduxFormBit;
        if ((source.seenAttr & ~NON_FORM_BITS) === 0n) {
          source.seenAttr = 0n; // seen only as redux: the vanilla tile goes dark
        }
      }

      if (source.caughtAttr !== 0n || rootOf(vanillaId) !== vanillaId) {
        continue;
      }
      const destRootId = rootOf(counterpartId);
      const from = gameData.starterData[vanillaId];
      const to = gameData.starterData[destRootId];
      if (!from || !to) {
        continue;
      }
      to.passiveAttr |= from.passiveAttr ?? 0;
      to.abilityAttr |= from.abilityAttr ?? 0;
      to.valueReduction = Math.max(to.valueReduction ?? 0, from.valueReduction ?? 0);
      to.classicWinCount = (to.classicWinCount ?? 0) + (from.classicWinCount ?? 0);
      to.candyCount = (to.candyCount ?? 0) + (from.candyCount ?? 0);
      // Candy progress adds up; a full bar turns into candy the way addFriendship does.
      const friendship = (to.friendship ?? 0) + (from.friendship ?? 0);
      const cap = getStarterValueFriendshipCap(speciesStarterCosts[destRootId] ?? 1);
      to.candyCount = Math.min(to.candyCount + Math.floor(friendship / cap), MAX_STARTER_CANDY_COUNT);
      to.friendship = friendship % cap;
      const eggs = remapEggMoves(from.eggMoves ?? 0, vanillaId, destRootId);
      to.eggMoves |= eggs.moved;
      const shinyLab = mergeErShinyLabSaveData(to.erShinyLab, from.erShinyLab);
      if (shinyLab) {
        to.erShinyLab = shinyLab;
      }
      from.passiveAttr = 0;
      from.valueReduction = 0;
      from.abilityAttr = 0;
      from.classicWinCount = 0;
      from.candyCount = 0;
      from.friendship = 0;
      from.eggMoves = eggs.unmatched; // a move the RDX list lacks stays bought on vanilla
      delete from.erShinyLab;
    }
  } catch (err) {
    // Migration must NEVER break a save load.
    console.error("[er-redux-dex-redirect] stranded-progress repair failed:", err);
  }
}

/** Egg-move bits are indexes into each species' own list: carry each bought move to the same move in the other list. */
export function remapEggMoves(
  bits: number,
  fromId: number,
  toId: number,
  keepBitsWithoutList = false,
): { moved: number; unmatched: number } {
  const fromMoves = (speciesEggMoves as Record<number, readonly number[] | undefined>)[fromId] ?? [];
  // A non-root stage has no list of its own: its bits were always read against the line root's list.
  if (keepBitsWithoutList && fromMoves.length === 0) {
    return { moved: bits, unmatched: 0 };
  }
  const toMoves = (speciesEggMoves as Record<number, readonly number[] | undefined>)[toId] ?? [];
  let moved = 0;
  let unmatched = 0;
  for (let i = 0; i < 31; i++) {
    if (bits & (1 << i)) {
      const j = fromMoves[i] === undefined ? -1 : toMoves.indexOf(fromMoves[i]);
      if (j >= 0) {
        moved |= 1 << j;
      } else {
        unmatched |= 1 << i;
      }
    }
  }
  return { moved, unmatched };
}
