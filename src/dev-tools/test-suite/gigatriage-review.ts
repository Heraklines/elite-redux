/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Gigatriage review scenarios: one title-menu Dev Scenario per Fakemon line
// (plus a shiny variant), and a "spawn any" scenario that exposes
// window.__erGigaSpawn(speciesIdOrName, { form, shiny, variant, enemy }).
//
// Leaf module on purpose: scenarios.ts spreads GIGATRIAGE_REVIEW_SCENARIOS into DEV_SCENARIOS,
// so this file must not import scenarios.ts at runtime (import cycle). scenarios.ts hands over its
// private helpers once through bindGigatriageHelpers() before the spread.
// =============================================================================

import { globalScene } from "#app/global-scene";
import Overrides from "#app/overrides";
import { allSpecies } from "#data/data-lists";
import "#data/elite-redux/er-newcomer-forms"; // registers the locked forms
import { isErLockedForm } from "#data/elite-redux/er-locked-species";
import { setErDifficulty } from "#data/elite-redux/er-run-difficulty";
import { setErRunPacing } from "#data/elite-redux/er-run-pacing";
import { setErColosseumBattleActive } from "#data/elite-redux/er-trainer-runtime-hook";
import { BattleType } from "#enums/battle-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { EnemyPokemon } from "#field/pokemon";
import type { Variant } from "#sprites/variant";
import type { Starter } from "#types/save-data";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { GIGATRIAGE_REVIEW_LINES, type GigatriageReviewLine } from "./gigatriage-review-lines";
import type { DevOverrideSet, DevScenario } from "./scenarios";

/** The slice of scenarios.ts this file needs (injected, see header). */
export interface GigatriageHelpers {
  makeStarter(
    speciesId: SpeciesId,
    opts?: { formIndex?: number; shiny?: boolean; variant?: Variant; moveset?: MoveId[] },
  ): Starter;
  resetDevOverrides(): void;
  setOverrides(partial: DevOverrideSet): void;
}

let helpers: GigatriageHelpers | undefined;

export function bindGigatriageHelpers(bound: GigatriageHelpers): void {
  helpers = bound;
}

function h(): GigatriageHelpers {
  if (!helpers) {
    throw new Error("gigatriage-review: bindGigatriageHelpers() was not called (scenarios.ts must import it first)");
  }
  return helpers;
}

const MAX_PARTY = 6;
const REVIEW_LEVEL = 100;
// Not 145: that is the fixed Rival 5 battle, which replaced the wild review foe.
const REVIEW_WAVE = 141;
export const GIGATRIAGE_LABEL_PREFIX = "Gigatriage: ";

const asSpecies = (id: number): SpeciesId => id as unknown as SpeciesId;

/** Index of the form with this key; throws instead of falling back to the base form, so a bad review line shows up. */
function requireFormIndex(speciesId: SpeciesId, formKey: string): number {
  const species = getPokemonSpecies(speciesId);
  const idx = species.forms.findIndex(f => f.formKey === formKey);
  if (idx < 0) {
    throw new Error(`Gigatriage review: ${species.name} has no form '${formKey}'`);
  }
  return idx;
}

function lineMembers(line: GigatriageReviewLine) {
  return line.members.slice(0, MAX_PARTY);
}

/** The line label, plus "(locked)" when any member is locked (dev spawn only). */
export function gigatriageLineLabel(line: GigatriageReviewLine): string {
  return lineMembers(line).some(m => isErLockedForm(m.speciesId, m.formKey ?? ""))
    ? `${line.label} (locked)`
    : line.label;
}

function baseBattleOverrides(): DevOverrideSet {
  return {
    STARTING_WAVE_OVERRIDE: REVIEW_WAVE,
    STARTING_LEVEL_OVERRIDE: REVIEW_LEVEL,
    BATTLE_STYLE_OVERRIDE: "single",
    BATTLE_TYPE_OVERRIDE: BattleType.WILD,
    DISABLE_STANDARD_TRAINERS_OVERRIDE: true,
    ENEMY_LEVEL_OVERRIDE: REVIEW_LEVEL,
    ENEMY_MOVESET_OVERRIDE: [MoveId.SPLASH],
  };
}

