/**
 * Mystery Encounter Studio v1 — Pure Blueprint Schema.
 *
 * ZERO game/Phaser runtime imports: safely shared across the game runtime,
 * `workers/er-editor-api`, catalog/validation scripts, and unit tests.
 */

import type { CompositionRuleV2 } from "../ability-studio/vocabulary/composition-types";
import type { MoveAnimRecolorSpec } from "../move-studio/move-blueprint";

export const ENCOUNTER_ID_MIN = 40000;
export const ENCOUNTER_ID_MAX = 49999;
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 4;
export const MAX_ACTORS = 4;
export const MAX_SUB_CHOICE_DEPTH = 5;
export const MAX_REQ_DEPTH = 2;
export const DESCRIPTION_SOFT_MAX = 140;
export const LABEL_SOFT_MAX = 32;

export const ENCOUNTER_TIERS = ["COMMON", "GREAT", "ULTRA", "ROGUE"] as const;
export type CustomEncounterTier = (typeof ENCOUNTER_TIERS)[number];

export const BIOME_MODES = ["ANY", "CIVILIZATION", "HUMAN_TRANSITABLE", "EXTREME", "NON_EXTREME", "CUSTOM"] as const;
export type CustomBiomeMode = (typeof BIOME_MODES)[number];

export const OPTION_MODES = ["DEFAULT", "DISABLED_OR_DEFAULT", "DEFAULT_OR_SPECIAL", "DISABLED_OR_SPECIAL"] as const;
export type CustomOptionMode = (typeof OPTION_MODES)[number];

export const TOOLTIP_MODES = ["AUTO", "MYSTERIOUS", "MANUAL"] as const;
export type CustomTooltipMode = (typeof TOOLTIP_MODES)[number];

export const MOVE_GROUP_KEYS = [
  "STEALING_MOVES",
  "CHARMING_MOVES",
  "DANCING_MOVES",
  "DISTRACTION_MOVES",
  "PROTECTING_MOVES",
  "EXTORTION_MOVES",
  "EXTORTION_ABILITIES",
  "FIRE_RESISTANT_ABILITIES",
] as const;
export type MoveGroupKey = (typeof MOVE_GROUP_KEYS)[number];

export const BUILTIN_DIALOGUE_TOKENS = [
  "biomeName",
  "wave",
  "leadMon",
  "chosenMon",
  "chosenMon2",
  "chosenItem",
  "chosenMove",
  "playerMoney",
] as const;

export const DISALLOWED_GAME_MODES = [
  "CLASSIC",
  "ENDLESS",
  "SPLICED_ENDLESS",
  "DAILY",
  "CHALLENGE",
  "FRESH_START",
  "COOP",
] as const;

export const DISALLOWED_CHALLENGES = [
  "SINGLE_GENERATION",
  "SINGLE_TYPE",
  "LOWER_MAX_STARTER_COST",
  "LOWER_STARTER_MAX_COST",
  "FRESH_START",
  "INVERSE_BATTLE",
  "FLIP_STAT",
  "LIMITED_CATCH",
  "LIMITED_SUPPORT",
  "HARDCORE",
] as const;

// ---------------------------------------------------------------------------
// Stage & Dialogue
// ---------------------------------------------------------------------------

export interface StageActorBase {
  id: string;
  x?: number;
  y?: number;
  scale?: number;
  alpha?: number;
  tint?: number;
  /** Renders the actor as a darkened mystery silhouette (tint = 1) until revealed via a stageCue effect. */
  silhouette?: boolean;
  hasShadow?: boolean;
  hidden?: boolean;
  disableAnimation?: boolean;
  repeat?: boolean;
}

export type StageActor =
  | (StageActorBase & {
      kind: "species";
      speciesId?: number;
      varRef?: string;
      formIndex?: number;
      isShiny?: boolean;
      variant?: 0 | 1 | 2;
    })
  | (StageActorBase & {
      kind: "trainer";
      trainerType: number;
      female?: boolean;
    })
  | (StageActorBase & {
      kind: "customTrainer";
      customTrainerKey: string;
    })
  | (StageActorBase & {
      kind: "item";
      itemKey?: string;
      varRef?: string;
    })
  | (StageActorBase & {
      kind: "customSprite";
      /** Repo/er-assets key (under images/mystery-encounters/) or data:image/png;base64,... prior to Worker offload */
      spriteKey: string;
      fileRoot?: string;
      dataUrl?: string;
    });

