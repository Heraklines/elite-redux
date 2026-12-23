// =============================================================================
// Map pokerogue ability id → ER short description.
//
// The ER ROM ability page (see Scrafster reference screenshot) shows a 1-2
// line summary per ability, matching the `desc` field on each entry in
// vendor/elite-redux/v2.65beta.json. We import that dump synchronously here
// and build a pokerogue-id-keyed map at module load.
//
// Used by:
//   - summary-ui-handler.ts: 4-row ability stack (Ability + 3 Innates) for
//     ER-style species. When a pokerogue ability id has an entry here we
//     render the short desc inline instead of pokerogue's longer desc.
//
// Resolution order in callers: lookup pokerogueAbilityId here; fall back to
// allAbilities[id].description when absent.
// =============================================================================

import { allAbilities } from "#data/data-lists";
import {
  REQUESTED_ABILITY_UPGRADES,
  type RequestedAbilityUpgrade,
} from "#data/elite-redux/ability-upgrades/requested-ability-manifest";
import { ER_ABILITIES } from "#data/elite-redux/er-abilities";
import { ER_ABILITY_ROM_DESCRIPTIONS } from "#data/elite-redux/er-ability-rom-descriptions";
import { MANUAL_COMPOSITE_PARTS, manualCompositeRider } from "#data/elite-redux/abilities/composite-newcomers";
import { ER_COMPOSITE_PARTS, type ErCompositePartRef } from "#data/elite-redux/er-composite-parts";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { AbilityId } from "#enums/ability-id";

// IMPORTANT: build this map from ER_ABILITIES (the auto-generated draft list),
// NOT from the raw vendor/elite-redux/v2.65beta.json dump. The on-disk json was
// renumbered after ER_ABILITIES + ER_ID_MAP were generated, so its ability ids
// no longer line up with the er-id-map key space (e.g. json "Spectralize" is id
// 393 but er-abilities/er-id-map use 386). ER_ABILITIES shares the exact id
// space ER_ID_MAP is keyed on, so iterating it keeps each description attached
// to the correct pokerogue ability id. Feeding raw-json ids into ER_ID_MAP
// silently shifts descriptions onto neighbouring abilities.
const map = new Map<number, string>();
for (const ab of ER_ABILITIES) {
  const pokerogueId = ER_ID_MAP.abilities[ab.id];
  if (pokerogueId === undefined) {
    continue;
  }
  const desc = ab.description?.trim();
  if (!desc) {
    continue;
  }
  map.set(pokerogueId, desc);
}

// The July 2026 overhaul applies its final player-facing descriptions to the
// live Ability objects after the generated ER/ROM tables are loaded. Keep an
// index of those abilities so the compact and Detail views do not mask the
// final text with an older generated description.
const upgradedAbilityIds = new Set<number>();
const upgradedAbilityIdByName = new Map<string, number>();
const requestedAbilityUpgrades: readonly RequestedAbilityUpgrade[] = REQUESTED_ABILITY_UPGRADES;
for (const row of requestedAbilityUpgrades) {
  const vanillaId = row.vanillaKey
    ? (AbilityId as unknown as Record<string, number | string>)[row.vanillaKey]
    : undefined;
  const runtimeId = row.erDraftId === undefined
    ? (typeof vanillaId === "number" ? vanillaId : undefined)
    : ER_ID_MAP.abilities[row.erDraftId];
  if (runtimeId === undefined) {
    continue;
  }
  upgradedAbilityIds.add(runtimeId);
  upgradedAbilityIdByName.set(canonicalAbilityName(row.name), runtimeId);
  if (row.newName) {
    upgradedAbilityIdByName.set(canonicalAbilityName(row.newName), runtimeId);
  }
}

function liveUpgradedDescription(pokerogueAbilityId: number | undefined): string | null {
  if (pokerogueAbilityId === undefined || !upgradedAbilityIds.has(pokerogueAbilityId)) {
    return null;
  }
  return allAbilities[pokerogueAbilityId]?.description?.trim() || null;
}