function startReviewRun(): void {
  h().resetDevOverrides();
  setErRunPacing("normal");
  setErDifficulty("youngster");
}

export function gigatriageLineScenario(line: GigatriageReviewLine, shiny: boolean): DevScenario {
  const members = lineMembers(line);
  const names = members.map(m => m.name).join(", ");
  const foe = members[0];
  const lineLabel = gigatriageLineLabel(line);
  return {
    label: `${GIGATRIAGE_LABEL_PREFIX}${lineLabel}${shiny ? " (shiny)" : ""}`,
    description:
      `Gigatriage review: ${lineLabel}${shiny ? ", shiny" : ""}.\n`
      + `PLAYER (back sprites, level ${REVIEW_LEVEL}): ${names}${shiny ? " (shiny tiers 1, 2, 3 repeating)" : ""}.\n`
      + `FOE (front sprite): ${foe.name}${shiny ? ", shiny" : ""}, uses Splash.\n`
      + "DO: look at both sprites, open Check Team for the summary, typings, moves and abilities.\n"
      + "EXPECT: nothing cropped, no flat background, no missing sprite.",
    startingLevels: members.map(() => REVIEW_LEVEL),
    bypassEncounterPersistence: true,
    repeatable: true,
    setup: () => {
      startReviewRun();
      const foeId = asSpecies(foe.speciesId);
      h().setOverrides({
        ...baseBattleOverrides(),
        ENEMY_SPECIES_OVERRIDE: foeId,
        ENEMY_FORM_OVERRIDES: foe.formKey ? { [foeId]: requireFormIndex(foeId, foe.formKey) } : {},
        ...(shiny ? { ENEMY_SHINY_OVERRIDE: true, ENEMY_VARIANT_OVERRIDE: 0 as Variant } : {}),
      });
      return members.map((m, i) => {
        const id = asSpecies(m.speciesId);
        return h().makeStarter(id, {
          formIndex: m.formKey ? requireFormIndex(id, m.formKey) : 0,
          ...(shiny ? { shiny: true, variant: (i % 3) as Variant } : {}),
        });
      });
    },
    // A wild foe never keeps a battle-only form (mega/primal) through addEnemyPokemon; re-spawn it.
    onBattleStart: () => {
      registerGigaSpawn();
      if (foe.formKey) {
        gigaSpawn(foe.speciesId, { form: foe.formKey, enemy: true, shiny, variant: 0 }).catch(e =>
          console.error("Gigatriage review: foe re-spawn failed", e),
        );
      }
    },
  };
}

export interface GigaSpawnOptions {
  /** Form key ("mega") or form index. Default: base form. */
  form?: string | number;
  shiny?: boolean;
  /** Shiny tier 0, 1, 2 (= tier 1, 2, 3 sprites). */
  variant?: Variant;
  /** Replace the enemy field mon instead of the player's lead. */
  enemy?: boolean;
  /** Party index to replace; use a field slot (0 or 1). Default 0. */
  index?: number;
}

function resolveSpecies(ref: number | string) {
  if (typeof ref === "number") {
    return getPokemonSpecies(asSpecies(ref));
  }
  const key = ref.trim();
  if (/^\d+$/.test(key)) {
    return getPokemonSpecies(asSpecies(Number(key)));
  }
  const enumVal = (SpeciesId as unknown as Record<string, number>)[key.toUpperCase()];
  if (typeof enumVal === "number") {
    return getPokemonSpecies(asSpecies(enumVal));
  }
  const byName = allSpecies.find(s => s.name?.toLowerCase() === key.toLowerCase());
  if (!byName) {
    throw new Error(`__erGigaSpawn: could not resolve "${ref}"`);
  }
  return byName;
}

/**
 * Replace the player's lead (or `index`) or the enemy field mon with another species/form/shiny tier.
 * Resolves once the new sprite is on the field.
 */