export interface DialogueBeat {
  speaker?: string;
  text: string;
}

export interface AmbientVfxConfig {
  animSourceMoveId: number;
  recolor?: MoveAnimRecolorSpec;
}

export interface EncounterStageConfig {
  previewBiome?: number;
  bgm?: string;
  weatherMood?: string;
  stageTint?: string;
  ambientVfx?: AmbientVfxConfig;
  introCue?: "NONE" | "EXCLAMATION" | "CRY_FIRST_MON";
  autoHideIntroVisuals?: boolean;
  enterFromRight?: boolean;
  actors: StageActor[];
}

// ---------------------------------------------------------------------------
// Rolled Variables (computed once in onInit)
// ---------------------------------------------------------------------------

export type RolledVariable =
  | {
      name: string;
      kind: "waveMoney";
      multiplier: number;
      minAmount?: number;
    }
  | {
      name: string;
      kind: "rolledPokemon";
      source: "BIOME" | "STARTER_COST" | "TYPE" | "POOL";
      minCost?: number;
      maxCost?: number;
      pokemonType?: number;
      speciesPool?: number[];
      shinyChance?: number;
    }
  | {
      name: string;
      kind: "rolledItem";
      source: "TIER" | "POOL";
      tier?: "COMMON" | "GREAT" | "ULTRA" | "ROGUE" | "MASTER";
      itemPool?: string[];
    }
  | {
      name: string;
      kind: "rolledMove";
      source: "TYPE" | "POOL";
      pokemonType?: number;
      movePool?: number[];
    }
  | {
      name: string;
      kind: "partyMember";
      selector: "RANDOM" | "HIGHEST_LEVEL" | "LOWEST_LEVEL" | "HIGHEST_BST" | "LEAD";
      excludeFainted?: boolean;
    };

// ---------------------------------------------------------------------------
// Requirements (Scene & Party — AND/OR composable)
// ---------------------------------------------------------------------------

export type SceneRequirementLeaf =
  | { kind: "waveRange"; min: number; max: number }
  | { kind: "waveModulus"; moduli: number[]; divisor: number }
  | { kind: "timeOfDay"; times: number[] }
  | { kind: "weather"; weathers: number[] }
  | { kind: "partySize"; min: number; max: number; excludeDisallowed?: boolean }
  | { kind: "money"; amount?: number; scalingMultiplier?: number; varRef?: string }
  | { kind: "previousEncounter"; encounterId: number }
  | { kind: "persistentModifier"; modifierKeys: string[]; minCount?: number }
  | { kind: "runFlag"; key: string; expected?: boolean }
  | { kind: "runCounter"; key: string; op: ">=" | "<=" | ">" | "<" | "=="; value: number };

export type PartyRequirementLeaf =
  | { kind: "type"; types: number[]; excludeFainted?: boolean; minCount?: number; invert?: boolean }
  | { kind: "species"; speciesIds: number[]; minCount?: number; invert?: boolean }
  | { kind: "move"; moveIds: number[]; minCount?: number; invert?: boolean }
  | { kind: "moveGroup"; group: MoveGroupKey; minCount?: number; invert?: boolean }
  | { kind: "canLearnMove"; moveIds: number[]; minCount?: number; invert?: boolean }
  | { kind: "ability"; abilityIds: number[]; minCount?: number; invert?: boolean }
  | { kind: "nature"; natures: number[]; minCount?: number; invert?: boolean }
  | { kind: "status"; statuses: number[]; minCount?: number; invert?: boolean }
  | { kind: "heldItem"; itemKeys: string[]; minCount?: number; invert?: boolean; requireTransferable?: boolean }
  | { kind: "level"; min: number; max: number; minCount?: number; invert?: boolean }
  | { kind: "hpRatio"; min: number; max: number; minCount?: number; invert?: boolean }
  | { kind: "friendship"; min: number; max: number; minCount?: number; invert?: boolean }
  | { kind: "weight"; min: number; max: number; minCount?: number; invert?: boolean };

