/**
 * Mystery Encounter Studio v1 — Pure Validator & Soft-Lock Linter.
 *
 * ZERO game/Phaser imports: used identically in the Game runtime,
 * `workers/er-editor-api`, CI scripts, and Studio UI.
 */

import {
  BIOME_MODES,
  BUILTIN_DIALOGUE_TOKENS,
  type CustomEncounterBlueprint,
  type CustomEncountersFile,
  DESCRIPTION_SOFT_MAX,
  ENCOUNTER_ID_MAX,
  ENCOUNTER_ID_MIN,
  ENCOUNTER_TIERS,
  type EncounterEffect,
  type EncounterOptionBlueprint,
  LABEL_SOFT_MAX,
  MAX_ACTORS,
  MAX_OPTIONS,
  MAX_REQ_DEPTH,
  MAX_SUB_CHOICE_DEPTH,
  MIN_OPTIONS,
  MOVE_GROUP_KEYS,
  OPTION_MODES,
  type OptionOutcomeConfig,
  type OutcomeBranch,
  type RequirementGroup,
  type RequirementLeaf,
  TOOLTIP_MODES,
} from "./encounter-blueprint";

export interface LintIssue {
  severity: "error" | "warning";
  code: string;
  path: string;
  message: string;
}

export interface EncounterValidationContext {
  knownCustomItemKeys?: ReadonlySet<string>;
  knownCustomAbilityIds?: ReadonlySet<number>;
  knownCustomTrainerKeys?: ReadonlySet<string>;
  knownModifierKeys?: ReadonlySet<string>;
  knownBiomeIds?: ReadonlySet<number>;
}

export interface EncounterValidationResult {
  ok: boolean;
  errors: LintIssue[];
  warnings: LintIssue[];
}