function upgradedAbilityIdForDisplayName(canonicalName: string): number | undefined {
  const englishId = upgradedAbilityIdByName.get(canonicalName);
  if (englishId !== undefined) {
    return englishId;
  }
  // Vanilla ability names are localized at runtime. Match the current display
  // name as a fallback so the Detail view remains correct outside English too.
  for (const runtimeId of upgradedAbilityIds) {
    if (canonicalAbilityName(allAbilities[runtimeId]?.name ?? "") === canonicalName) {
      return runtimeId;
    }
  }
  return undefined;
}

/**
 * Look up the short ER description for a pokerogue ability id.
 * Returns null when none is registered (caller falls back to pokerogue's
 * own description).
 */
export function getErAbilityDescription(pokerogueAbilityId: number): string | null {
  return liveUpgradedDescription(pokerogueAbilityId) ?? map.get(pokerogueAbilityId) ?? null;
}

/** Canonical (lowercase alphanumerics-only) key — matches the ROM-desc generator. */
function canonicalAbilityName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Look up the full in-game ROM ability description (the expanded text shown on
 * the ability "Detail" view) by the ability's display name. Returns null for
 * abilities not present in the v2.65.3b ROM (beta-only customs) — callers fall
 * back to the short description.
 */
export function getErAbilityRomDescription(abilityName: string | undefined | null): string | null {
  if (!abilityName) {
    return null;
  }
  const canonicalName = canonicalAbilityName(abilityName);
  return (
    liveUpgradedDescription(upgradedAbilityIdForDisplayName(canonicalName))
    ?? ER_ABILITY_ROM_DESCRIPTIONS[canonicalName]
    ?? null
  );
}

// Reverse pokerogue-ability-id → ER-ability-id map (first match wins), built
// lazily so it sees the fully-resolved ER_ID_MAP. Used to find a composite's
// constituent parts from the live pokerogue ability id shown in the UI.
let pokerogueToErAbility: Map<number, number> | null = null;
function erAbilityIdFromPokerogueId(pokerogueAbilityId: number): number | undefined {
  if (pokerogueToErAbility === null) {
    pokerogueToErAbility = new Map();
    for (const ab of ER_ABILITIES) {
      const pk = ER_ID_MAP.abilities[ab.id];
      if (pk !== undefined && !pokerogueToErAbility.has(pk)) {
        pokerogueToErAbility.set(pk, ab.id);
      }
    }
  }
  return pokerogueToErAbility.get(pokerogueAbilityId);
}

/** Resolve a composite part reference to its live pokerogue ability id. */
function partPokerogueId(part: ErCompositePartRef): number | undefined {
  return part.kind === "pokerogue" ? part.abilityId : ER_ID_MAP.abilities[part.erAbilityId];
}

/**
 * For a `composite-vanilla-mashup` ability, build a detailed description by
 * concatenating the detailed (ROM, else short) descriptions of each constituent
 * part, back-to-back and labelled by the part's ability name. Returns null when
 * the ability isn't a composite (or has no resolvable parts) so callers fall
 * back to the ability's own description.
 */
export function getErCompositeDetailedDescription(pokerogueAbilityId: number, long = true): string | null {
  // Newcomer-patch manual composites (5933+) live outside the auto-generated
  // ER_COMPOSITE_PARTS table (they have no ER source draft id). Their constituent
  // pokerogue ids are in MANUAL_COMPOSITE_PARTS — build the same constituent-detail
  // block from those.
  const manual = MANUAL_COMPOSITE_PARTS[pokerogueAbilityId];
  if (manual) {
    const parts = buildConstituentDetail(manual.constituents, long);
    const rider = manualCompositeRider(manual);
    return parts && rider ? `${parts}\n\n${manual.name}: ${rider}` : parts;
  }
  const erId = erAbilityIdFromPokerogueId(pokerogueAbilityId);
  const entry = erId === undefined ? undefined : ER_COMPOSITE_PARTS[erId];
  if (entry && entry.parts.length > 0) {
    return buildConstituentDetail(entry.parts.map(partPokerogueId), long);
  }
  return comboDetailFromNames(pokerogueAbilityId, long);
}