export type RequirementLeaf = (SceneRequirementLeaf & { scope: "scene" }) | (PartyRequirementLeaf & { scope: "party" });

export interface RequirementGroup {
  op: "AND" | "OR";
  items: (RequirementLeaf | RequirementGroup)[];
}

// ---------------------------------------------------------------------------
// Pre-Option Picker (cancellable)
// ---------------------------------------------------------------------------

export type PreOptionPicker =
  | { kind: "NONE" }
  | {
      kind: "PAY_MONEY";
      amount?: number;
      varRef?: string;
      confirmPrompt?: string;
    }
  | {
      kind: "PICK_PARTY_MON";
      prompt?: string;
      filter?: RequirementGroup;
      includeFainted?: boolean;
    }
  | {
      kind: "PICK_HELD_ITEM";
      prompt?: string;
      itemKeys?: string[];
    }
  | {
      kind: "PICK_MOVE";
      prompt?: string;
    };

// ---------------------------------------------------------------------------
// Effects Vocabulary (Deterministic Stage)
// ---------------------------------------------------------------------------

export type MonTarget = "PICKED" | "LEAD" | "RANDOM" | "HIGHEST_LEVEL" | "LOWEST_LEVEL" | "ALL_PARTY" | "VAR";

export type EncounterEffect =
  | { kind: "giveMoney"; amount?: number; varRef?: string; waveMultiplier?: number }
  | { kind: "takeMoney"; amount?: number; varRef?: string; waveMultiplier?: number }
  | { kind: "healParty"; percent: number; cureStatus?: boolean; reviveFainted?: boolean }
  | { kind: "damageParty"; percent: number; canFaint?: boolean }
  | { kind: "healTarget"; target: MonTarget; varRef?: string; percent: number; cureStatus?: boolean; revive?: boolean }
  | { kind: "damageTarget"; target: MonTarget; varRef?: string; percent: number; canFaint?: boolean }
  | { kind: "inflictStatus"; target: MonTarget; varRef?: string; status: number }
  | { kind: "cureStatus"; target: MonTarget; varRef?: string }
  | { kind: "grantExp"; target: MonTarget; varRef?: string; baseExp: number }
  | { kind: "grantLevels"; target: MonTarget; varRef?: string; levels: number }
  | { kind: "changeFriendship"; target: MonTarget; varRef?: string; delta: number }
  | { kind: "changeNature"; target: MonTarget; varRef?: string; nature: number }
  | { kind: "boostIVs"; target: MonTarget; varRef?: string; amount: number; stat?: number }
  | { kind: "teachMove"; target: MonTarget; varRef?: string; moveId?: number; moveVarRef?: string }
  | {
      kind: "grantAbility";
      target: MonTarget;
      varRef?: string;
      abilityId: number;
      slot: "PRIMARY" | "INNATE_1" | "INNATE_2" | "INNATE_3" | "UNLOCK_ALL_INNATES";
    }
  | { kind: "giveHeldItem"; target: MonTarget; varRef?: string; itemKey?: string; itemVarRef?: string; count?: number }
  | { kind: "removeHeldItem"; target: MonTarget; varRef?: string; itemKey?: string }
  | { kind: "transmuteHeldItem"; target: MonTarget; varRef?: string; newItemKey?: string; itemVarRef?: string }
  | { kind: "givePersistentModifier"; modifierKey?: string; itemVarRef?: string; count?: number }
  | {
      kind: "addPokemonToParty";
      speciesId?: number;
      varRef?: string;
      formIndex?: number;
      levelOffset?: number;
      shiny?: boolean;
      abilityId?: number;
      moveIds?: number[];
      heldItemKey?: string;
    }
  | { kind: "removePickedPokemon" }
  | { kind: "queueEncounter"; encounterId?: number; encounterSlug?: string; spawnPercent: number }
  | { kind: "warpNextBiome"; biomeId: number }
  | { kind: "showMessage"; speaker?: string; text: string }
  | { kind: "setRunFlag"; key: string; value: boolean | number | string }
  | { kind: "incRunCounter"; key: string; delta: number }
  | { kind: "giveVoucher"; voucherType: "REGULAR" | "PLUS" | "PREMIUM"; amount?: number }
  | { kind: "giveEgg"; tier: "COMMON" | "RARE" | "EPIC" | "LEGENDARY" | "MANAPHY"; count?: number }
  | {
      kind: "givePokeballs";
      ballType: "POKEBALL" | "GREAT_BALL" | "ULTRA_BALL" | "ROGUE_BALL" | "MASTER_BALL";
      amount: number;
    }
  | { kind: "changeTeraType"; target: MonTarget; varRef?: string; teraType: number }
  | { kind: "addBonusType"; target: MonTarget; varRef?: string; pokemonType: number }
  | { kind: "upgradeShiny"; target: MonTarget; varRef?: string; variant?: 0 | 1 | 2 }
  | { kind: "tempBattleBoost"; stat: "ATK" | "DEF" | "SPATK" | "SPDEF" | "SPD" | "CRIT"; stages: number; waves: number }
  | { kind: "applyRunAura"; name: string; target?: "player-side" | "field"; rules: CompositionRuleV2[] }
  | {
      kind: "modifyShop";
      extraSlots?: number;
      waves?: number;
      healDiscount?: boolean;
      moneyInterest?: boolean;
      moneyMultiplier?: boolean;
    }
  | { kind: "grantRandomEggMove"; target: MonTarget; varRef?: string }
  | { kind: "grantKeyItem"; itemKey: string }
  | {
      kind: "tradePokemon";
      speciesId?: number;
      varRef?: string;
      levelOffset?: number;
      shiny?: boolean;
      moveIds?: number[];
      boostIvs?: number;
    }
  | { kind: "grantStarterCandy"; target: MonTarget; varRef?: string; amount: number }
  | { kind: "restorePP"; target: MonTarget; varRef?: string; percent?: number }
  | {
      kind: "grantVitamin";
      target: MonTarget;
      varRef?: string;
      stat: "HP" | "ATK" | "DEF" | "SPATK" | "SPDEF" | "SPD";
      count?: number;
    }
  | { kind: "replaceTypes"; target: MonTarget; varRef?: string; type1: number; type2?: number }
  | { kind: "shuffleParty"; mode: "TYPES" | "ABILITIES" }
  | { kind: "randomizeParty"; minBstBoost?: number; keepItems?: boolean }
  | { kind: "clonePartyMon"; target: MonTarget; varRef?: string }
  | { kind: "fusePickedMons" }
  | { kind: "unfuseMon"; target: MonTarget; varRef?: string }
  | { kind: "forceFormChange"; target: MonTarget; varRef?: string; formIndex?: number }
  | {
      kind: "stageCue";
      action: "REVEAL" | "SHOW" | "HIDE" | "SLIDE_OUT" | "FLASH_TINT";
      actorIndex?: number;
      tintHex?: string;
    };

