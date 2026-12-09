/**
 * Mystery Encounter Studio v1 — Requirements Compiler.
 *
 * Maps declarative JSON RequirementGroups into real PokeRogue
 * `EncounterSceneRequirement` and `EncounterPokemonRequirement` instances.
 */

import { globalScene } from "#app/global-scene";
import type { AbilityId } from "#enums/ability-id";
import type { MoveId } from "#enums/move-id";
import type { MysteryEncounterType } from "#enums/mystery-encounter-type";
import type { Nature } from "#enums/nature";
import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import type { StatusEffect } from "#enums/status-effect";
import type { TimeOfDay } from "#enums/time-of-day";
import type { WeatherType } from "#enums/weather-type";
import type { PlayerPokemon } from "#field/pokemon";
import { CanLearnMoveRequirement } from "#mystery-encounters/can-learn-move-requirement";
import {
  AbilityRequirement,
  CombinationPokemonRequirement,
  CombinationSceneRequirement,
  type EncounterPokemonRequirement,
  EncounterSceneRequirement,
  FriendshipRequirement,
  HealthRatioRequirement,
  HeldItemRequirement,
  LevelRequirement,
  MoneyRequirement,
  MoveRequirement,
  NatureRequirement,
  PartySizeRequirement,
  PersistentModifierRequirement,
  PreviousEncounterRequirement,
  SpeciesRequirement,
  StatusEffectRequirement,
  TimeOfDayRequirement,
  TypeRequirement,
  WaveModulusRequirement,
  WaveRangeRequirement,
  WeatherRequirement,
  WeightRequirement,
} from "#mystery-encounters/mystery-encounter-requirements";
import {
  CHARMING_MOVES,
  DANCING_MOVES,
  DISTRACTION_MOVES,
  EXTORTION_ABILITIES,
  EXTORTION_MOVES,
  FIRE_RESISTANT_ABILITIES,
  PROTECTING_MOVES,
  STEALING_MOVES,
} from "#mystery-encounters/requirement-groups";
import type {
  MoveGroupKey,
  PartyRequirementLeaf,
  RequirementGroup,
  RequirementLeaf,
  SceneRequirementLeaf,
} from "./encounter-blueprint";

/** Scene requirement that reads a dynamic numeric variable rolled in `onInit`. */
class VarMoneyRequirement extends EncounterSceneRequirement {
  private readonly varRef: string;
  private readonly fallbackAmount: number;

  constructor(varRef: string, fallbackAmount = 0) {
    super();
    this.varRef = varRef;
    this.fallbackAmount = fallbackAmount;
  }

  override meetsRequirement(): boolean {
    const vars = globalScene.currentBattle?.mysteryEncounter?.misc?.vars as Record<string, unknown> | undefined;
    const raw = vars?.[this.varRef];
    const needed = typeof raw === "number" && Number.isFinite(raw) ? raw : this.fallbackAmount;
    return globalScene.money >= needed;
  }

  override getDialogueToken(): [string, string] {
    const vars = globalScene.currentBattle?.mysteryEncounter?.misc?.vars as Record<string, unknown> | undefined;
    const raw = vars?.[this.varRef];
    const needed = typeof raw === "number" && Number.isFinite(raw) ? raw : this.fallbackAmount;
    return [this.varRef, needed.toLocaleString()];
  }
}

/** Adapts a Party requirement to act inside a scene requirement check (e.g. mixed OR groups). */
class PartyAsSceneRequirement extends EncounterSceneRequirement {
  private readonly partyReq: EncounterPokemonRequirement;

  constructor(partyReq: EncounterPokemonRequirement) {
    super();
    this.partyReq = partyReq;
  }

  override meetsRequirement(): boolean {
    return this.partyReq.meetsRequirement();
  }

  override getDialogueToken(): [string, string] {
    return this.partyReq.getDialogueToken();
  }
}

function normalizeModifierKey(key: string): string {
  if (key.startsWith("custom:")) {
    return `ER_CUSTOM_${key
      .slice(7)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")}`;
  }
  return key;
}

function compileMoveGroup(group: MoveGroupKey, minCount: number, invert: boolean): EncounterPokemonRequirement {
  switch (group) {
    case "STEALING_MOVES":
      return new MoveRequirement(STEALING_MOVES as MoveId[], true, minCount, invert);
    case "CHARMING_MOVES":
      return new MoveRequirement(CHARMING_MOVES as MoveId[], true, minCount, invert);
    case "DANCING_MOVES":
      return new MoveRequirement(DANCING_MOVES as MoveId[], true, minCount, invert);
    case "DISTRACTION_MOVES":
      return new MoveRequirement(DISTRACTION_MOVES as MoveId[], true, minCount, invert);
    case "PROTECTING_MOVES":
      return new MoveRequirement(PROTECTING_MOVES as MoveId[], true, minCount, invert);
    case "EXTORTION_MOVES":
      return new MoveRequirement(EXTORTION_MOVES as MoveId[], true, minCount, invert);
    case "EXTORTION_ABILITIES":
      return new AbilityRequirement(EXTORTION_ABILITIES as AbilityId[], true, minCount, invert);
    case "FIRE_RESISTANT_ABILITIES":
      return new AbilityRequirement(FIRE_RESISTANT_ABILITIES as AbilityId[], true, minCount, invert);
  }
}