// PokeRogue BiomeId: BADLANDS=12, DESERT=14, VOLCANO=18, WASTELAND=23
const HOT_BIOME_IDS = new Set<number>([12, 14, 18, 23]);
// WeatherType: HAIL=4, SNOW=5
const COLD_WEATHER_IDS = new Set<number>([4, 5]);

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VAR_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/;
const TOKEN_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
const HIGH_REWARD_TIERS = new Set(["ROGUE", "MASTER"]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function collectTokensFromText(
  text: string | undefined,
  path: string,
  allowedTokens: ReadonlySet<string>,
  errors: LintIssue[],
): void {
  if (!text) {
    return;
  }
  TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null = TOKEN_RE.exec(text);
  while (match !== null) {
    const token = match[1];
    if (!allowedTokens.has(token) && !token.startsWith("flag_")) {
      errors.push({
        severity: "error",
        code: "UNKNOWN_TOKEN",
        path,
        message: `Unknown dialogue token "{{${token}}}". Define it in Variables or use a built-in token.`,
      });
    }
    match = TOKEN_RE.exec(text);
  }
}

function validateRequirementGroup(
  group: RequirementGroup | undefined,
  path: string,
  depth: number,
  declaredVars: ReadonlySet<string>,
  errors: LintIssue[],
  warnings: LintIssue[],
  weatherSeen: Set<number>,
): void {
  if (!group) {
    return;
  }
  if (depth > MAX_REQ_DEPTH) {
    errors.push({
      severity: "error",
      code: "REQ_DEPTH_EXCEEDED",
      path,
      message: `Requirement nesting exceeds max depth (${MAX_REQ_DEPTH}).`,
    });
    return;
  }
  if (group.op !== "AND" && group.op !== "OR") {
    errors.push({
      severity: "error",
      code: "INVALID_REQ_OP",
      path,
      message: 'Requirement group op must be "AND" or "OR".',
    });
    return;
  }
  if (!Array.isArray(group.items)) {
    errors.push({
      severity: "error",
      code: "INVALID_REQ_ITEMS",
      path,
      message: "Requirement group items must be an array.",
    });
    return;
  }
  group.items.forEach((item, idx) => {
    const itemPath = `${path}.items[${idx}]`;
    if (!isPlainObject(item)) {
      errors.push({
        severity: "error",
        code: "INVALID_REQ_ITEM",
        path: itemPath,
        message: "Invalid requirement entry.",
      });
      return;
    }
    if ("op" in item && "items" in item) {
      validateRequirementGroup(
        item as unknown as RequirementGroup,
        itemPath,
        depth + 1,
        declaredVars,
        errors,
        warnings,
        weatherSeen,
      );
      return;
    }
    const leaf = item as unknown as RequirementLeaf;
    if (leaf.scope !== "scene" && leaf.scope !== "party") {
      errors.push({
        severity: "error",
        code: "INVALID_REQ_SCOPE",
        path: itemPath,
        message: "Requirement scope must be scene or party.",
      });
      return;
    }
    if (leaf.scope === "scene") {
      if (leaf.kind === "waveRange" && leaf.min > leaf.max) {
        errors.push({
          severity: "error",
          code: "INVALID_WAVE_RANGE",
          path: itemPath,
          message: "Wave range min cannot exceed max.",
        });
      }
      if (leaf.kind === "partySize" && (leaf.min < 1 || leaf.max > 6 || leaf.min > leaf.max)) {
        errors.push({
          severity: "error",
          code: "INVALID_PARTY_SIZE",
          path: itemPath,
          message: "Party size range must be within 1..6.",
        });
      }
      if (leaf.kind === "money") {
        if (leaf.varRef && !declaredVars.has(leaf.varRef)) {
          errors.push({
            severity: "error",
            code: "UNKNOWN_VAR_REF",
            path: itemPath,
            message: `Unknown money variable "${leaf.varRef}".`,
          });
        }
        if (!leaf.varRef && (typeof leaf.amount !== "number" || leaf.amount < 0)) {
          errors.push({
            severity: "error",
            code: "INVALID_MONEY",
            path: itemPath,
            message: "Money requirement needs a non-negative amount or varRef.",
          });
        }
      }
      if (leaf.kind === "weather" && Array.isArray(leaf.weathers)) {
        for (const w of leaf.weathers) {
          weatherSeen.add(w);
        }
      }
    } else {
      if (leaf.kind === "moveGroup" && !(MOVE_GROUP_KEYS as readonly string[]).includes(leaf.group)) {
        errors.push({
          severity: "error",
          code: "INVALID_MOVE_GROUP",
          path: itemPath,
          message: `Unknown move/ability group "${leaf.group}".`,
        });
      }
      if (leaf.kind === "hpRatio" && (leaf.min < 0 || leaf.max > 1 || leaf.min > leaf.max)) {
        errors.push({
          severity: "error",
          code: "INVALID_HP_RATIO",
          path: itemPath,
          message: "HP ratio must be within 0..1.",
        });
      }
    }
  });
}

function validateEffects(
  effects: EncounterEffect[] | undefined,
  path: string,
  declaredVars: ReadonlySet<string>,
  allowedTokens: ReadonlySet<string>,
  ctx: EncounterValidationContext | undefined,
  errors: LintIssue[],
  warnings: LintIssue[],
): { hasCostOrRisk: boolean; hasHighReward: boolean } {
  let hasCostOrRisk = false;
  let hasHighReward = false;
  if (!effects) {
    return { hasCostOrRisk, hasHighReward };
  }
  if (!Array.isArray(effects)) {
    errors.push({ severity: "error", code: "INVALID_EFFECTS", path, message: "Effects must be an array." });
    return { hasCostOrRisk, hasHighReward };
  }

  effects.forEach((fx, idx) => {
    const fxPath = `${path}[${idx}]`;
    if (!isPlainObject(fx) || typeof fx.kind !== "string") {
      errors.push({ severity: "error", code: "INVALID_EFFECT", path: fxPath, message: "Malformed effect entry." });
      return;
    }
    if ("varRef" in fx && fx.varRef && !declaredVars.has(fx.varRef)) {
      errors.push({
        severity: "error",
        code: "UNKNOWN_VAR_REF",
        path: fxPath,
        message: `Unknown variable "${fx.varRef}".`,
      });
    }
    if ("itemVarRef" in fx && fx.itemVarRef && !declaredVars.has(fx.itemVarRef)) {
      errors.push({
        severity: "error",
        code: "UNKNOWN_VAR_REF",
        path: fxPath,
        message: `Unknown item variable "${fx.itemVarRef}".`,
      });
    }
    if ("moveVarRef" in fx && fx.moveVarRef && !declaredVars.has(fx.moveVarRef)) {
      errors.push({
        severity: "error",
        code: "UNKNOWN_VAR_REF",
        path: fxPath,
        message: `Unknown move variable "${fx.moveVarRef}".`,
      });
    }
    switch (fx.kind) {
      case "takeMoney":
      case "damageParty":
      case "damageTarget":
      case "inflictStatus":
      case "removeHeldItem":
      case "removePickedPokemon":
        hasCostOrRisk = true;
        break;
      case "grantAbility":
        hasHighReward = true;
        if (
          fx.slot !== "UNLOCK_ALL_INNATES"
          && typeof fx.abilityId === "number"
          && fx.abilityId >= 20000
          && ctx?.knownCustomAbilityIds
          && !ctx.knownCustomAbilityIds.has(fx.abilityId)
        ) {
          warnings.push({
            severity: "warning",
            code: "UNKNOWN_CUSTOM_ABILITY",
            path: fxPath,
            message: `Custom ability ID ${fx.abilityId} not found in Ability Studio catalog.`,
          });
        }
        break;
      case "addPokemonToParty":
        if (fx.shiny) {
          hasHighReward = true;
        }
        break;
      case "queueEncounter":
        if (fx.spawnPercent < 1 || fx.spawnPercent > 100) {
          errors.push({
            severity: "error",
            code: "INVALID_SPAWN_PERCENT",
            path: fxPath,
            message: "Queued encounter spawnPercent must be 1..100.",
          });
        }
        break;
      case "showMessage":
        collectTokensFromText(fx.text, `${fxPath}.text`, allowedTokens, errors);
        collectTokensFromText(fx.speaker, `${fxPath}.speaker`, allowedTokens, errors);
        break;
      case "giveVoucher":
      case "giveEgg":
      case "upgradeShiny":
      case "grantKeyItem":
      case "modifyShop":
      case "grantStarterCandy":
      case "clonePartyMon":
      case "fusePickedMons":
        hasHighReward = true;
        break;
      case "setRunFlag":
      case "incRunCounter":
        if (!fx.key || typeof fx.key !== "string" || !/^[a-z0-9_.-]{1,48}$/i.test(fx.key)) {
          errors.push({
            severity: "error",
            code: "INVALID_FLAG_KEY",
            path: `${fxPath}.key`,
            message: "Run flag/counter key must be 1..48 alphanumeric/._- chars.",
          });
        }
        break;
      default:
        break;
    }
  });

  return { hasCostOrRisk, hasHighReward };
}

function validateOutcomeBranch(
  branch: OutcomeBranch,
  path: string,
  tier: string,
  declaredVars: ReadonlySet<string>,
  allowedTokens: ReadonlySet<string>,
  ctx: EncounterValidationContext | undefined,
  errors: LintIssue[],
  warnings: LintIssue[],
): void {
  if (!branch || typeof branch !== "object" || Array.isArray(branch)) {
    errors.push({ severity: "error", code: "INVALID_BRANCH", path, message: "Outcome branch must be an object." });
    return;
  }
  (branch.dialogue ?? []).forEach((beat, i) => {
    collectTokensFromText(beat.text, `${path}.dialogue[${i}].text`, allowedTokens, errors);
    collectTokensFromText(beat.speaker, `${path}.dialogue[${i}].speaker`, allowedTokens, errors);
  });

  const fxStats = validateEffects(
    branch.effects,
    `${path}.effects`,
    declaredVars,
    allowedTokens,
    ctx,
    errors,
    warnings,
  );

  if (branch.battle) {
    const b = branch.battle;
    if (b.kind === "CUSTOM_TRAINER") {
      if (!b.customTrainerKey?.trim()) {
        errors.push({
          severity: "error",
          code: "MISSING_CUSTOM_TRAINER",
          path: `${path}.battle.customTrainerKey`,
          message: "Custom Trainer battle requires selecting a Custom Trainer.",
        });
      } else if (ctx?.knownCustomTrainerKeys && !ctx.knownCustomTrainerKeys.has(b.customTrainerKey)) {
        warnings.push({
          severity: "warning",
          code: "UNKNOWN_CUSTOM_TRAINER",
          path: `${path}.battle.customTrainerKey`,
          message: `Custom Trainer "${b.customTrainerKey}" not found in current trainers catalog.`,
        });
      }
    } else if (b.kind === "TRAINER") {
      if (typeof b.trainerType !== "number" || b.trainerType < 0) {
        errors.push({
          severity: "error",
          code: "MISSING_TRAINER_TYPE",
          path: `${path}.battle.trainerType`,
          message: "Trainer battle requires a valid TrainerType.",
        });
      }
    } else if (!b.twists?.mirrorPlayerParty && (!Array.isArray(b.enemies) || b.enemies.length === 0)) {
      errors.push({
        severity: "error",
        code: "EMPTY_ENEMY_PARTY",
        path: `${path}.battle.enemies`,
        message: "Wild/Boss battle must specify at least 1 enemy Pokémon.",
      });
    }

    (b.enemies ?? []).forEach((enemy, idx) => {
      const ePath = `${path}.battle.enemies[${idx}]`;
      if (!enemy.speciesId && !enemy.varRef) {
        errors.push({
          severity: "error",
          code: "ENEMY_NO_SPECIES",
          path: ePath,
          message: "Enemy Pokémon must specify a speciesId or varRef.",
        });
      }
      if (enemy.varRef && !declaredVars.has(enemy.varRef)) {
        errors.push({
          severity: "error",
          code: "UNKNOWN_VAR_REF",
          path: ePath,
          message: `Enemy references unknown variable "${enemy.varRef}".`,
        });
      }
    });

    if (b.twists?.battleAuras) {
      if (!Array.isArray(b.twists.battleAuras) || b.twists.battleAuras.length > 6) {
        errors.push({
          severity: "error",
          code: "INVALID_BATTLE_AURAS",
          path: `${path}.battle.twists.battleAuras`,
          message: "battleAuras must contain up to 6 auras.",
        });
      } else {
        b.twists.battleAuras.forEach((a, ai) => {
          if (!a?.name?.trim() || !Array.isArray(a.rules) || a.rules.length === 0 || a.rules.length > 12) {
            errors.push({
              severity: "error",
              code: "INVALID_BATTLE_AURA",
              path: `${path}.battle.twists.battleAuras[${ai}]`,
              message: "Each battle aura requires a name and 1..12 V2 composition rules.",
            });
          }
        });
      }
    }
    if (b.gauntlet !== undefined) {
      if (!Array.isArray(b.gauntlet) || b.gauntlet.length > 3) {
        errors.push({
          severity: "error",
          code: "INVALID_GAUNTLET",
          path: `${path}.battle.gauntlet`,
          message: "Gauntlet supports up to 3 follow-up waves (4 rounds total).",
        });
      } else {
        b.gauntlet.forEach((gw, gi) => {
          if (!gw || (!gw.customTrainerKey && (!Array.isArray(gw.enemies) || gw.enemies.length === 0))) {
            errors.push({
              severity: "error",
              code: "EMPTY_GAUNTLET_WAVE",
              path: `${path}.battle.gauntlet[${gi}]`,
              message: `Gauntlet wave #${gi + 2} requires at least 1 enemy Pokémon or a Custom Trainer.`,
            });
          }
          (gw?.battleAuras ?? []).forEach((a, ai) => {
            if (!a?.name?.trim() || !Array.isArray(a.rules) || a.rules.length === 0) {
              errors.push({
                severity: "error",
                code: "INVALID_BATTLE_AURA",
                path: `${path}.battle.gauntlet[${gi}].battleAuras[${ai}]`,
                message: "Each gauntlet battle aura requires a name and 1..12 V2 composition rules.",
              });
            }
          });
        });
      }
    }
    if (b.twists?.rentalParty && (!Array.isArray(b.twists.rentalParty) || b.twists.rentalParty.length > 6)) {
      errors.push({
        severity: "error",
        code: "INVALID_RENTAL_PARTY",
        path: `${path}.battle.twists.rentalParty`,
        message: "rentalParty must be an array of 1..6 Pokémon.",
      });
    }

    for (const key of ["onWinKO", "onWinCatch", "onLossOrFlee"] as const) {
      const res = b[key];
      if (!res) {
        continue;
      }
      (res.dialogue ?? []).forEach((beat, i) => {
        collectTokensFromText(beat.text, `${path}.battle.${key}.dialogue[${i}].text`, allowedTokens, errors);
        collectTokensFromText(beat.speaker, `${path}.battle.${key}.dialogue[${i}].speaker`, allowedTokens, errors);
      });
      validateEffects(res.effects, `${path}.battle.${key}.effects`, declaredVars, allowedTokens, ctx, errors, warnings);
    }
  }

  const grantsHighTierShop = (branch.rewards?.guaranteedTiers ?? []).some(t => HIGH_REWARD_TIERS.has(t));
  if (tier === "COMMON" && !branch.battle && !fxStats.hasCostOrRisk && (grantsHighTierShop || fxStats.hasHighReward)) {
    warnings.push({
      severity: "warning",
      code: "EV_BALANCE_MISMATCH",
      path,
      message:
        "COMMON encounter grants Rogue/Master rewards or ability/shiny upgrades with no battle or cost. Consider raising Tier or adding a tradeoff.",
    });
  }
}

function validateOutcomeConfig(
  outcome: OptionOutcomeConfig | undefined,
  path: string,
  tier: string,
  declaredVars: ReadonlySet<string>,
  allowedTokens: ReadonlySet<string>,
  ctx: EncounterValidationContext | undefined,
  errors: LintIssue[],
  warnings: LintIssue[],
): void {
  if (!isPlainObject(outcome) || typeof outcome.kind !== "string") {
    errors.push({ severity: "error", code: "MISSING_OUTCOME", path, message: "Option outcome is required." });
    return;
  }
  if (outcome.kind === "DIRECT") {
    validateOutcomeBranch(outcome.branch, `${path}.branch`, tier, declaredVars, allowedTokens, ctx, errors, warnings);
  } else if (outcome.kind === "WEIGHTED_RNG") {
    if (!Array.isArray(outcome.entries) || outcome.entries.length < 2) {
      errors.push({
        severity: "error",
        code: "RNG_MIN_ENTRIES",
        path,
        message: "Weighted RNG outcome needs at least 2 entries.",
      });
      return;
    }
    let totalWeight = 0;
    outcome.entries.forEach((entry, i) => {
      if (typeof entry.weight !== "number" || !Number.isFinite(entry.weight) || entry.weight <= 0) {
        errors.push({
          severity: "error",
          code: "RNG_INVALID_WEIGHT",
          path: `${path}.entries[${i}].weight`,
          message: "RNG weight must be a positive number.",
        });
      } else {
        totalWeight += entry.weight;
      }
      validateOutcomeBranch(
        entry.branch,
        `${path}.entries[${i}].branch`,
        tier,
        declaredVars,
        allowedTokens,
        ctx,
        errors,
        warnings,
      );
    });
    if (Math.round(totalWeight) !== 100) {
      errors.push({
        severity: "error",
        code: "RNG_WEIGHT_SUM",
        path,
        message: `Weighted RNG entries must sum to 100% (currently ${totalWeight}%).`,
      });
    }
  } else if (outcome.kind === "SUB_CHOICE") {
    collectTokensFromText(outcome.prompt, `${path}.prompt`, allowedTokens, errors);
    const depth = outcome.maxDepth ?? 3;
    if (depth < 1 || depth > MAX_SUB_CHOICE_DEPTH) {
      errors.push({
        severity: "error",
        code: "SUB_CHOICE_DEPTH",
        path: `${path}.maxDepth`,
        message: `Sub-choice maxDepth must be between 1 and ${MAX_SUB_CHOICE_DEPTH}.`,
      });
    }
    if (
      !Array.isArray(outcome.choices)
      || outcome.choices.length < MIN_OPTIONS
      || outcome.choices.length > MAX_OPTIONS
    ) {
      errors.push({
        severity: "error",
        code: "SUB_CHOICE_COUNT",
        path: `${path}.choices`,
        message: `Sub-choice must have between ${MIN_OPTIONS} and ${MAX_OPTIONS} choices.`,
      });
      return;
    }
    if (outcome.choices.every(c => c.continueLoop === true)) {
      warnings.push({
        severity: "warning",
        code: "SUB_CHOICE_NO_EXIT",
        path: `${path}.choices`,
        message: "All sub-choices loop back; players will rely on the maxDepth cap to exit. Add a Leave/Exit choice.",
      });
    }
    outcome.choices.forEach((choice, i) => {
      if (!choice.label?.trim()) {
        errors.push({
          severity: "error",
          code: "SUB_CHOICE_LABEL",
          path: `${path}.choices[${i}].label`,
          message: "Sub-choice label cannot be empty.",
        });
      }
      collectTokensFromText(choice.label, `${path}.choices[${i}].label`, allowedTokens, errors);
      collectTokensFromText(choice.tooltip, `${path}.choices[${i}].tooltip`, allowedTokens, errors);
      collectTokensFromText(choice.disabledTooltip, `${path}.choices[${i}].disabledTooltip`, allowedTokens, errors);
      if (choice.requirements) {
        validateRequirementGroup(
          choice.requirements,
          `${path}.choices[${i}].requirements`,
          0,
          declaredVars,
          errors,
          warnings,
          new Set(),
        );
      }
      if (choice.picker?.kind === "PAY_MONEY" && choice.picker.varRef && !declaredVars.has(choice.picker.varRef)) {
        errors.push({
          severity: "error",
          code: "UNKNOWN_VAR_REF",
          path: `${path}.choices[${i}].picker.varRef`,
          message: `Pay Money picker references unknown variable "${choice.picker.varRef}".`,
        });
      }
      validateOutcomeBranch(
        choice.resolution,
        `${path}.choices[${i}].resolution`,
        tier,
        declaredVars,
        allowedTokens,
        ctx,
        errors,
        warnings,
      );
    });
  } else {
    errors.push({ severity: "error", code: "INVALID_OUTCOME_KIND", path, message: "Unknown outcome kind." });
  }
}

function optionCanAlwaysBeSelected(opt: EncounterOptionBlueprint): boolean {
  const canDisable = opt.mode === "DISABLED_OR_DEFAULT" || opt.mode === "DISABLED_OR_SPECIAL";
  const hasReqs = (opt.primaryRequirements?.items?.length ?? 0) > 0;
  if (canDisable && hasReqs) {
    return false;
  }
  if (opt.picker?.kind === "PAY_MONEY") {
    const fixedAmt = opt.picker.amount ?? 0;
    if (opt.picker.varRef || fixedAmt > 0) {
      return false;
    }
  }
  if (opt.picker?.kind === "PICK_HELD_ITEM") {
    return false;
  }
  if (opt.picker?.kind === "PICK_PARTY_MON" && (opt.picker.filter?.items?.length ?? 0) > 0) {
    return false;
  }
  if (
    opt.secondaryPicker?.kind === "PAY_MONEY"
    && (opt.secondaryPicker.varRef || (opt.secondaryPicker.amount ?? 0) > 0)
  ) {
    return false;
  }
  if (opt.secondaryPicker?.kind === "PICK_HELD_ITEM") {
    return false;
  }
  if (opt.secondaryPicker?.kind === "PICK_PARTY_MON" && (opt.secondaryPicker.filter?.items?.length ?? 0) > 0) {
    return false;
  }
  return true;
}

export function validateEncounterBlueprint(bp: unknown, ctx?: EncounterValidationContext): EncounterValidationResult {
  const errors: LintIssue[] = [];
  const warnings: LintIssue[] = [];

  if (!isPlainObject(bp)) {
    return {
      ok: false,
      errors: [{ severity: "error", code: "NOT_OBJECT", path: "$", message: "Encounter blueprint must be an object." }],
      warnings,
    };
  }

  const enc = bp as unknown as CustomEncounterBlueprint;

  if (
    typeof enc.id !== "number"
    || !Number.isInteger(enc.id)
    || enc.id < ENCOUNTER_ID_MIN
    || enc.id > ENCOUNTER_ID_MAX
  ) {
    errors.push({
      severity: "error",
      code: "INVALID_ID",
      path: "id",
      message: `Encounter ID must be an integer in reserved range ${ENCOUNTER_ID_MIN}–${ENCOUNTER_ID_MAX}.`,
    });
  }
  if (typeof enc.slug !== "string" || !SLUG_RE.test(enc.slug) || enc.slug.length > 64) {
    errors.push({
      severity: "error",
      code: "INVALID_SLUG",
      path: "slug",
      message: "Slug must be lowercase kebab-case (a-z, 0-9, hyphens), max 64 chars.",
    });
  }
  if (enc.version !== 1) {
    errors.push({
      severity: "error",
      code: "INVALID_VERSION",
      path: "version",
      message: "Blueprint version must be 1.",
    });
  }
  if (typeof enc.title !== "string" || !enc.title.trim()) {
    errors.push({ severity: "error", code: "EMPTY_TITLE", path: "title", message: "Encounter title is required." });
  }
  if (typeof enc.description !== "string" || !enc.description.trim()) {
    errors.push({
      severity: "error",
      code: "EMPTY_DESCRIPTION",
      path: "description",
      message: "Encounter description is required.",
    });
  } else if (enc.description.length > DESCRIPTION_SOFT_MAX) {
    warnings.push({
      severity: "warning",
      code: "DESCRIPTION_LONG",
      path: "description",
      message: `Description is ${enc.description.length} chars (in-game box starts truncating around ${DESCRIPTION_SOFT_MAX}).`,
    });
  }
  if (typeof enc.query !== "string" || !enc.query.trim()) {
    warnings.push({
      severity: "warning",
      code: "EMPTY_QUERY",
      path: "query",
      message: 'Choice query prompt is blank — defaults to "What will you do?" in-game.',
    });
  }

  if (!(ENCOUNTER_TIERS as readonly string[]).includes(enc.tier)) {
    errors.push({
      severity: "error",
      code: "INVALID_TIER",
      path: "tier",
      message: `Tier must be one of: ${ENCOUNTER_TIERS.join(", ")}.`,
    });
  }
  if (
    enc.weightMultiplier !== undefined
    && (typeof enc.weightMultiplier !== "number" || enc.weightMultiplier < 0.25 || enc.weightMultiplier > 3)
  ) {
    errors.push({
      severity: "error",
      code: "INVALID_WEIGHT",
      path: "weightMultiplier",
      message: "Weight multiplier must be between 0.25 and 3.0.",
    });
  }
  if (
    enc.exactWaves !== undefined
    && (!Array.isArray(enc.exactWaves)
      || enc.exactWaves.length > 20
      || enc.exactWaves.some(w => !Number.isInteger(w) || w < 1 || w > 200))
  ) {
    errors.push({
      severity: "error",
      code: "INVALID_EXACT_WAVES",
      path: "exactWaves",
      message: "exactWaves must be up to 20 whole wave numbers between 1 and 200.",
    });
  }
  if (
    !isPlainObject(enc.waveRange)
    || typeof enc.waveRange.min !== "number"
    || typeof enc.waveRange.max !== "number"
    || enc.waveRange.min < 1
    || enc.waveRange.min > enc.waveRange.max
  ) {
    errors.push({
      severity: "error",
      code: "INVALID_WAVE_RANGE",
      path: "waveRange",
      message: "waveRange must have 1 <= min <= max.",
    });
  }
  if (
    typeof enc.maxPerRun !== "number"
    || !Number.isInteger(enc.maxPerRun)
    || enc.maxPerRun < 1
    || enc.maxPerRun > 99
  ) {
    errors.push({
      severity: "error",
      code: "INVALID_MAX_PER_RUN",
      path: "maxPerRun",
      message: "maxPerRun must be an integer between 1 and 99.",
    });
  }
  if (!(BIOME_MODES as readonly string[]).includes(enc.biomeMode)) {
    errors.push({ severity: "error", code: "INVALID_BIOME_MODE", path: "biomeMode", message: "Invalid biomeMode." });
  } else if (enc.biomeMode === "CUSTOM" && (!Array.isArray(enc.biomes) || enc.biomes.length === 0)) {
    errors.push({
      severity: "error",
      code: "EMPTY_CUSTOM_BIOMES",
      path: "biomes",
      message: "Custom biome mode requires selecting at least 1 biome.",
    });
  }

  const declaredVars = new Set<string>();
  const allowedTokens = new Set<string>(BUILTIN_DIALOGUE_TOKENS);
  (enc.variables ?? []).forEach((v, idx) => {
    const vPath = `variables[${idx}]`;
    if (!isPlainObject(v) || typeof v.name !== "string" || !VAR_NAME_RE.test(v.name)) {
      errors.push({
        severity: "error",
        code: "INVALID_VAR_NAME",
        path: vPath,
        message: "Variable name must be alphanumeric/underscore starting with a letter.",
      });
      return;
    }
    if (declaredVars.has(v.name)) {
      errors.push({
        severity: "error",
        code: "DUPLICATE_VAR",
        path: vPath,
        message: `Duplicate variable name "${v.name}".`,
      });
    }
    declaredVars.add(v.name);
    allowedTokens.add(v.name);
  });

  const weatherSeen = new Set<number>();
  validateRequirementGroup(enc.sceneRequirements, "sceneRequirements", 0, declaredVars, errors, warnings, weatherSeen);
  validateRequirementGroup(enc.partyRequirements, "partyRequirements", 0, declaredVars, errors, warnings, weatherSeen);

  if (
    enc.biomeMode === "CUSTOM"
    && Array.isArray(enc.biomes)
    && enc.biomes.length > 0
    && enc.biomes.every(b => HOT_BIOME_IDS.has(b))
    && Array.from(weatherSeen).some(w => COLD_WEATHER_IDS.has(w))
  ) {
    warnings.push({
      severity: "warning",
      code: "IMPOSSIBLE_WEATHER_BIOME",
      path: "sceneRequirements",
      message:
        "Snow/Hail weather requirement with only hot biomes (Volcano/Desert/Badlands/Wasteland) will rarely or never spawn.",
    });
  }

  if (!isPlainObject(enc.stage) || !Array.isArray(enc.stage.actors)) {
    errors.push({
      severity: "error",
      code: "INVALID_STAGE",
      path: "stage",
      message: "Stage config and actors array are required.",
    });
  } else {
    if (enc.stage.actors.length === 0 || enc.stage.actors.length > MAX_ACTORS) {
      errors.push({
        severity: "error",
        code: "INVALID_ACTOR_COUNT",
        path: "stage.actors",
        message: `Stage must have between 1 and ${MAX_ACTORS} actors.`,
      });
    }
    enc.stage.actors.forEach((actor, idx) => {
      const aPath = `stage.actors[${idx}]`;
      if (actor.kind === "species" && !actor.speciesId && !actor.varRef) {
        errors.push({
          severity: "error",
          code: "ACTOR_NO_SPECIES",
          path: aPath,
          message: "Species actor needs a speciesId or varRef.",
        });
      }
      if ("varRef" in actor && actor.varRef && !declaredVars.has(actor.varRef)) {
        errors.push({
          severity: "error",
          code: "UNKNOWN_VAR_REF",
          path: aPath,
          message: `Stage actor references unknown variable "${actor.varRef}".`,
        });
      }
      if (actor.kind === "customTrainer" && !actor.customTrainerKey?.trim()) {
        errors.push({
          severity: "error",
          code: "ACTOR_NO_CUSTOM_TRAINER",
          path: aPath,
          message: "Custom Trainer actor needs a customTrainerKey.",
        });
      }
    });
  }

  collectTokensFromText(enc.title, "title", allowedTokens, errors);
  collectTokensFromText(enc.description, "description", allowedTokens, errors);
  collectTokensFromText(enc.query, "query", allowedTokens, errors);
  (enc.introDialogue ?? []).forEach((beat, i) => {
    collectTokensFromText(beat.text, `introDialogue[${i}].text`, allowedTokens, errors);
    collectTokensFromText(beat.speaker, `introDialogue[${i}].speaker`, allowedTokens, errors);
  });

  if (!Array.isArray(enc.options) || enc.options.length < MIN_OPTIONS || enc.options.length > MAX_OPTIONS) {
    errors.push({
      severity: "error",
      code: "INVALID_OPTION_COUNT",
      path: "options",
      message: `Encounter must have between ${MIN_OPTIONS} and ${MAX_OPTIONS} options.`,
    });
  } else {
    let guaranteedReachableCount = 0;
    enc.options.forEach((opt, idx) => {
      const oPath = `options[${idx}]`;
      if (!(OPTION_MODES as readonly string[]).includes(opt.mode)) {
        errors.push({
          severity: "error",
          code: "INVALID_OPTION_MODE",
          path: `${oPath}.mode`,
          message: "Invalid option mode.",
        });
      }
      if (!(TOOLTIP_MODES as readonly string[]).includes(opt.tooltipMode)) {
        errors.push({
          severity: "error",
          code: "INVALID_TOOLTIP_MODE",
          path: `${oPath}.tooltipMode`,
          message: "Invalid tooltip mode.",
        });
      }
      if (typeof opt.label !== "string" || !opt.label.trim()) {
        errors.push({
          severity: "error",
          code: "EMPTY_OPTION_LABEL",
          path: `${oPath}.label`,
          message: "Option label is required.",
        });
      } else if (opt.label.length > LABEL_SOFT_MAX) {
        warnings.push({
          severity: "warning",
          code: "OPTION_LABEL_LONG",
          path: `${oPath}.label`,
          message: `Option label is ${opt.label.length} chars (button fits ~${LABEL_SOFT_MAX} chars cleanly).`,
        });
      }
      collectTokensFromText(opt.label, `${oPath}.label`, allowedTokens, errors);
      if (opt.tooltipMode === "MANUAL") {
        collectTokensFromText(opt.manualTooltip, `${oPath}.manualTooltip`, allowedTokens, errors);
      }
      collectTokensFromText(opt.disabledTooltip, `${oPath}.disabledTooltip`, allowedTokens, errors);

      validateRequirementGroup(
        opt.primaryRequirements,
        `${oPath}.primaryRequirements`,
        0,
        declaredVars,
        errors,
        warnings,
        new Set(),
      );
      validateRequirementGroup(
        opt.specialRequirements,
        `${oPath}.specialRequirements`,
        0,
        declaredVars,
        errors,
        warnings,
        new Set(),
      );

      if (opt.picker?.kind === "PAY_MONEY" && opt.picker.varRef && !declaredVars.has(opt.picker.varRef)) {
        errors.push({
          severity: "error",
          code: "UNKNOWN_VAR_REF",
          path: `${oPath}.picker.varRef`,
          message: `Pay Money picker references unknown variable "${opt.picker.varRef}".`,
        });
      }
      if (
        opt.secondaryPicker?.kind === "PAY_MONEY"
        && opt.secondaryPicker.varRef
        && !declaredVars.has(opt.secondaryPicker.varRef)
      ) {
        errors.push({
          severity: "error",
          code: "UNKNOWN_VAR_REF",
          path: `${oPath}.secondaryPicker.varRef`,
          message: `Secondary Pay Money picker references unknown variable "${opt.secondaryPicker.varRef}".`,
        });
      }

      validateOutcomeConfig(
        opt.outcome,
        `${oPath}.outcome`,
        enc.tier,
        declaredVars,
        allowedTokens,
        ctx,
        errors,
        warnings,
      );
      if (opt.mode === "DEFAULT_OR_SPECIAL" || opt.mode === "DISABLED_OR_SPECIAL") {
        if (opt.specialOutcome) {
          validateOutcomeConfig(
            opt.specialOutcome,
            `${oPath}.specialOutcome`,
            enc.tier,
            declaredVars,
            allowedTokens,
            ctx,
            errors,
            warnings,
          );
        } else {
          warnings.push({
            severity: "warning",
            code: "MISSING_SPECIAL_OUTCOME",
            path: `${oPath}.specialOutcome`,
            message: `Option mode is ${opt.mode} but has no specialOutcome defined (will reuse base outcome).`,
          });
        }
      }

      if (optionCanAlwaysBeSelected(opt)) {
        guaranteedReachableCount++;
      }
    });

    if (guaranteedReachableCount === 0) {
      errors.push({
        severity: "error",
        code: "SOFT_LOCK_NO_FALLBACK",
        path: "options",
        message:
          "Soft-lock risk: every option can be disabled or blocked (e.g., player has 0₽ or lacks required party type/item). Keep at least 1 unconditioned fallback option (e.g. Leave).",
      });
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function validateCustomEncountersMap(map: unknown, ctx?: EncounterValidationContext): EncounterValidationResult {
  const errors: LintIssue[] = [];
  const warnings: LintIssue[] = [];

  if (!isPlainObject(map)) {
    return {
      ok: false,
      errors: [
        { severity: "error", code: "NOT_OBJECT", path: "$", message: "Custom encounters file must be a JSON object." },
      ],
      warnings,
    };
  }

  const seenIds = new Map<number, string>();
  for (const [key, entry] of Object.entries(map)) {
    const res = validateEncounterBlueprint(entry, ctx);
    for (const err of res.errors) {
      errors.push({ ...err, path: `${key}.${err.path}` });
    }
    for (const warn of res.warnings) {
      warnings.push({ ...warn, path: `${key}.${warn.path}` });
    }
    if (isPlainObject(entry)) {
      if (entry.slug !== key) {
        errors.push({
          severity: "error",
          code: "KEY_SLUG_MISMATCH",
          path: `${key}.slug`,
          message: `Map key "${key}" must match blueprint slug "${String(entry.slug)}".`,
        });
      }
      if (typeof entry.id === "number") {
        const existing = seenIds.get(entry.id);
        if (existing) {
          errors.push({
            severity: "error",
            code: "DUPLICATE_ID",
            path: `${key}.id`,
            message: `Encounter ID ${entry.id} is already used by "${existing}".`,
          });
        } else {
          seenIds.set(entry.id, key);
        }
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function validateCustomEncountersDelta(
  delta: unknown,
  existing?: CustomEncountersFile,
  ctx?: EncounterValidationContext,
): { ok: true } | { ok: false; error: string } {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object keyed by encounter slug" };
  }
  const merged: Record<string, unknown> = { ...(existing ?? {}) };
  for (const [slug, val] of Object.entries(delta)) {
    if (!SLUG_RE.test(slug) || slug.length > 64) {
      return { ok: false, error: `invalid encounter slug "${slug}"` };
    }
    if (val === null) {
      delete merged[slug];
      continue;
    }
    const single = validateEncounterBlueprint(val, ctx);
    if (!single.ok) {
      const first = single.errors[0];
      return { ok: false, error: `${slug}: ${first.path} — ${first.message}` };
    }
    if ((val as CustomEncounterBlueprint).slug !== slug) {
      return { ok: false, error: `${slug}: blueprint.slug must match map key` };
    }
    merged[slug] = val;
  }

  const ids = new Map<number, string>();
  for (const [slug, bp] of Object.entries(merged)) {
    if (!isPlainObject(bp) || typeof bp.id !== "number") {
      continue;
    }
    const prev = ids.get(bp.id);
    if (prev && prev !== slug) {
      return { ok: false, error: `duplicate encounter ID ${bp.id} between "${prev}" and "${slug}"` };
    }
    ids.set(bp.id, slug);
  }
  return { ok: true };
}