// ---------------------------------------------------------------------------
// Battle Config + Battle Twists + Split Outcomes
// ---------------------------------------------------------------------------

export interface EnemyMonBlueprint {
  speciesId?: number;
  varRef?: string;
  nickname?: string;
  formIndex?: number;
  isBoss?: boolean;
  bossSegments?: number;
  levelOffset?: number;
  shiny?: boolean;
  variant?: 0 | 1 | 2;
  abilityId?: number;
  innateAbilityId?: number;
  moveIds?: number[];
  heldItemKeys?: string[];
  nature?: number;
  teraType?: number;
  status?: number;
  statBoosts?: Partial<Record<"ATK" | "DEF" | "SPATK" | "SPDEF" | "SPD" | "ACC", number>>;
  omniBoost?: number;
  startWithSubstitute?: boolean;
}

export interface BattleAuraTwist {
  name: string;
  description?: string;
  target: "player-side" | "enemy-side" | "field";
  duration?: "1-turn" | "2-turns" | "3-turns" | "4-turns" | "5-turns" | "rest-of-battle";
  rules: CompositionRuleV2[];
}

export interface PlayerStartTwist {
  hpPercent?: number;
  status?: number;
  statBoosts?: Partial<Record<"ATK" | "DEF" | "SPATK" | "SPDEF" | "SPD" | "ACC", number>>;
  omniBoost?: number;
  startWithSubstitute?: boolean;
}