/** Effects of names a combo line uses that aren't abilities of their own. */
const COMBO_PART_GLOSSARY: Readonly<Record<string, readonly [name: string, effect: string]>> = {
  commensality: ["Commensality", "When an adjacent ally eats a berry, this Pokémon gets that berry's effect too."],
  fatal: ["Fatal", "Super-effective moves always land a critical hit."],
  powder: ["Powder", "Uses Powder on entry: a foe that uses a Fire move that turn is hurt instead."],
};
/** Combo lines that misname a real ability. */
const COMBO_PART_ALIASES: Readonly<Record<string, string>> = { hugewings: "giantwings" };

/**
 * Fallback for an "A + B" line with no registered parts: explain each named part that is
 * an ability (or a glossary entry). Parts that are plain effect text already explain themselves.
 */
function comboDetailFromNames(pokerogueAbilityId: number, long: boolean): string | null {
  const ability = allAbilities[pokerogueAbilityId];
  const line = (getErAbilityDescription(pokerogueAbilityId) ?? ability?.description ?? "").trim();
  if (!line.includes(" + ")) {
    return null;
  }
  // Rebuilt per call (hover-only, ~1k entries) so a language switch can't leave it stale.
  // shortcut: names are matched in the current language and combo lines are English, so only English resolves.
  const abilityIdByCanonicalName = new Map<string, number>();
  for (const a of allAbilities) {
    const key = a ? canonicalAbilityName(a.name.replace(/ \([PN]\)$/, "")) : "";
    if (key && !abilityIdByCanonicalName.has(key)) {
      abilityIdByCanonicalName.set(key, a.id);
    }
  }
  const blocks: string[] = [];
  for (const raw of line.split(" + ")) {
    const key = canonicalAbilityName(raw.split(/[.;\n]/)[0].replace(/\(.*?\)/g, ""));
    const id = abilityIdByCanonicalName.get(COMBO_PART_ALIASES[key] ?? key);
    // The glossary wins: some of its names exist only as empty placeholder abilities.
    if (COMBO_PART_GLOSSARY[key]) {
      blocks.push(COMBO_PART_GLOSSARY[key].join(": "));
    } else if (id !== undefined && id !== pokerogueAbilityId) {
      blocks.push(buildConstituentDetail([id], long) ?? "");
    }
  }
  const text = blocks.filter(Boolean).join("\n\n");
  return text || null;
}

/**
 * The text an ability viewer shows: `base` (the screen's own text, by default the live description),
 * then for an "A + B" combo what each part does. `long` uses full part texts (detail views);
 * otherwise each part's first sentence (tooltips, which can't scroll).
 */
export function getErAbilityViewText(
  ability: { id?: number; name: string; description: string },
  long = true,
  base = ability.description ?? "",
): string {
  if (ability.id === undefined) {
    return base;
  }
  const line = getErAbilityDescription(ability.id) ?? ability.description;
  // A manual composite's rider can just repeat the ability's own line.
  const blocks = (getErCompositeDetailedDescription(ability.id, long) ?? "")
    .split("\n\n")
    .filter(b => b && b !== `${ability.name}: ${line}` && b !== `${ability.name}: ${base}`);
  // Tooltips can't scroll: no blank lines between parts there.
  const gap = long ? "\n\n" : "\n";
  return blocks.length > 0 ? `${base}${gap}${blocks.join(gap)}`.trim() : base;
}

/**
 * Concatenate the detailed (ROM, else short) descriptions of a set of
 * constituent pokerogue ability ids, labelled by ability name. Shared by the
 * draft-id and manual composite paths.
 */
function buildConstituentDetail(constituentIds: readonly (number | undefined)[], long = true): string | null {
  const blocks: string[] = [];
  const seen = new Set<number>();
  for (const pk of constituentIds) {
    if (pk === undefined || seen.has(pk)) {
      continue;
    }
    seen.add(pk);
    const ability = allAbilities[pk];
    if (!ability) {
      continue;
    }
    const full =
      (long ? getErAbilityRomDescription(ability.name) : null)
      ?? getErAbilityDescription(pk)
      ?? ability.description
      ?? "";
    const detail = long ? full : (full.match(/^.*?[.!?](?=\s|$)/s)?.[0] ?? full);
    if (detail) {
      blocks.push(`${ability.name}: ${detail}`);
    }
  }
  return blocks.length > 0 ? blocks.join("\n\n") : null;
}
