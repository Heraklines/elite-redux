/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// One-off generator (NOT a real test): dumps the static data files the team
// editor SPA (editor/) reads, FROM THE LIVE RUNTIME TABLES after the full
// initializeGame() chain — so the roster is exactly the starter-selectable
// set (vanilla starters + every ER custom the init passes register, minus
// everything they remove: evolved forms, battle-only forms, egg-pool bans).
// The old scripts/gen-editor-data.mjs regex approach built the species list
// from er-egg-moves.json keys, which silently dropped every starter without
// an egg-move entry. Run with:
//   ER_SCENARIO=1 npx vitest run test/tests/elite-redux/tools/dump-editor-data.test.ts
// Output:
//   editor/data/species.json  — [{const,name,slug,id,dex,eggTier,cost}] for
//                               every starter-selectable species
//   editor/data/items.json    — player reward pool entries (key/tier/weight)
//   editor/data/trainers.json — frequency-knob defaults + factory species list
//   editor/data/vocabulary.json — the pure ability vocabulary (WHEN, IF, DO, guards, slots) + its hash
//   editor/data/blocks.json     — one entry per class declaration (label, synonyms, examples, params, ...)
//   editor/data/instances.json  — (abilityId, attrIndex, block, params, bindings) per declared attr, plus the
//                                 report of classes that are not declared yet
//   workers/er-ability-ai/container/{vocabulary,blocks}.json + validate-composition.mjs — the AI server copies
//   editor/data/ability-components.json is kept for the transition (the editor still reads it).
import { ER_UNIMPLEMENTED_STUB_ABILITY_IDS } from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { speciesEggTiers } from "#balance/species-egg-tiers";
import { speciesStarterCosts } from "#balance/starters";
import { getBiomeBgmLoopPoint } from "#data/biome-bgm-loop-points";
import { allAbilities, allBiomes, allSpecies } from "#data/data-lists";
import { describeAbilityStudioComponent } from "#data/elite-redux/ability-studio/component-semantics";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import {
  ABILITY_STUDIO_DIRECT_SOURCE_ABILITY_IDS,
  abilityStudioRuntimeCapabilityHookLabel,
  abilityStudioRuntimeClassChain,
  abilityStudioRuntimeConfiguration,
  abilityStudioRuntimeEffectHookContext,
  abilityStudioRuntimeHookContext,
  abilityStudioRuntimeHookId,
  abilityStudioRuntimeMethodOwner,
  compileAbilityStudioRuntimeComponentRule,
} from "#data/elite-redux/ability-studio/runtime-components";
import { validateComposition } from "#data/elite-redux/ability-studio/vocabulary/validate-composition";
import { ER_BALANCE_KNOBS } from "#data/elite-redux/er-balance-knobs";
import { ER_TRAINER_CADENCE } from "#data/elite-redux/er-battle-frequency";
import { getErBiomeBackgroundSets } from "#data/elite-redux/er-biome-backgrounds";
import {
  ER_BIOME_ECONOMY,
  ER_SHOP_CATEGORY_DEFAULT_TIER,
  ER_SHOP_CATEGORY_POOL,
  ER_SHOP_EXPLICIT_ITEM_TIER,
  ER_SHOP_TIER_FACTOR,
} from "#data/elite-redux/er-biome-economy";
import { getErBiomeEffectLines } from "#data/elite-redux/er-biome-effects-display";
import { getErBiomeEncounter } from "#data/elite-redux/er-biome-encounters";
import { getErBiomeItemFlavor } from "#data/elite-redux/er-biome-item-flavor";
import { getErBiomeRule } from "#data/elite-redux/er-biome-rules";
import { getErCustomTrainers } from "#data/elite-redux/er-custom-trainers";
import { ER_FACTORY_SETS } from "#data/elite-redux/er-factory-sets";
import { ER_FAKEMON_PITCH_EDITOR_SPECIES } from "#data/elite-redux/er-fakemon-pitch-species";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { ER_MOVES } from "#data/elite-redux/er-moves";
import { ER_NEWCOMER_FORMS } from "#data/elite-redux/er-newcomer-forms";
import {
  ER_NEWCOMER_EVO_SPECIES,
  ER_NEWCOMER_PARTNER_FAMILY,
  ER_PARTNER_FAMILY,
  ER_REGITUBE_SPECIES_ID,
  ER_WEBBED_BRUISER_SPECIES_ID,
} from "#data/elite-redux/er-newcomer-species";
import { ER_SPECIES } from "#data/elite-redux/er-species";
import { ER_SPRITE_MANIFEST } from "#data/elite-redux/er-sprite-manifest";
import { ER_FACTORY_TEAM_CHANCE_PCT } from "#data/elite-redux/er-trainer-runtime-hook";
import { buildDecomposedItemCatalog } from "#data/elite-redux/item-studio/item-catalog-builder";
import { exportItemVocabulary, validateCustomItemBlueprint } from "#data/elite-redux/item-studio/item-effects";
import { deconstructAllMoves } from "#data/elite-redux/move-studio/move-deconstructor";
import { exportMoveVocabulary } from "#data/elite-redux/move-studio/move-vocabulary";
import {
  computeBiomeDepths,
  STOCK_BIOME_IDS,
  STOCK_BIOME_KEY_BY_ID,
  WORLD_SHOP_CATEGORIES,
} from "#data/elite-redux/world-studio/er-world-core";
import { getPacingContract } from "#data/elite-redux/world-studio/pacing-contract";
import { TerrainType } from "#data/terrain";
import type { AbilityId } from "#enums/ability-id";
import { BiomeId } from "#enums/biome-id";
import { BiomePoolTier } from "#enums/biome-pool-tier";
import type { EggTier } from "#enums/egg-type";
import { ModifierTier } from "#enums/modifier-tier";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { TimeOfDay } from "#enums/time-of-day";
import { TrainerType } from "#enums/trainer-type";
import { WeatherType } from "#enums/weather-type";
import { getBiomeHasProps } from "#field/arena";
import { modifierPool } from "#modifiers/modifier-pools";
import { describeCatalog, writeCatalog } from "#test/tests/elite-redux/tools/catalog-writer";
import {
  buildTimelineCatalogs,
  bundleTimelineCore,
  TIMELINE_BUNDLE_FILES,
  TIMELINE_CATALOG_FILES,
} from "#test/tests/elite-redux/tools/timeline-bundle";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const VANILLA_ID_CUTOFF = 10000;