export interface MirrorPlayerPartyTwist {
  levelOffset?: number;
  omniBoost?: number;
  copyItems?: boolean;
  shiny?: boolean;
}

export interface BattleTwistsConfig {
  weather?: number;
  terrain?: number;
  arenaTags?: Array<{ tag: string; side: "BOTH" | "PLAYER" | "ENEMY"; turns?: number }>;
  battleAuras?: BattleAuraTwist[];
  playerStart?: PlayerStartTwist;
  mirrorPlayerParty?: MirrorPlayerPartyTwist;
  rentalParty?: EnemyMonBlueprint[];
  oneVsOneTrial?: boolean;
  nonLethalSpar?: boolean;
  disableSwitch?: boolean;
  catchAllowed?: boolean;
  fleeAllowed?: boolean;
  skipToFightInput?: boolean;
  preventGameStatsUpdates?: boolean;
}

export interface RewardSurfaceConfig {
  guaranteedItemKeys?: string[];
  guaranteedItemVarRefs?: string[];
  guaranteedTiers?: Array<"COMMON" | "GREAT" | "ULTRA" | "ROGUE" | "MASTER">;
  fillRemaining?: boolean;
  pickCount?: number;
  allowReroll?: boolean;
  rerollMultiplier?: number;
  allowLuckUpgrades?: boolean;
}

export interface OutcomeResolution {
  dialogue?: DialogueBeat[];
  effects?: EncounterEffect[];
  rewards?: RewardSurfaceConfig;
  expMultiplier?: number;
}

export interface GauntletWaveBlueprint {
  label?: string;
  introDialogue?: DialogueBeat[];
  healBetweenRoundsPercent?: number;
  cureStatusBetweenRounds?: boolean;
  kind?: "WILD_SINGLE" | "WILD_DOUBLE" | "BOSS" | "TRAINER" | "CUSTOM_TRAINER";
  customTrainerKey?: string;
  trainerType?: number;
  trainerFemale?: boolean;
  bgm?: string;
  enemies?: EnemyMonBlueprint[];
  weather?: number;
  terrain?: number;
  arenaTags?: Array<{ tag: string; side: "BOTH" | "PLAYER" | "ENEMY"; turns?: number }>;
  battleAuras?: BattleAuraTwist[];
}

export interface BattleBlueprint {
  kind: "WILD_SINGLE" | "WILD_DOUBLE" | "BOSS" | "TRAINER" | "CUSTOM_TRAINER";
  trainerType?: number;
  trainerFemale?: boolean;
  customTrainerKey?: string;
  levelAdditiveModifier?: number;
  bgm?: string;
  enemies?: EnemyMonBlueprint[];
  twists?: BattleTwistsConfig;
  /** Optional follow-up rounds (1..3 extra waves) fought back-to-back before final victory rewards! */
  gauntlet?: GauntletWaveBlueprint[];
  onWinKO?: OutcomeResolution;
  onWinCatch?: OutcomeResolution;
  onLossOrFlee?: OutcomeResolution;
}

// ---------------------------------------------------------------------------
// Outcome Pipeline (Direct / Weighted RNG / 1-Level Sub-Choice)
// ---------------------------------------------------------------------------

export interface SubChoiceOptionBlueprint {
  label: string;
  tooltip?: string;
  disabledTooltip?: string;
  /** Optional per-sub-choice requirements (e.g. money / runFlag / runCounter / party type). */
  requirements?: RequirementGroup;
  /** Optional per-sub-choice picker (e.g. PAY_MONEY or PICK_PARTY_MON inside a black-market hub). */
  picker?: PreOptionPicker;
  /** Optional chained 2nd picker (e.g. pick a 2nd Pokémon for fusion -> {{chosenMon2}}, or pay + pick a mon). */
  secondaryPicker?: PreOptionPicker;
  resolution: OutcomeBranch;
  continueLoop?: boolean;
}