/** Scene requirement restricting spawn to an explicit allowlist of wave numbers. */
export class ExactWaveRequirement extends EncounterSceneRequirement {
  private readonly waves: ReadonlySet<number>;

  constructor(waves: readonly number[]) {
    super();
    this.waves = new Set(waves);
  }

  override meetsRequirement(): boolean {
    const wave = globalScene.currentBattle?.waveIndex ?? 0;
    return this.waves.has(wave);
  }
}

/** Scene requirement checking a persisted run-memory flag in MysteryEncounterSaveData.runFlags. */
class RunFlagRequirement extends EncounterSceneRequirement {
  private readonly key: string;
  private readonly expected: boolean;

  constructor(key: string, expected = true) {
    super();
    this.key = key;
    this.expected = expected;
  }

  override meetsRequirement(): boolean {
    const val = globalScene.mysteryEncounterSaveData?.runFlags?.[this.key];
    const isSet =
      val !== undefined && val !== null && val !== false && val !== 0 && val !== "" && val !== "false" && val !== "0";
    return isSet === this.expected;
  }
}

/** Scene requirement comparing a persisted numeric run counter (faction rep, quest progress, etc.). */
class RunCounterRequirement extends EncounterSceneRequirement {
  private readonly key: string;
  private readonly op: ">=" | "<=" | ">" | "<" | "==";
  private readonly value: number;

  constructor(key: string, op: ">=" | "<=" | ">" | "<" | "==", value: number) {
    super();
    this.key = key;
    this.op = op;
    this.value = value;
  }

  override meetsRequirement(): boolean {
    const raw = globalScene.mysteryEncounterSaveData?.runFlags?.[this.key];
    const num = typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
    switch (this.op) {
      case ">=":
        return num >= this.value;
      case "<=":
        return num <= this.value;
      case ">":
        return num > this.value;
      case "<":
        return num < this.value;
      case "==":
        return num === this.value;
    }
  }
}

export function compileSceneLeaf(leaf: SceneRequirementLeaf): EncounterSceneRequirement {
  switch (leaf.kind) {
    case "waveRange":
      return new WaveRangeRequirement([leaf.min, leaf.max]);
    case "waveModulus":
      return new WaveModulusRequirement(leaf.moduli, leaf.divisor);
    case "timeOfDay":
      return new TimeOfDayRequirement(leaf.times as TimeOfDay[]);
    case "weather":
      return new WeatherRequirement(leaf.weathers as WeatherType[]);
    case "partySize":
      return new PartySizeRequirement([leaf.min, leaf.max], leaf.excludeDisallowed ?? true);
    case "money":
      if (leaf.varRef) {
        return new VarMoneyRequirement(leaf.varRef, leaf.amount ?? 0);
      }
      return new MoneyRequirement(leaf.amount ?? 0, leaf.scalingMultiplier);
    case "previousEncounter":
      return new PreviousEncounterRequirement(leaf.encounterId as MysteryEncounterType);
    case "persistentModifier":
      return new PersistentModifierRequirement(leaf.modifierKeys.map(normalizeModifierKey), leaf.minCount ?? 1);
    case "runFlag":
      return new RunFlagRequirement(leaf.key, leaf.expected ?? true);
    case "runCounter":
      return new RunCounterRequirement(leaf.key, leaf.op, leaf.value);
  }
}