const MECHANIC_HOOKS = new Map<string, string>([
  ["PostBattleInitAbAttr", "After battle initialization"],
  ["PreDefendAbAttr", "Before taking a hit"],
  ["PostDefendAbAttr", "After being hit"],
  ["PostStatStageChangeAbAttr", "After holder stats change"],
  ["PostAllyStatStageChangeAbAttr", "After ally stats change"],
  ["PreAttackAbAttr", "Before attacking"],
  ["PostAttackAbAttr", "After landing a move"],
  ["PostSetStatusAbAttr", "After gaining a status"],
  ["PostVictoryAbAttr", "After victory"],
  ["PostKnockOutAbAttr", "After knocking out a foe"],
  ["PostSummonAbAttr", "On entry"],
  ["PreSwitchOutAbAttr", "Before switching out"],
  ["PreLeaveFieldAbAttr", "Before leaving the field"],
  ["PreStatStageChangeAbAttr", "Before stats change"],
  ["PreSetStatusAbAttr", "Before gaining a status"],
  ["PreApplyBattlerTagAbAttr", "Before a battle effect is applied"],
  ["PostWakeUpAbAttr", "After waking up"],
  ["PreWeatherDamageAbAttr", "Before weather damage"],
  ["PreWeatherEffectAbAttr", "Before weather effects"],
  ["PostWeatherChangeAbAttr", "After weather changes"],
  ["PostWeatherLapseAbAttr", "After weather advances"],
  ["PostTerrainChangeAbAttr", "After terrain changes"],
  ["PostTurnAbAttr", "At the end of each turn"],
  ["PostBiomeChangeAbAttr", "After changing biome"],
  ["PostMoveUsedAbAttr", "After using a move"],
  ["PostItemLostAbAttr", "After losing an item"],
  ["PostBattleAbAttr", "After battle"],
  ["PostFaintAbAttr", "After fainting"],
  ["PreSummonAbAttr", "Before entry"],
  ["RedirectMoveAbAttr", "When redirecting a move"],
  ["FlinchEffectAbAttr", "When applying flinch"],
  ["CancelInteractionAbAttr", "When blocking an interaction"],
]);

function mechanicLabel(type: string): string {
  return type
    .replace(/AbAttr$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/\bHp\b/g, "HP")
    .replace(/\bKo\b/g, "KO")
    .replace(/\bPp\b/g, "PP")
    .replace(/\bAi\b/g, "AI")
    .replace(/\bBst\b/g, "BST")
    .replace(/\bEr\b/g, "ER");
}

function mechanicHook(
  attr: Parameters<typeof abilityStudioRuntimeHookId>[0],
  chain: readonly string[],
): { id: string; label: string; mode: "event" | "calculation" } {
  const id = abilityStudioRuntimeHookId(attr);
  const capabilityHookLabel = abilityStudioRuntimeCapabilityHookLabel(attr);
  if (capabilityHookLabel !== undefined) {
    return { id, label: capabilityHookLabel, mode: "event" };
  }
  for (const type of chain) {
    const hook = MECHANIC_HOOKS.get(type);
    if (hook !== undefined) {
      return { id, label: hook, mode: "event" };
    }
  }
  return {
    id,
    label: `While applying ${mechanicLabel(chain[0])}`,
    mode: "calculation",
  };
}

function componentConditionKind(value: string): "ability" | "holder" | "event" {
  if (value === "ability" || value === "holder" || value === "event") {
    return value;
  }
  throw new Error(`Unsupported component condition kind ${value}`);
}