export interface OutcomeBranch {
  dialogue?: DialogueBeat[];
  effects?: EncounterEffect[];
  battle?: BattleBlueprint;
  rewards?: RewardSurfaceConfig;
  leaveWithoutBattle?: boolean;
}

export type OptionOutcomeConfig =
  | {
      kind: "DIRECT";
      branch: OutcomeBranch;
    }
  | {
      kind: "WEIGHTED_RNG";
      entries: Array<{
        id: string;
        label: string;
        weight: number;
        branch: OutcomeBranch;
      }>;
    }
  | {
      kind: "SUB_CHOICE";
      prompt: string;
      maxDepth?: number;
      choices: SubChoiceOptionBlueprint[];
    };

export interface EncounterOptionBlueprint {
  id: string;
  mode: CustomOptionMode;
  label: string;
  tooltipMode: CustomTooltipMode;
  manualTooltip?: string;
  disabledTooltip?: string;
  primaryRequirements?: RequirementGroup;
  specialRequirements?: RequirementGroup;
  picker?: PreOptionPicker;
  outcome: OptionOutcomeConfig;
  specialOutcome?: OptionOutcomeConfig;
}

// ---------------------------------------------------------------------------
// Root Blueprint & File Map
// ---------------------------------------------------------------------------

export interface CustomEncounterBlueprint {
  id: number;
  slug: string;
  enabled: boolean;
  version: 1;
  author?: string;
  tags?: string[];

  title: string;
  description: string;
  query: string;
  tier: CustomEncounterTier;
  weightMultiplier?: number;
  waveRange: { min: number; max: number };
  /** Optional exact wave numbers where this encounter may spawn (e.g. [35, 75, 120]). */
  exactWaves?: number[];
  /** When true + enabled + exactWaves matches (and biome/requirements pass), forces spawn on those waves! */
  guaranteedOnExactWaves?: boolean;
  maxPerRun: number;
  biomeMode: CustomBiomeMode;
  biomes?: number[];
  disallowedModes?: string[];
  disallowedChallenges?: string[];
  sceneRequirements?: RequirementGroup;
  partyRequirements?: RequirementGroup;

  stage: EncounterStageConfig;
  introDialogue: DialogueBeat[];
  variables?: RolledVariable[];
  options: EncounterOptionBlueprint[];

  catchAllowed?: boolean;
  fleeAllowed?: boolean;
  preventEncounterSwitch?: boolean;
}

export type CustomEncountersFile = Record<string, CustomEncounterBlueprint>;

// ---------------------------------------------------------------------------
// Auto-Derived Tooltip Helper (shared between Runtime Compiler & Studio UI)
// ---------------------------------------------------------------------------