export function compilePartyLeaf(leaf: PartyRequirementLeaf): EncounterPokemonRequirement {
  const minCount = leaf.minCount ?? 1;
  const invert = leaf.invert ?? false;
  switch (leaf.kind) {
    case "type":
      return new TypeRequirement(leaf.types as PokemonType[], leaf.excludeFainted ?? true, minCount, invert);
    case "species":
      return new SpeciesRequirement(leaf.speciesIds as SpeciesId[], minCount, invert);
    case "move":
      return new MoveRequirement(leaf.moveIds as MoveId[], true, minCount, invert);
    case "moveGroup":
      return compileMoveGroup(leaf.group, minCount, invert);
    case "canLearnMove":
      return new CanLearnMoveRequirement(leaf.moveIds as MoveId[], {
        minNumberOfPokemon: minCount,
        invertQuery: invert,
      });
    case "ability":
      return new AbilityRequirement(leaf.abilityIds as AbilityId[], true, minCount, invert);
    case "nature":
      return new NatureRequirement(leaf.natures as Nature[], minCount, invert);
    case "status":
      return new StatusEffectRequirement(leaf.statuses as StatusEffect[], minCount, invert);
    case "heldItem":
      return new HeldItemRequirement(
        leaf.itemKeys.map(normalizeModifierKey),
        minCount,
        invert,
        leaf.requireTransferable ?? true,
      );
    case "level":
      return new LevelRequirement([leaf.min, leaf.max], minCount, invert);
    case "hpRatio":
      return new HealthRatioRequirement([leaf.min, leaf.max], minCount, invert);
    case "friendship":
      return new FriendshipRequirement([leaf.min, leaf.max], minCount, invert);
    case "weight":
      return new WeightRequirement([leaf.min, leaf.max], minCount, invert);
  }
}

function isGroup(item: RequirementLeaf | RequirementGroup): item is RequirementGroup {
  return "op" in item && "items" in item;
}

export function compileGroupAsSceneRequirement(group: RequirementGroup | undefined): EncounterSceneRequirement | null {
  if (!group || group.items.length === 0) {
    return null;
  }
  const compiled: EncounterSceneRequirement[] = [];
  for (const item of group.items) {
    if (isGroup(item)) {
      const sub = compileGroupAsSceneRequirement(item);
      if (sub) {
        compiled.push(sub);
      }
    } else if (item.scope === "scene") {
      compiled.push(compileSceneLeaf(item));
    } else {
      compiled.push(new PartyAsSceneRequirement(compilePartyLeaf(item)));
    }
  }
  if (compiled.length === 0) {
    return null;
  }
  if (compiled.length === 1) {
    return compiled[0];
  }
  return group.op === "OR"
    ? CombinationSceneRequirement.Some(...compiled)
    : CombinationSceneRequirement.Every(...compiled);
}

export function compileGroupAsPartyRequirement(
  group: RequirementGroup | undefined,
): EncounterPokemonRequirement | null {
  if (!group || group.items.length === 0) {
    return null;
  }
  const compiled: EncounterPokemonRequirement[] = [];
  for (const item of group.items) {
    if (isGroup(item)) {
      const sub = compileGroupAsPartyRequirement(item);
      if (sub) {
        compiled.push(sub);
      }
    } else if (item.scope === "party") {
      compiled.push(compilePartyLeaf(item));
    }
  }
  if (compiled.length === 0) {
    return null;
  }
  if (compiled.length === 1) {
    return compiled[0];
  }
  return group.op === "OR"
    ? CombinationPokemonRequirement.Some(...compiled)
    : CombinationPokemonRequirement.Every(...compiled);
}

export function compileRequirementGroupSplit(group: RequirementGroup | undefined): {
  sceneReqs: EncounterSceneRequirement[];
  partyReqs: EncounterPokemonRequirement[];
} {
  if (!group || group.items.length === 0) {
    return { sceneReqs: [], partyReqs: [] };
  }
  const hasScene = group.items.some(i => (isGroup(i) ? true : i.scope === "scene"));
  const hasParty = group.items.some(i => (isGroup(i) ? true : i.scope === "party"));

  if (group.op === "OR" && hasScene && hasParty) {
    const unified = compileGroupAsSceneRequirement(group);
    return { sceneReqs: unified ? [unified] : [], partyReqs: [] };
  }

  if (group.op === "AND") {
    const sceneReqs: EncounterSceneRequirement[] = [];
    const partyReqs: EncounterPokemonRequirement[] = [];
    for (const item of group.items) {
      if (isGroup(item)) {
        const sub = compileGroupAsSceneRequirement(item);
        if (sub) {
          sceneReqs.push(sub);
        }
      } else if (item.scope === "scene") {
        sceneReqs.push(compileSceneLeaf(item));
      } else {
        partyReqs.push(compilePartyLeaf(item));
      }
    }
    return { sceneReqs, partyReqs };
  }

  if (hasParty && !hasScene) {
    const party = compileGroupAsPartyRequirement(group);
    return { sceneReqs: [], partyReqs: party ? [party] : [] };
  }
  const scene = compileGroupAsSceneRequirement(group);
  return { sceneReqs: scene ? [scene] : [], partyReqs: [] };
}

export function pokemonMatchesFilterGroup(pokemon: PlayerPokemon, group: RequirementGroup | undefined): boolean {
  if (!group || group.items.length === 0) {
    return true;
  }
  const req = compileGroupAsPartyRequirement(group);
  if (!req) {
    return true;
  }
  return req.queryParty([pokemon]).length > 0;
}