describe("tools — dump editor SPA data", () => {
  it("writes editor/data/{species,items,trainers}.json from the live tables", () => {
    // ---- species.json -------------------------------------------------------
    const costs = speciesStarterCosts as Record<number, number>;
    const tiers = speciesEggTiers as Record<number, EggTier>;

    // pokerogue id → speciesConst (vanilla via the enum, customs via the drafts).
    const constById = new Map<number, string>();
    for (const [name, value] of Object.entries(SpeciesId)) {
      if (typeof value === "number") {
        constById.set(value, `SPECIES_${name}`);
      }
    }
    for (const draft of ER_SPECIES) {
      const pkrgId = ER_ID_MAP.species[draft.id];
      if (pkrgId !== undefined && pkrgId >= VANILLA_ID_CUTOFF) {
        constById.set(pkrgId, draft.speciesConst);
      }
    }

    const constifyNewcomer = (name: string): string =>
      `SPECIES_${name
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")}`;
    const newcomerCatalog = [
      ...ER_NEWCOMER_EVO_SPECIES.map(def => ({ id: def.speciesId, name: def.name, slug: def.slug })),
      { id: ER_REGITUBE_SPECIES_ID, name: "Regitube", slug: "regitube" },
      { id: ER_WEBBED_BRUISER_SPECIES_ID, name: "Webbed Bruiser", slug: "webbed_bruiser" },
      ...ER_PARTNER_FAMILY.map(def => ({ id: def.partnerId, name: def.name, aliasId: def.base })),
      ...ER_NEWCOMER_PARTNER_FAMILY.map(def => ({
        id: def.partnerId,
        name: def.name,
        aliasId: def.baseSpeciesId,
      })),
    ];
    for (const entry of newcomerCatalog) {
      constById.set(entry.id, constifyNewcomer(entry.name));
    }
    const pitchCatalog = Object.entries(ER_FAKEMON_PITCH_EDITOR_SPECIES).map(([speciesConst, entry]) => ({
      speciesConst,
      id: entry.id,
      slug: entry.slug,
    }));
    for (const entry of pitchCatalog) {
      constById.set(entry.id, entry.speciesConst);
    }

    // speciesConst → sprite slug.
    const slugByConst = new Map<string, string>();
    for (const entry of ER_SPRITE_MANIFEST) {
      if (!slugByConst.has(entry.speciesConst)) {
        slugByConst.set(entry.speciesConst, entry.slug);
      }
    }
    for (const entry of newcomerCatalog) {
      const speciesConst = constById.get(entry.id);
      if (!speciesConst) {
        continue;
      }
      if ("slug" in entry && entry.slug) {
        slugByConst.set(speciesConst, entry.slug);
        continue;
      }
      if ("aliasId" in entry) {
        const aliasConst = constById.get(entry.aliasId);
        const aliasSlug = aliasConst ? slugByConst.get(aliasConst) : undefined;
        if (aliasSlug) {
          slugByConst.set(speciesConst, aliasSlug);
        }
      }
    }
    for (const entry of pitchCatalog) {
      slugByConst.set(entry.speciesConst, entry.slug);
    }

    // Vanilla display name → national dex number, for the customs' dex column
    // (longest leading word-prefix match, mirroring init-elite-redux-egg-tiers).
    const vanillaIdByName = new Map<string, number>();
    for (const sp of allSpecies) {
      if (sp.speciesId < VANILLA_ID_CUTOFF) {
        vanillaIdByName.set(sp.name.toLowerCase(), sp.speciesId);
      }
    }
    const formQualifier = /\s+(redux mega|redux b|redux c|redux|primal|mega|hisuian|alolan|galarian|paldean)$/i;
    // Vanilla regional-form ids encode the dex as id % 1000 (Alolan 2xxx,
    // Galarian 4xxx, Hisuian 6xxx, Paldean 8xxx); plain ids ARE the dex.
    const vanillaDex = (id: number): number => (id >= 2000 ? id % 1000 : id);
    const resolveDex = (id: number, name: string): number | null => {
      if (id < VANILLA_ID_CUTOFF) {
        return vanillaDex(id);
      }
      const stripped = name.replace(formQualifier, "").trim().toLowerCase();
      const exact = vanillaIdByName.get(stripped);
      if (exact !== undefined) {
        return vanillaDex(exact);
      }
      const words = stripped.split(/\s+/);
      for (let n = words.length; n >= 1; n--) {
        const prefix = words.slice(0, n).join(" ");
        const found = vanillaIdByName.get(prefix);
        if (found !== undefined) {
          return vanillaDex(found);
        }
      }
      // Fusions like "Ash-Greninja" / "Clemont-Chesnaught": the vanilla base
      // is the LAST hyphen-separated token.
      const lastToken = stripped.split(/[\s-]+/).pop();
      if (lastToken !== undefined) {
        const found = vanillaIdByName.get(lastToken);
        if (found !== undefined) {
          return vanillaDex(found);
        }
      }
      return null;
    };

    const species: {
      const: string;
      name: string;
      slug: string | null;
      id: number;
      dex: number | null;
      eggTier: number | null;
      cost: number;
    }[] = [];
    const missingConsts: Array<{ id: number; name: string }> = [];
    for (const key of Object.keys(costs)) {
      const id = Number(key);
      const sp = getPokemonSpecies(id);
      if (!sp) {
        continue; // dangling cost entry (unregistered species) — not selectable
      }
      const speciesConst = constById.get(id);
      if (speciesConst === undefined) {
        missingConsts.push({ id, name: sp.name });
        continue; // no stable key to edit it by — should not happen
      }
      species.push({
        const: speciesConst,
        name: sp.name,
        slug: slugByConst.get(speciesConst) ?? null,
        id,
        dex: resolveDex(id, sp.name),
        eggTier: Object.hasOwn(tiers, id) ? tiers[id] : null,
        cost: costs[id],
      });
    }
    species.sort((a, b) => a.name.localeCompare(b.name));

    // ---- all-species.json ---------------------------------------------------
    // EVERY registered species (not just starters), so the Pokedex Editor can
    // select + edit the learnset/TM/abilities of evolutions and forms too. Other
    // tabs keep the starter-only species.json above.
    const typeName = (t: PokemonType): string | null => {
      const name = PokemonType[t];
      return typeof name === "string" && name !== "UNKNOWN" ? name : null;
    };
    const speciesTypes = (sp: (typeof allSpecies)[number]): string[] => {
      const raw: PokemonType[] = [sp.type1];
      if (sp.type2 !== null && sp.type2 !== sp.type1) {
        raw.push(sp.type2);
      }
      for (const extra of sp.getExtraTypes()) {
        if (!raw.includes(extra)) {
          raw.push(extra);
        }
      }
      return raw.map(typeName).filter((name): name is string => name !== null);
    };
    const allSpeciesIndex: {
      const: string;
      name: string;
      slug: string | null;
      id: number;
      dex: number | null;
      types: string[];
      bst: number;
      baseStats: number[];
    }[] = [];
    for (const sp of allSpecies) {
      const id = sp.speciesId;
      const speciesConst = constById.get(id);
      if (speciesConst === undefined) {
        continue; // no stable key to edit it by
      }
      allSpeciesIndex.push({
        const: speciesConst,
        name: sp.name,
        slug: slugByConst.get(speciesConst) ?? null,
        id,
        dex: resolveDex(id, sp.name),
        types: speciesTypes(sp),
        // Base-stat total powers the Custom Trainers tab's BST warning (never a block).
        bst: sp.getBaseStatTotal(),
        baseStats: [...sp.baseStats],
      });
    }
    allSpeciesIndex.sort((a, b) => a.name.localeCompare(b.name));

    const indexedNewcomers = new Map(
      allSpeciesIndex
        .filter(entry => newcomerCatalog.some(newcomer => newcomer.id === entry.id))
        .map(entry => [entry.id, entry]),
    );
    expect(
      newcomerCatalog
        .filter(entry => !indexedNewcomers.has(entry.id))
        .map(entry => ({ id: entry.id, name: entry.name })),
      "registered newcomer species missing from the editor catalog",
    ).toEqual([]);
    expect(
      pitchCatalog
        .filter(entry => !allSpeciesIndex.some(species => species.id === entry.id && species.slug === entry.slug))
        .map(entry => ({ id: entry.id, slug: entry.slug })),
      "registered fakemon-pitch species missing from the editor catalog",
    ).toEqual([]);
    expect(
      newcomerCatalog
        .filter(entry => !indexedNewcomers.get(entry.id)?.slug)
        .map(entry => ({ id: entry.id, name: entry.name })),
      "registered newcomer species missing an editor sprite slug",
    ).toEqual([]);

    // Recently-added megas/partners are real forms on an existing species ID.
    // Keep them in a dedicated Custom Trainers catalog so the Pokedex editor
    // remains species-keyed while team members can select an exact formIndex.
    const speciesForms = ER_NEWCOMER_FORMS.map(def => {
      const base = getPokemonSpecies(def.baseSpecies);
      const baseConst = constById.get(def.baseSpecies);
      const formIndex = base?.forms.findIndex(form => form.formKey === def.formKey) ?? -1;
      if (!base || !baseConst || formIndex < 0) {
        return null;
      }
      return {
        const: `${baseConst}__FORM_${def.formKey.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`,
        baseConst,
        name: `${def.formName} ${base.name}`,
        aliases: [`${base.name} ${def.formName}`, `${base.name} (${def.formName})`],
        slug: def.slug,
        id: def.baseSpecies,
        formIndex,
        formKey: def.formKey,
        dex: resolveDex(def.baseSpecies, base.name),
        types: def.types.map(typeName).filter((name): name is string => name !== null),
        bst: def.stats.reduce((sum, stat) => sum + stat, 0),
        baseStats: [...def.stats],
        abilities: {
          ability1: def.actives[0],
          ability2: def.actives[1],
          hidden: def.actives[2],
          innates: [def.innates[0], def.innates[1], def.innates[2]],
        },
      };
    }).filter(entry => entry !== null);
    speciesForms.sort((a, b) => a.name.localeCompare(b.name));
    expect(speciesForms.length, "every newcomer form must resolve to a runtime form index").toBe(
      ER_NEWCOMER_FORMS.length,
    );
    expect(
      speciesForms.filter(form => !form.slug),
      "every newcomer form must expose its bespoke sprite slug",
    ).toEqual([]);
    expect(speciesForms.find(form => form.slug === "jumpluff_mega")).toMatchObject({
      name: "Mega Jumpluff",
      aliases: ["Jumpluff Mega", "Jumpluff (Mega)"],
    });

    // ---- items.json ---------------------------------------------------------
    const tierNames: ReadonlyArray<readonly [ModifierTier, string]> = [
      [ModifierTier.COMMON, "COMMON"],
      [ModifierTier.GREAT, "GREAT"],
      [ModifierTier.ULTRA, "ULTRA"],
      [ModifierTier.ROGUE, "ROGUE"],
      [ModifierTier.MASTER, "MASTER"],
    ];
    const items: { key: string; tier: string; weight: number | null; maxWeight: number | null }[] = [];
    for (const [tier, tierName] of tierNames) {
      for (const entry of modifierPool[tier] ?? []) {
        items.push({
          key: entry.modifierType.id,
          tier: tierName,
          weight: typeof entry.weight === "number" ? entry.weight : null,
          maxWeight: typeof entry.maxWeight === "number" ? entry.maxWeight : null,
        });
      }
    }

    // ---- trainers.json ------------------------------------------------------
    // pokerogue move id → enum-style NAME (the key space the editor validates
    // against): vanilla from the MoveId enum, ER customs from the move drafts.
    const moveNameById = new Map<number, string>();
    for (const [name, value] of Object.entries(MoveId)) {
      if (typeof value === "number") {
        moveNameById.set(value, name);
      }
    }
    for (const draft of ER_MOVES) {
      const pkrgId = ER_ID_MAP.moves[draft.id];
      if (pkrgId === undefined || moveNameById.has(pkrgId)) {
        continue;
      }
      const key = draft.name
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
      if (key) {
        moveNameById.set(pkrgId, key);
      }
    }

    const setsByDraftId = new Map<number, { moves: string[]; abilitySlot: number }[]>();
    for (const [draftId, erMoves, abilitySlot] of ER_FACTORY_SETS) {
      const moves = erMoves
        .map(m => ER_ID_MAP.moves[m])
        .filter((id): id is number => id !== undefined)
        .map(id => moveNameById.get(id))
        .filter((n): n is string => n !== undefined);
      const list = setsByDraftId.get(draftId) ?? [];
      list.push({ moves, abilitySlot });
      setsByDraftId.set(draftId, list);
    }
    const draftById = new Map(ER_SPECIES.map(d => [d.id, d]));
    const factorySpecies: {
      const: string;
      name: string;
      slug: string | null;
      sets: number;
      setsDetail: { moves: string[]; abilitySlot: number }[];
    }[] = [];
    for (const [draftId, setsDetail] of setsByDraftId) {
      const draft = draftById.get(draftId);
      const pkrgId = ER_ID_MAP.species[draftId];
      if (!draft || pkrgId === undefined || !getPokemonSpecies(pkrgId)) {
        continue; // unmapped/cosmetic — the game drops these sets too
      }
      factorySpecies.push({
        const: draft.speciesConst,
        name: getPokemonSpecies(pkrgId)?.name ?? draft.name,
        slug: slugByConst.get(draft.speciesConst) ?? null,
        sets: setsDetail.length,
        setsDetail,
      });
    }
    factorySpecies.sort((a, b) => a.name.localeCompare(b.name));
    const trainers = {
      frequencyDefaults: {
        elite: { trainerCadence: ER_TRAINER_CADENCE.elite, factoryTeamPct: ER_FACTORY_TEAM_CHANCE_PCT },
        hell: { trainerCadence: ER_TRAINER_CADENCE.hell, factoryTeamPct: ER_FACTORY_TEAM_CHANCE_PCT },
      },
      factorySpecies,
    };

    writeFileSync("editor/data/species.json", `${JSON.stringify(species, null, 2)}\n`, "utf8");
    writeFileSync("editor/data/all-species.json", `${JSON.stringify(allSpeciesIndex, null, 2)}\n`, "utf8");
    writeFileSync("editor/data/species-forms.json", `${JSON.stringify(speciesForms, null, 2)}\n`, "utf8");
    writeFileSync("editor/data/items.json", `${JSON.stringify(items, null, 2)}\n`, "utf8");
    writeFileSync("editor/data/trainers.json", `${JSON.stringify(trainers, null, 2)}\n`, "utf8");
    // The Game tab renders straight from the knob registry (single source of truth).
    writeFileSync(
      "editor/data/balance-knobs.json",
      `${JSON.stringify(
        ER_BALANCE_KNOBS.filter(knob => knob.editorVisible !== false),
        null,
        2,
      )}\n`,
      "utf8",
    );

    // Ability display names (vanilla + ER customs) for the Add-a-Mon autocomplete.
    const abilityNames = [
      ...new Set(allAbilities.filter(a => a && a.id > 0 && a.name && !a.name.startsWith("???")).map(a => a.name)),
    ].sort();
    writeFileSync("editor/data/abilities.json", `${JSON.stringify(abilityNames, null, 2)}\n`, "utf8");
    const abilityMechanics = allAbilities
      .filter(ability => ability && ability.id > 0 && ability.name && !ability.name.startsWith("???"))
      .map(ability => ({
        id: ability.id,
        name: ability.name,
        description: ability.description,
        mechanics: ability.attrs.map((attr, index) => {
          const chain = abilityStudioRuntimeClassChain(attr);
          const hook = mechanicHook(attr, chain);
          const semantics = describeAbilityStudioComponent(ability, attr);
          return {
            index,
            type: chain[0],
            label: semantics.label,
            summary: semantics.summary,
            scope: semantics.scope,
            sourceSpecific: semantics.sourceSpecific,
            parameters: semantics.parameters,
            trigger: hook.label,
            conditioned: attr.getCondition() !== null || ability.conditions.length > 0,
          };
        }),
      }))
      .filter(ability => ability.mechanics.length > 0)
      .sort((a, b) => a.name.localeCompare(b.name));
    writeFileSync("editor/data/ability-mechanics.json", `${JSON.stringify(abilityMechanics, null, 2)}\n`, "utf8");
    const abilityComponents = allAbilities
      .filter(ability => ability && ability.id > 0 && ability.name && !ability.name.startsWith("???"))
      .map(ability => ({
        id: ability.id,
        name: ability.name,
        description: ability.description,
        flags: {
          bypassFaint: ability.bypassFaint,
          ignorable: ability.ignorable,
          suppressable: ability.suppressable,
          copiable: ability.copiable,
          replaceable: ability.replaceable,
        },
        // A studio blueprint inherits the highest entry order of its source abilities (compile-ability-blueprint.ts);
        // the editor's Unpack reads it to refuse a change of when the ability acts on entry.
        postSummonPriority: ability.postSummonPriority,
        rules: ability.attrs.map((attr, index) => {
          const chain = abilityStudioRuntimeClassChain(attr);
          const hook = mechanicHook(attr, chain);
          const semantics = describeAbilityStudioComponent(ability, attr);
          const label = semantics.label;
          const applyOwner = abilityStudioRuntimeMethodOwner(attr, "apply");
          const canApplyOwner = abilityStudioRuntimeMethodOwner(attr, "canApply");
          const source = { abilityId: ability.id, attrIndex: index, attrType: chain[0] };
          const conditions = [
            ...ability.conditions.map((_condition, conditionIndex) => ({
              id: `ability-${ability.id}-condition-${conditionIndex + 1}`,
              label: `${ability.name} ability-wide gate${ability.conditions.length > 1 ? ` ${conditionIndex + 1}` : ""}`,
              summary: `This source ability must satisfy its ability-wide activation gate. ${ability.description}`,
              kind: "ability",
              sourceOwner: "Ability",
              required: true,
              source: { ...source, conditionIndex },
            })),
            ...(attr.getCondition() === null
              ? []
              : [
                  {
                    id: `ability-${ability.id}-${chain[0]}-${index + 1}-holder-condition`,
                    label: `Holder gate for ${label}`,
                    summary: `The holder must satisfy the configured ${label.toLowerCase()} gate from ${ability.name}. ${ability.description}`,
                    kind: "holder",
                    sourceOwner: abilityStudioRuntimeMethodOwner(attr, "getCondition"),
                    required: true,
                    source,
                  },
                ]),
            ...(canApplyOwner === "AbAttr"
              ? []
              : [
                  {
                    id: `ability-${ability.id}-${chain[0]}-${index + 1}-event-condition`,
                    label: `Trigger gate for ${label}`,
                    summary: `The source effect's ${hook.label.toLowerCase()} eligibility check must pass. ${ability.description}`,
                    kind: "event",
                    sourceOwner: canApplyOwner,
                    required: true,
                    source,
                  },
                ]),
          ];
          return {
            id: `ability-${ability.id}-${chain[0]}-${index + 1}`,
            label,
            summary: semantics.summary,
            scope: semantics.scope,
            parameters: semantics.parameters,
            source,
            hook: {
              ...hook,
              contract: hook.id,
              context: abilityStudioRuntimeHookContext(hook.id),
              effectContext: abilityStudioRuntimeEffectHookContext(hook.id),
              source,
            },
            conditions,
            effects: [
              {
                id: `ability-${ability.id}-${chain[0]}-${index + 1}-effect`,
                label,
                summary: semantics.summary,
                scope: semantics.scope,
                sourceSpecific: semantics.sourceSpecific,
                parameters: semantics.parameters,
                kind: applyOwner === "AbAttr" ? "capability" : "effect",
                sourceOwner: applyOwner,
                source,
              },
            ],
          };
        }),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const componentAbility of abilityComponents) {
      const sourceAbility = allAbilities[componentAbility.id];
      for (const rule of componentAbility.rules) {
        const sourceAttr = sourceAbility.attrs[rule.source.attrIndex];
        const compiledAttr = compileAbilityStudioRuntimeComponentRule(
          {
            key: rule.id,
            hook: rule.source,
            chance: 100,
            conditions: rule.conditions.map(condition => ({
              ...condition.source,
              kind: componentConditionKind(condition.kind),
            })),
            effects: [rule.source],
          },
          id => allAbilities[id],
        );
        expect(compiledAttr.constructor.name, `${componentAbility.name}: ${rule.label}`).toBe(
          sourceAttr.constructor.name,
        );
        expect(abilityStudioRuntimeConfiguration(compiledAttr), `${componentAbility.name}: ${rule.label}`).toEqual(
          abilityStudioRuntimeConfiguration(sourceAttr),
        );
      }
    }
    const generatedRules = abilityComponents.flatMap(ability => ability.rules);
    expect(
      generatedRules.filter(
        rule =>
          rule.scope === "package" && ABILITY_STUDIO_DIRECT_SOURCE_ABILITY_IDS.has(rule.source.abilityId as AbilityId),
      ),
    ).toHaveLength(ABILITY_STUDIO_DIRECT_SOURCE_ABILITY_IDS.size);
    expect(
      generatedRules.filter(
        rule =>
          !rule.summary
          || !rule.scope
          || !Array.isArray(rule.parameters)
          || rule.hook.contract !== rule.hook.id
          || !Array.isArray(rule.hook.context)
          || !Array.isArray(rule.hook.effectContext)
          || rule.conditions.some(condition => !condition.summary)
          || rule.effects.some(effect => !effect.summary),
      ),
    ).toEqual([]);
    expect(
      generatedRules.filter(
        rule =>
          rule.label.includes("linked runtime behavior")
          || rule.conditions.some(condition => /requirements|battle-event requirements/.test(condition.label)),
      ),
    ).toEqual([]);
    // Named-but-inert stub abilities (Gigatriage) have no rules by design.
    expect(
      abilityComponents
        .filter(ability => ability.rules.length === 0 && !ER_UNIMPLEMENTED_STUB_ABILITY_IDS.includes(ability.id))
        .map(ability => ability.name),
    ).toEqual([
      "Bad Company",
      "Cheek Pouch",
    ]);
    writeFileSync("editor/data/ability-components.json", `${JSON.stringify(abilityComponents)}\n`, "utf8");

    // ---- vocabulary.json / blocks.json / instances.json (spec section 5, catalog generator) -------------
    // Only SERIALISES the hand-written declarations and bindings. Classes without a declaration are
    // REPORTED here, never an error: the 18 batches are still declaring them (the ratchet lives in L0).
    const catalog = writeCatalog();
    // eslint-disable-next-line no-console
    console.log(describeCatalog(catalog));
    expect(catalog.blocks.blocks.length).toBe(declRegistry.all().length);

    // ---- item-vocabulary.json / item-catalog.json (Item Studio pure vocabulary + 72 decomposed items) --
    const itemVocab = exportItemVocabulary();
    const itemCatalog = buildDecomposedItemCatalog();
    const itemValidationErrors: string[] = [];
    for (const entry of itemCatalog) {
      for (const issue of validateCustomItemBlueprint(entry.blueprint)) {
        itemValidationErrors.push(`${entry.id}: ${issue.path} — ${issue.message}`);
      }
      if (Array.isArray(entry.blueprint.composition) && entry.blueprint.composition.length > 0) {
        const compIssues = validateComposition(entry.blueprint.composition);
        for (const ci of compIssues) {
          itemValidationErrors.push(`${entry.id} composition: ${ci}`);
        }
      }
    }
    expect(itemValidationErrors, `decomposed item catalog errors: ${itemValidationErrors.join("; ")}`).toEqual([]);
    const itemVocabJson = `${JSON.stringify(itemVocab, null, 2)}\n`;
    const itemCatalogJson = `${JSON.stringify({ version: 1, hash: itemVocab.hash, items: itemCatalog }, null, 2)}\n`;
    writeFileSync("editor/data/item-vocabulary.json", itemVocabJson, "utf8");
    writeFileSync("workers/er-ability-ai/container/item-vocabulary.json", itemVocabJson, "utf8");
    writeFileSync("editor/data/item-catalog.json", itemCatalogJson, "utf8");
    writeFileSync("workers/er-ability-ai/container/item-catalog.json", itemCatalogJson, "utf8");
    expect(itemCatalog.length).toBeGreaterThanOrEqual(65);

    // ---- move-vocabulary.json / move-mechanics.json (Move Studio v1 — all 1,100+ moves deconstructed) --
    const moveVocab = exportMoveVocabulary();
    const moveCatalog = deconstructAllMoves();
    // eslint-disable-next-line no-console
    console.log(
      `[move-studio] deconstructed ${moveCatalog.stats.totalMoves} moves (${moveCatalog.stats.totalAttrs} attrs: ${moveCatalog.stats.tier1MappedAttrs} Tier-1 blocks, ${moveCatalog.stats.tier2OnlyAttrs} Tier-2 borrowable across ${moveCatalog.stats.distinctAttrClasses} classes)`,
    );
    expect(moveCatalog.stats.totalMoves).toBeGreaterThanOrEqual(1050);
    expect(moveVocab.blocks.length).toBeGreaterThanOrEqual(55);
    const moveVocabJson = `${JSON.stringify(moveVocab, null, 2)}\n`;
    writeFileSync("editor/data/move-vocabulary.json", moveVocabJson, "utf8");
    writeFileSync("workers/er-ability-ai/container/move-vocabulary.json", moveVocabJson, "utf8");
    writeFileSync("editor/data/move-mechanics.json", `${JSON.stringify(moveCatalog)}\n`, "utf8");
    // Exclude un-animated Gen-7 Z-move placeholder slots (622..658) so the AI always picks real VFX assets.
    const moveAnimCatalog = {
      version: 1,
      hash: moveVocab.hash,
      moves: moveCatalog.moves
        .filter(m => !(m.id >= 622 && m.id <= 658) && m.name !== "return.name")
        .map(m => ({
          id: m.id,
          name: m.name,
          type: m.type,
          category: m.category,
          power: m.power,
          isEr: m.id >= 2000,
        })),
    };
    writeFileSync(
      "workers/er-ability-ai/container/move-anim-catalog.json",
      `${JSON.stringify(moveAnimCatalog)}\n`,
      "utf8",
    );
    // Export Layer-2 Tier-2 signature borrowable donor attrs so the AI can reuse any vanilla/ER move's unique attr!
    const borrowEntries: Array<{
      moveId: number;
      moveName: string;
      attrIndex: number;
      isCharge: boolean;
      label: string;
    }> = [];
    for (const m of moveCatalog.moves) {
      for (const a of m.rawAttrs || []) {
        if (a.mappedBlock || !a.label || /no effect/i.test(a.label)) {
          continue;
        }
        borrowEntries.push({
          moveId: m.id,
          moveName: m.name,
          attrIndex: a.index,
          isCharge: Boolean(a.isCharge),
          label: a.label,
        });
      }
    }
    writeFileSync(
      "workers/er-ability-ai/container/move-borrow-catalog.json",
      `${JSON.stringify({ version: 1, hash: moveVocab.hash, entries: borrowEntries })}\n`,
      "utf8",
    );

    // ---- encounter-ai-catalog.json (compact Mystery Encounter AI Forger catalog) --
    const baseEncCatalog = JSON.parse(readFileSync("editor/data/encounter-catalog.json", "utf8")) as Record<
      string,
      unknown
    >;
    const rawBgm = JSON.parse(readFileSync("editor/data/bgm.json", "utf8")) as Array<{ key: string; battle?: boolean }>;
    const rawTrainerClasses = JSON.parse(readFileSync("editor/data/trainer-classes.json", "utf8")) as Array<{
      name: string;
    }>;
    const encAiCatalog = {
      version: 1,
      biomes: baseEncCatalog.biomes ?? [],
      weathers: baseEncCatalog.weathers ?? [],
      terrains: baseEncCatalog.terrains ?? [],
      timesOfDay: baseEncCatalog.timesOfDay ?? [],
      natures: baseEncCatalog.natures ?? [],
      statuses: baseEncCatalog.statuses ?? [],
      types: baseEncCatalog.types ?? [],
      arenaTags: baseEncCatalog.arenaTags ?? [],
      moveGroups: baseEncCatalog.moveGroups ?? [],
      builtInEncounters: baseEncCatalog.builtInEncounters ?? [],
      species: allSpeciesIndex.map(sp => ({ id: sp.id, name: sp.name })),
      items: items.map(it => ({ key: it.key, name: it.name, tier: it.tier })),
      trainerClasses: rawTrainerClasses.map((tc, idx) => ({ id: idx, name: tc.name })),
      customTrainers: getErCustomTrainers().map(ct => ({ key: ct.key, name: ct.name })),
      bgm: rawBgm.map(b => b.key),
    };
    writeFileSync(
      "workers/er-ability-ai/container/encounter-ai-catalog.json",
      `${JSON.stringify(encAiCatalog)}\n`,
      "utf8",
    );

    // ---- biome-catalog.json (Biome & World Studio Phase 1 live vanilla baseline) --
    {
      const humanize = (k: string) =>
        k
          .replace(/^ER_/, "")
          .split("_")
          .filter(Boolean)
          .map(w => w.charAt(0) + w.slice(1).toLowerCase())
          .join(" ");

      const indoorSet = new Set<number>([
        BiomeId.SEABED,
        BiomeId.CAVE,
        BiomeId.ICE_CAVE,
        BiomeId.POWER_PLANT,
        BiomeId.DOJO,
        BiomeId.FACTORY,
        BiomeId.ABYSS,
        BiomeId.FAIRY_CAVE,
        BiomeId.TEMPLE,
        BiomeId.LABORATORY,
      ]);

      const linksByBiome = new Map<number, readonly (number | readonly [number, number])[]>();
      for (const id of STOCK_BIOME_IDS) {
        const b = allBiomes.get(id as BiomeId);
        if (b) {
          linksByBiome.set(id, b.biomeLinks as readonly (number | readonly [number, number])[]);
        }
      }
      const depthRes = computeBiomeDepths(linksByBiome, { allBiomeIds: STOCK_BIOME_IDS });

      const biomeEntries = STOCK_BIOME_IDS.map(id => {
        const bid = id as BiomeId;
        const b = allBiomes.get(bid)!;
        const key = STOCK_BIOME_KEY_BY_ID[id];
        const bgKey = key.toLowerCase();
        const isOutside = !indoorSet.has(id);
        const dayTint: [number, number, number] = id === BiomeId.ABYSS ? [64, 64, 64] : [128, 128, 128];
        const duskTint: [number, number, number] = isOutside ? [113, 88, 101] : [0, 0, 0];
        const nightTint: [number, number, number] =
          id === BiomeId.ABYSS || id === BiomeId.SPACE || id === BiomeId.END
            ? dayTint
            : isOutside
              ? [48, 48, 98]
              : [64, 64, 64];
        const bgmKey = b.bgm ?? bgKey;
        const scenes = getErBiomeBackgroundSets(bid).map(s => ({
          day: s.day,
          dusk: s.dusk ?? null,
          night: s.night ?? null,
          ignoreTimeTint: Boolean(s.ignoreTimeTint),
        }));
        if (scenes.length === 0) {
          scenes.push({ day: `${bgKey}_bg`, dusk: null, night: null, ignoreTimeTint: false });
        }
        return {
          id,
          key,
          name: humanize(key),
          bgKey,
          scenes,
          isOutside,
          timeLock: id === BiomeId.ABYSS ? "NIGHT" : null,
          hasProps: getBiomeHasProps(bid),
          tints: { day: dayTint, dusk: duskTint, night: nightTint },
          bgm: bgmKey,
          bgmLoopPoint: getBiomeBgmLoopPoint(bgmKey),
          biomeLinks: b.biomeLinks,
          vanillaDepth: depthRes.depths[id] ?? null,
          vanillaTrace: depthRes.traces[id] ?? null,
          pokemonPool: b.pokemonPool,
          trainerPool: b.trainerPool,
          trainerChance: b.trainerChance,
          weatherPool: b.weatherPool,
          terrainPool: b.terrainPool,
          rules: getErBiomeRule(bid) ?? {},
          economy: ER_BIOME_ECONOMY[bid] ?? { cheap: [], dear: [], signature: [], priceMod: 1 },
          encounters: getErBiomeEncounter(bid) ?? {},
          itemFlavor: getErBiomeItemFlavor(bid) ?? null,
          effectLines: getErBiomeEffectLines(bid),
        };
      });

      const trainerNames: Record<number, string> = {};
      for (const [k, v] of Object.entries(TrainerType)) {
        if (typeof v === "number") {
          trainerNames[v] = humanize(k);
        }
      }

      const weathers = Object.entries(WeatherType)
        .filter(([, v]) => typeof v === "number")
        .map(([k, v]) => ({ id: v as number, key: k, name: humanize(k) }));

      const terrains = Object.entries(TerrainType)
        .filter(([, v]) => typeof v === "number")
        .map(([k, v]) => ({ id: v as number, key: k, name: humanize(k) }));

      const pokemonTypes = Object.entries(PokemonType)
        .filter(([, v]) => typeof v === "number" && (v as number) >= 0 && (v as number) < 18)
        .map(([k, v]) => ({ id: v as number, key: k, name: humanize(k) }));

      const poolTiers = Object.entries(BiomePoolTier)
        .filter(([, v]) => typeof v === "number")
        .map(([k, v]) => ({ id: v as number, key: k, name: humanize(k) }));

      const timesOfDay = Object.entries(TimeOfDay)
        .filter(([, v]) => typeof v === "number")
        .map(([k, v]) => ({ id: v as number, key: k, name: humanize(k) }));

      const pacing = getPacingContract();
      const biomeCatalog = {
        version: 1,
        biomes: biomeEntries,
        worldRules: {
          routing: {
            extraNodeChance: 50,
            maxExtraNodes: 3,
            baseVisibleNodes: 2,
            noLoopbackWindow: 2,
            maxMapUpgradeTier: 3,
            activeModes: "Classic (non-Daily, non-Random-Biome)",
            revealSources: [
              { label: "Map Upgrade Tiers (+1 node per tier, max +3)", kind: "item", target: "MAP" },
              { label: "Cartographer's Lens Relic (+1 extra route)", kind: "item", target: "ER_CARTOGRAPHERS_LENS" },
              { label: "BiomeRevealBonus Abilities", kind: "ability", target: "BiomeRevealBonus" },
              { label: "Item Studio Custom Extra-Route Items", kind: "item-studio", target: "custom-items" },
            ],
          },
          structure: {
            lengthMin: 7,
            lengthMax: 25,
            crossroadsInterval: 5,
            lateGameMargin: pacing.lateGameMargin,
          },
          notoriety: {
            freeWaves: 10,
            rampWaves: 10,
            maxBstBonus: 100,
            maxLevelBonus: 10,
          },
          pacing: {
            finalWave: pacing.finalWave,
            lateGameMargin: pacing.lateGameMargin,
            finaleRoutingStartWave: pacing.finaleRoutingStartWave,
            endEntryWave: {
              classic: pacing.endEntryWave("classic"),
              sprint: pacing.endEntryWave("sprint"),
            },
          },
          landmarks: [
            {
              key: "OBSERVATORY",
              name: "Observatory",
              icon: "🔭",
              summary: "Charts the entire onward area, revealing every hidden rolled route node.",
            },
            {
              key: "ECHO_CHAMBER",
              name: "Echo Chamber",
              icon: "🔊",
              summary: "Resonates with recent battles, offering a strategic encounter echo.",
            },
            {
              key: "INFORMANT",
              name: "Informant",
              icon: "🕵️",
              summary: "Reveals a special blue landmark route destination on the next biome transition.",
            },
            {
              key: "STORM",
              name: "Wandering Storm",
              icon: "🌩️",
              summary: "Carries active weather forward into the next biome you travel to.",
            },
            {
              key: "ULTRA_WORMHOLE",
              name: "Ultra Wormhole",
              icon: "🌀",
              summary: "Flings the run to ANY non-Town, non-End biome across the entire World Atlas.",
            },
            {
              key: "TREASURE_FRAGMENTS",
              name: "Treasure-Map Fragments",
              icon: "🗺️",
              summary: "Collect 3 map fragments across visits to unlock a guaranteed high-value reward node.",
            },
          ],
        },
        shop: {
          categories: [...WORLD_SHOP_CATEGORIES],
          categoryPools: ER_SHOP_CATEGORY_POOL,
          tierFactor: ER_SHOP_TIER_FACTOR,
          explicitItemTier: ER_SHOP_EXPLICIT_ITEM_TIER,
          categoryDefaultTier: ER_SHOP_CATEGORY_DEFAULT_TIER,
        },
        weathers,
        terrains,
        pokemonTypes,
        poolTiers,
        timesOfDay,
        trainerNames,
      };
      writeFileSync("editor/data/biome-catalog.json", `${JSON.stringify(biomeCatalog)}\n`, "utf8");
      const biomeAiCatalog = {
        version: 1,
        biomes: biomeEntries.map(b => ({
          id: b.id,
          key: b.key,
          name: b.name,
          biomeLinks: b.biomeLinks,
          vanillaDepth: b.vanillaDepth,
          trainerChance: b.trainerChance,
          weatherPool: b.weatherPool,
          terrainPool: b.terrainPool,
          rules: b.rules,
          economy: b.economy,
          encounters: b.encounters,
          itemFlavor: b.itemFlavor,
          bgm: b.bgm,
        })),
        shopCategories: biomeCatalog.shop.categories,
        shopCategoryPools: biomeCatalog.shop.categoryPools,
        weathers,
        terrains,
        pokemonTypes,
        trainerNames,
      };
      writeFileSync(
        "workers/er-ability-ai/container/biome-ai-catalog.json",
        `${JSON.stringify(biomeAiCatalog)}\n`,
        "utf8",
      );
    }

    // ---- Mode & Run Timeline Studio: catalogs + the pure core bundled for the editor and the AI container --
    {
      const catalogs = buildTimelineCatalogs();
      writeFileSync(TIMELINE_CATALOG_FILES.editor, `${JSON.stringify(catalogs.editor)}\n`, "utf8");
      writeFileSync(TIMELINE_CATALOG_FILES.container, `${JSON.stringify(catalogs.container)}\n`, "utf8");
      writeFileSync(TIMELINE_BUNDLE_FILES.editor, bundleTimelineCore("iife"), "utf8");
      writeFileSync(TIMELINE_BUNDLE_FILES.container, bundleTimelineCore("esm"), "utf8");
    }

    // Sanity: the roster covers every starter-cost entry that is a real species,
    // includes vanilla + ER customs, and lost nobody to a missing const key.
    expect(missingConsts, `starter species missing stable editor constants: ${JSON.stringify(missingConsts)}`).toEqual(
      [],
    );
    // 570 vanilla starters (incl. Pikachu, which the old egg-move-key roster
    // dropped) + the ER customs the init passes leave in the grid.
    expect(species.filter(s => s.id < VANILLA_ID_CUTOFF).length).toBeGreaterThanOrEqual(569);
    expect(species.filter(s => s.id >= VANILLA_ID_CUTOFF).length).toBeGreaterThan(100);
    expect(items.length).toBeGreaterThan(50);
    expect(factorySpecies.length).toBeGreaterThan(100);
    expect(abilityMechanics.length).toBeGreaterThan(800);
    expect(abilityMechanics.reduce((total, ability) => total + ability.mechanics.length, 0)).toBeGreaterThan(1_000);
    expect(abilityComponents.length).toBeGreaterThanOrEqual(abilityMechanics.length);
    expect(abilityComponents.reduce((total, ability) => total + ability.rules.length, 0)).toBe(
      abilityMechanics.reduce((total, ability) => total + ability.mechanics.length, 0),
    );
    // eslint-disable-next-line no-console
    console.log(
      `WROTE editor data: ${species.length} species (${species.filter(s => s.slug).length} with sprites), ${items.length} pool items, ${factorySpecies.length} factory species`,
    );
  });
});