function summarizeOutcomeBranch(
  branch: OutcomeBranch,
  positives: string[],
  negatives: string[],
  specials: string[],
): void {
  if (branch.battle) {
    const b = branch.battle;
    const label =
      b.kind === "BOSS"
        ? "Boss Battle"
        : b.kind === "CUSTOM_TRAINER" || b.kind === "TRAINER"
          ? "Trainer Battle"
          : b.kind === "WILD_DOUBLE"
            ? "Double Wild Battle"
            : "Wild Battle";
    const twists: string[] = [];
    if (b.twists?.oneVsOneTrial) {
      twists.push("1v1 Trial");
    }
    if (b.twists?.nonLethalSpar) {
      twists.push("Non-Lethal");
    }
    if (b.twists?.mirrorPlayerParty) {
      twists.push("Mirror Match");
    }
    if (b.twists?.rentalParty?.length > 0) {
      twists.push("Rental Team");
    }
    if (b.twists?.battleAuras?.length > 0) {
      twists.push(`${b.twists.battleAuras.length} Custom Rule${b.twists.battleAuras.length === 1 ? "" : "s"}`);
    }
    if (b.gauntlet?.length > 0) {
      twists.push(`${b.gauntlet.length + 1}-Round Gauntlet`);
    }
    const suffix = twists.length > 0 ? ` (${twists.join(", ")})` : "";
    negatives.push(`(-) ${label}${suffix}`);
    if (b.onWinKO?.rewards || b.onWinCatch?.rewards) {
      positives.push("(+) Battle Victory Rewards");
    }
  }
  for (const fx of branch.effects ?? []) {
    switch (fx.kind) {
      case "giveMoney":
        positives.push(fx.varRef ? `(+) Gain {{${fx.varRef}}}` : `(+) Gain ${fx.amount ?? 0}₽`);
        break;
      case "takeMoney":
        negatives.push(fx.varRef ? `(-) Pay {{${fx.varRef}}}` : `(-) Pay ${fx.amount ?? 0}₽`);
        break;
      case "healParty":
        positives.push(`(+) Heal Party ${fx.percent}%${fx.reviveFainted ? " & Revive" : ""}`);
        break;
      case "healTarget":
        positives.push(`(+) Heal Pokémon ${fx.percent}%`);
        break;
      case "damageParty":
        negatives.push(`(-) Party takes ${fx.percent}% HP damage`);
        break;
      case "damageTarget":
        negatives.push(`(-) Pokémon takes ${fx.percent}% HP damage`);
        break;
      case "inflictStatus":
        negatives.push("(-) Inflict Status");
        break;
      case "cureStatus":
        positives.push("(+) Cure Status");
        break;
      case "grantExp":
        positives.push("(+) Gain Bonus EXP");
        break;
      case "grantLevels":
        positives.push(`(+) +${fx.levels} Level${fx.levels === 1 ? "" : "s"}`);
        break;
      case "changeFriendship":
        (fx.delta >= 0 ? positives : negatives).push(
          `${fx.delta >= 0 ? "(+)" : "(-)"} Friendship ${fx.delta >= 0 ? "+" : ""}${fx.delta}`,
        );
        break;
      case "changeNature":
        specials.push("(!) Change Nature");
        break;
      case "boostIVs":
        positives.push(`(+) +${fx.amount} IVs`);
        break;
      case "teachMove":
        positives.push(fx.moveVarRef ? `(+) Learn {{${fx.moveVarRef}}}` : "(+) Learn New Move");
        break;
      case "grantAbility":
        positives.push(fx.slot === "UNLOCK_ALL_INNATES" ? "(+) Unlock All Innates" : "(+) Grant Ability / Innate");
        break;
      case "giveHeldItem":
        positives.push(fx.itemVarRef ? `(+) Gain {{${fx.itemVarRef}}}` : "(+) Receive Held Item");
        break;
      case "removeHeldItem":
        negatives.push("(-) Lose Held Item");
        break;
      case "transmuteHeldItem":
        specials.push("(!) Transmute Held Item");
        break;
      case "givePersistentModifier":
        positives.push(fx.itemVarRef ? `(+) Gain {{${fx.itemVarRef}}}` : "(+) Gain Relic / Persistent Item");
        break;
      case "addPokemonToParty":
        positives.push(fx.varRef ? `(+) Recruit {{${fx.varRef}}}` : "(+) Recruit Pokémon");
        break;
      case "removePickedPokemon":
        negatives.push("(-) Release Chosen Pokémon");
        break;
      case "queueEncounter":
        specials.push("(!) Triggers Follow-Up Event");
        break;
      case "warpNextBiome":
        specials.push("(!) Warp to Another Biome");
        break;
      case "giveVoucher":
        positives.push(`(+) ${fx.amount ?? 1}× Egg Voucher (${fx.voucherType})`);
        break;
      case "giveEgg":
        positives.push(`(+) ${fx.count ?? 1}× ${fx.tier} Egg`);
        break;
      case "givePokeballs":
        positives.push(`(+) ${fx.amount}× ${fx.ballType.replace(/_/g, " ")}`);
        break;
      case "changeTeraType":
        specials.push("(!) Change Tera Type");
        break;
      case "addBonusType":
        positives.push("(+) Add 3rd Bonus Type");
        break;
      case "upgradeShiny":
        positives.push("(+) Shiny Upgrade");
        break;
      case "tempBattleBoost":
        positives.push(`(+) +${fx.stages} ${fx.stat} (${fx.waves} waves)`);
        break;
      case "applyRunAura":
        specials.push(`(!) Aura: ${fx.name}`);
        break;
      case "setRunFlag":
      case "incRunCounter":
        specials.push("(!) Updates Run Story / Faction");
        break;
      case "modifyShop":
        positives.push("(+) Upgrade Reward Shop");
        break;
      case "grantRandomEggMove":
        positives.push("(+) Learn Random Egg Move");
        break;
      case "grantKeyItem":
        positives.push(`(+) Key Item: ${fx.itemKey.replace(/_/g, " ")}`);
        break;
      case "tradePokemon":
        specials.push(fx.varRef ? `(!) Trade for {{${fx.varRef}}}` : "(!) Trade Party Pokémon");
        break;
      case "grantStarterCandy":
        positives.push(`(+) +${fx.amount || 1} Starter Candy`);
        break;
      case "restorePP":
        positives.push("(+) Restore Move PP");
        break;
      case "grantVitamin":
        positives.push(`(+) +${fx.count ?? 1} ${fx.stat} Vitamin`);
        break;
      case "replaceTypes":
        specials.push("(!) Rewrite Pokémon Typing");
        break;
      case "shuffleParty":
        specials.push(`(!) Shuffle Party ${fx.mode === "ABILITIES" ? "Abilities" : "Types"}`);
        break;
      case "randomizeParty":
        specials.push("(!) Transform Entire Party");
        break;
      case "clonePartyMon":
        positives.push("(+) Clone Party Pokémon");
        break;
      case "fusePickedMons":
        specials.push("(!) Fuse Two Party Pokémon");
        break;
      case "unfuseMon":
        specials.push("(!) Unfuse Party Pokémon");
        break;
      case "forceFormChange":
        specials.push("(!) Trigger Form Change");
        break;
      case "stageCue":
        break;
      default:
        break;
    }
  }
  if (branch.rewards) {
    const tiers = branch.rewards.guaranteedTiers;
    if (tiers && tiers.length > 0) {
      positives.push(`(+) ${tiers[0]} Tier Rewards`);
    } else {
      positives.push("(+) Reward Shop");
    }
  }
}