export async function gigaSpawn(ref: number | string, opts: GigaSpawnOptions = {}): Promise<void> {
  const species = resolveSpecies(ref);
  const formIndex =
    typeof opts.form === "number" ? opts.form : opts.form ? requireFormIndex(species.speciesId, opts.form) : 0;
  const shiny = !!opts.shiny;
  const variant = (opts.variant ?? 0) as Variant;
  const party = opts.enemy ? globalScene.currentBattle.enemyParty : globalScene.getPlayerParty();
  const index = opts.index ?? 0;
  const old = party[index];
  if (!old) {
    throw new Error(`__erGigaSpawn: no Pokemon at index ${index} (no battle running, or the index is out of range)`);
  }

  let mon: EnemyPokemon | ReturnType<typeof globalScene.addPlayerPokemon>;
  if (opts.enemy) {
    // Construct directly: addEnemyPokemon applies the scenario's species override and resets wild mega forms.
    const prevForms = Overrides.ENEMY_FORM_OVERRIDES;
    Overrides.ENEMY_FORM_OVERRIDES = formIndex ? { [species.speciesId]: formIndex } : {};
    // The wave BST cap would devolve or swap a strong foe; review wants exactly what was asked for.
    const prevColosseum = setErColosseumBattleActive(true);
    try {
      mon = new EnemyPokemon(species, old.level, 0, false, true);
    } finally {
      setErColosseumBattleActive(prevColosseum);
      Overrides.ENEMY_FORM_OVERRIDES = prevForms;
    }
    mon.init();
  } else {
    mon = globalScene.addPlayerPokemon(species, old.level, undefined, formIndex);
  }
  // Set last: SHINY_OVERRIDE / ENEMY_SHINY_OVERRIDE would otherwise win inside the constructors.
  mon.shiny = shiny;
  mon.variant = variant;
  await mon.loadAssets();

  const position = old.fieldPosition;
  old.leaveField(true, true, true);
  party[index] = mon as never;
  mon.setFieldPosition(position, 0);
  globalScene.add.existing(mon);
  globalScene.field.add(mon);
  if (opts.enemy) {
    const player = globalScene.getPlayerPokemon();
    if (player?.isOnField()) {
      globalScene.field.moveBelow(mon, player);
    }
  }
  globalScene.updateModifiers(!opts.enemy);
  globalScene.updateFieldScale();
  mon.showInfo();
  mon.playAnim();
  mon.setVisible(true);
  mon.setAlpha(1);
  mon.getSprite().setVisible(true);
  mon.setScale(mon.getSpriteScale());
  mon.fieldSetup();
}

function registerGigaSpawn(): void {
  (window as unknown as { __erGigaSpawn?: typeof gigaSpawn }).__erGigaSpawn = gigaSpawn;
}

const SPAWN_ANY_SCENARIO: DevScenario = {
  label: `${GIGATRIAGE_LABEL_PREFIX}spawn any`,
  description:
    "Pikachu vs Magikarp. Open the browser console and call\n"
    + "__erGigaSpawn(speciesIdOrName, { form: 'mega', shiny: true, variant: 0|1|2, enemy: true|false }).\n"
    + "It replaces the player's lead (default) or the enemy with that species. Call it as often as needed.",
  startingLevels: [REVIEW_LEVEL],
  bypassEncounterPersistence: true,
  repeatable: true,
  setup: () => {
    startReviewRun();
    h().setOverrides({ ...baseBattleOverrides(), ENEMY_SPECIES_OVERRIDE: SpeciesId.MAGIKARP });
    return [h().makeStarter(SpeciesId.PIKACHU)];
  },
  onBattleStart: registerGigaSpawn,
};

export const GIGATRIAGE_REVIEW_SCENARIOS: DevScenario[] = [
  ...GIGATRIAGE_REVIEW_LINES.flatMap(line => [gigatriageLineScenario(line, false), gigatriageLineScenario(line, true)]),
  SPAWN_ANY_SCENARIO,
];

/** Labels to add to the title-menu list (scenarios.ts DEV_MENU_SCENARIO_LABELS). */
export const GIGATRIAGE_REVIEW_LABELS: string[] = GIGATRIAGE_REVIEW_SCENARIOS.map(s => s.label);