export function deriveOptionTooltip(option: EncounterOptionBlueprint, useSpecial = false): string {
  if (option.tooltipMode === "MYSTERIOUS") {
    return "???";
  }
  if (option.tooltipMode === "MANUAL" && option.manualTooltip?.trim()) {
    return option.manualTooltip.trim();
  }

  const positives: string[] = [];
  const negatives: string[] = [];
  const specials: string[] = [];

  if (option.picker && option.picker.kind !== "NONE") {
    if (option.picker.kind === "PAY_MONEY") {
      negatives.push(
        option.picker.varRef ? `(-) Pay {{${option.picker.varRef}}}` : `(-) Pay ${option.picker.amount ?? 0}₽`,
      );
    } else if (option.picker.kind === "PICK_PARTY_MON") {
      specials.push("(!) Choose a Party Pokémon");
    } else if (option.picker.kind === "PICK_HELD_ITEM") {
      specials.push("(!) Choose a Held Item");
    } else if (option.picker.kind === "PICK_MOVE") {
      specials.push("(!) Choose a Move");
    }
  }

  const outcome = useSpecial && option.specialOutcome ? option.specialOutcome : option.outcome;
  if (outcome.kind === "DIRECT") {
    summarizeOutcomeBranch(outcome.branch, positives, negatives, specials);
  } else if (outcome.kind === "WEIGHTED_RNG") {
    const summary = outcome.entries.map(e => `${e.weight}% ${e.label || "Outcome"}`).join(" / ");
    specials.push(`(!) Chance: ${summary}`);
  } else if (outcome.kind === "SUB_CHOICE") {
    specials.push(`(!) Multi-Step Choice (${outcome.choices.length} paths)`);
  }

  const lines = Array.from(new Set([...positives, ...negatives, ...specials]));
  if (lines.length === 0) {
    return "Leave peacefully";
  }
  return lines.slice(0, 4).join("\n");
}
