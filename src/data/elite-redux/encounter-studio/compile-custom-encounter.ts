/**
 * Mystery Encounter Studio v1 — Declarative Blueprint → Runtime MysteryEncounter Compiler.
 *
 * Strictly adheres to the Co-op-safe 4-stage pipeline:
 *   Pre-Option Picker (cancellable)
 *     → Deterministic Effects
 *     → Optional Battle (with Battle Twists + Split Outcomes)
 *     → Reward Surface / Clean Exit
 */

import { globalScene } from "#app/global-scene";
import { Challenges } from "#enums/challenges";
import { GameModes } from "#enums/game-modes";
import { MysteryEncounterMode } from "#enums/mystery-encounter-mode";
import { MysteryEncounterOptionMode } from "#enums/mystery-encounter-option-mode";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import type { MysteryEncounterType } from "#enums/mystery-encounter-type";
import type { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterBuilder } from "#mystery-encounters/mystery-encounter";
import type { OptionTextDisplay } from "#mystery-encounters/mystery-encounter-dialogue";
import type { MysteryEncounterOption } from "#mystery-encounters/mystery-encounter-option";
import { MysteryEncounterOptionBuilder } from "#mystery-encounters/mystery-encounter-option";
import { WaveRangeRequirement } from "#mystery-encounters/mystery-encounter-requirements";
import {
  doTrainerExclamation,
  handleMysteryEncounterBattleFailed,
  handleMysteryEncounterVictory,
  initSubsequentOptionSelect,
  leaveEncounterWithoutBattle,
  transitionMysteryEncounterIntroVisuals,
} from "#mystery-encounters/utils/encounter-phase-utils";
import { randSeedInt } from "#utils/common";
import {
  type CustomEncounterBlueprint,
  deriveOptionTooltip,
  type EncounterOptionBlueprint,
  MAX_SUB_CHOICE_DEPTH,
  type OptionOutcomeConfig,
  type OutcomeBranch,
} from "./encounter-blueprint";
import {
  applyRewardSurface,
  ensureRuntimeState,
  executeEffects,
  launchEncounterBattle,
  launchGauntletNextWave,
  playDialogueBeats,
  resolveStageSpriteConfigs,
  restoreStashedTrialParty,
  rollEncounterVariables,
  runPreOptionPicker,
} from "./encounter-effects-runtime";
import {
  compileGroupAsSceneRequirement,
  compileRequirementGroupSplit,
  ExactWaveRequirement,
} from "./encounter-requirements-compiler";

const TIER_MAP: Record<CustomEncounterBlueprint["tier"], MysteryEncounterTier> = {
  COMMON: MysteryEncounterTier.COMMON,
  GREAT: MysteryEncounterTier.GREAT,
  ULTRA: MysteryEncounterTier.ULTRA,
  ROGUE: MysteryEncounterTier.ROGUE,
};

const OPTION_MODE_MAP: Record<EncounterOptionBlueprint["mode"], MysteryEncounterOptionMode> = {
  DEFAULT: MysteryEncounterOptionMode.DEFAULT,
  DISABLED_OR_DEFAULT: MysteryEncounterOptionMode.DISABLED_OR_DEFAULT,
  DEFAULT_OR_SPECIAL: MysteryEncounterOptionMode.DEFAULT_OR_SPECIAL,
  DISABLED_OR_SPECIAL: MysteryEncounterOptionMode.DISABLED_OR_SPECIAL,
};

function mapDisallowedGameModes(keys: string[] | undefined): GameModes[] {
  if (!keys || keys.length === 0) {
    return [];
  }
  const rec = GameModes as unknown as Record<string, GameModes | undefined>;
  return keys.map(k => rec[k]).filter((v): v is GameModes => typeof v === "number");
}

function mapDisallowedChallenges(keys: string[] | undefined): Challenges[] {
  if (!keys || keys.length === 0) {
    return [];
  }
  const rec = Challenges as unknown as Record<string, Challenges | undefined>;
  return keys.map(k => rec[k]).filter((v): v is Challenges => typeof v === "number");
}

async function executeOutcomeBranch(branch: OutcomeBranch, encounter: MysteryEncounter): Promise<void> {
  await playDialogueBeats(branch.dialogue);
  await executeEffects(branch.effects, encounter);

  if (branch.battle) {
    await transitionMysteryEncounterIntroVisuals(true, true);
    await launchEncounterBattle(branch.battle, encounter);
    return;
  }

  if (branch.rewards) {
    encounter.encounterMode = MysteryEncounterMode.NO_BATTLE;
    applyRewardSurface(branch.rewards, encounter);
    handleMysteryEncounterVictory(false);
    return;
  }

  if (branch.leaveWithoutBattle !== false) {
    leaveEncounterWithoutBattle(true);
  }
}

async function resolveOptionOutcome(outcome: OptionOutcomeConfig, encounter: MysteryEncounter): Promise<void> {
  if (outcome.kind === "DIRECT") {
    await executeOutcomeBranch(outcome.branch, encounter);
    return;
  }

  if (outcome.kind === "WEIGHTED_RNG") {
    const entries = outcome.entries;
    if (entries.length === 0) {
      leaveEncounterWithoutBattle(true);
      return;
    }
    const total = entries.reduce((sum, e) => sum + Math.max(0, e.weight), 0) || 100;
    let roll = randSeedInt(Math.max(1, Math.round(total)));
    let picked = entries.at(-1);
    for (const entry of entries) {
      roll -= entry.weight;
      if (roll < 0) {
        picked = entry;
        break;
      }
    }
    await executeOutcomeBranch(picked.branch, encounter);
    return;
  }

  if (outcome.kind === "SUB_CHOICE") {
    const state = ensureRuntimeState(encounter);
    const maxDepth = Math.min(MAX_SUB_CHOICE_DEPTH, Math.max(1, outcome.maxDepth ?? 3));

    const openSubMenu = (): void => {
      const subOptions: MysteryEncounterOption[] = outcome.choices.map(choice => {
        const hasSubReqs = Boolean(choice.requirements?.items && choice.requirements.items.length > 0);
        const subMode = hasSubReqs
          ? MysteryEncounterOptionMode.DISABLED_OR_DEFAULT
          : MysteryEncounterOptionMode.DEFAULT;
        const subBuilder = MysteryEncounterOptionBuilder.newOptionWithMode(subMode);

        if (hasSubReqs) {
          const split = compileRequirementGroupSplit(choice.requirements);
          for (const sr of split.sceneReqs) {
            subBuilder.withSceneRequirement(sr);
          }
          for (const pr of split.partyReqs) {
            subBuilder.withPrimaryPokemonRequirement(pr);
          }
        }

        const dialogue: OptionTextDisplay = {
          buttonLabel: choice.label,
        };
        if (choice.tooltip) {
          dialogue.buttonTooltip = choice.tooltip;
        }
        if (choice.disabledTooltip?.trim()) {
          dialogue.disabledButtonTooltip = choice.disabledTooltip.trim();
        }
        subBuilder.withDialogue(dialogue);

        if (choice.picker && choice.picker.kind !== "NONE") {
          subBuilder.withPreOptionPhase(async () => {
            const curEnc = globalScene.currentBattle.mysteryEncounter!;
            return runPreOptionPicker(choice.picker, curEnc, false);
          });
        }

        return subBuilder
          .withOptionPhase(async () => {
            state.subChoiceDepth++;
            const canLoop =
              choice.continueLoop === true && state.subChoiceDepth < maxDepth && !choice.resolution.battle;
            if (canLoop) {
              await playDialogueBeats(choice.resolution.dialogue);
              await executeEffects(choice.resolution.effects, encounter);
              if (choice.resolution.rewards) {
                applyRewardSurface(choice.resolution.rewards, encounter);
              }
              openSubMenu();
              return true;
            }
            await executeOutcomeBranch(choice.resolution, encounter);
            return true;
          })
          .build();
      });

      encounter.options = subOptions as MysteryEncounter["options"];
      initSubsequentOptionSelect({
        prompt: outcome.prompt || "What will you do next?",
        options: subOptions,
      } as unknown as Parameters<typeof initSubsequentOptionSelect>[0]);
    };

    openSubMenu();
  }
}

function buildOption(opt: EncounterOptionBlueprint): MysteryEncounterOption {
  const mode = OPTION_MODE_MAP[opt.mode] ?? MysteryEncounterOptionMode.DEFAULT;
  const builder = MysteryEncounterOptionBuilder.newOptionWithMode(mode);

  const primary = compileRequirementGroupSplit(opt.primaryRequirements);
  for (const sr of primary.sceneReqs) {
    builder.withSceneRequirement(sr);
  }
  for (const pr of primary.partyReqs) {
    builder.withPrimaryPokemonRequirement(pr);
  }

  const specialReq = compileGroupAsSceneRequirement(opt.specialRequirements);
  if (
    specialReq
    && (opt.mode === "DEFAULT_OR_SPECIAL" || opt.mode === "DISABLED_OR_SPECIAL")
    && (!opt.primaryRequirements || opt.primaryRequirements.items.length === 0)
    && opt.mode === "DISABLED_OR_SPECIAL"
  ) {
    builder.withSceneRequirement(specialReq);
  }

  const baseTooltip = deriveOptionTooltip(opt, false);
  const dialogue: OptionTextDisplay = {
    buttonLabel: opt.label,
    buttonTooltip: baseTooltip,
  };
  if (opt.disabledTooltip?.trim()) {
    dialogue.disabledButtonTooltip = opt.disabledTooltip.trim();
  }
  builder.withDialogue(dialogue);

  const hasPrimaryPicker = Boolean(opt.picker && opt.picker.kind !== "NONE");
  const hasSecondaryPicker = Boolean(opt.secondaryPicker && opt.secondaryPicker.kind !== "NONE");
  if (hasPrimaryPicker || hasSecondaryPicker) {
    builder.withPreOptionPhase(async () => {
      const encounter = globalScene.currentBattle.mysteryEncounter!;
      if (hasPrimaryPicker) {
        const ok1 = await runPreOptionPicker(opt.picker, encounter, false);
        if (!ok1) {
          return false;
        }
      }
      if (hasSecondaryPicker) {
        const ok2 = await runPreOptionPicker(opt.secondaryPicker, encounter, true);
        if (!ok2) {
          return false;
        }
      }
      return true;
    });
  }

  return builder
    .withOptionPhase(async () => {
      const encounter = globalScene.currentBattle.mysteryEncounter!;
      const useSpecial =
        (opt.mode === "DEFAULT_OR_SPECIAL" || opt.mode === "DISABLED_OR_SPECIAL")
        && Boolean(opt.specialOutcome)
        && (!specialReq || specialReq.meetsRequirement());
      const chosenOutcome = useSpecial && opt.specialOutcome ? opt.specialOutcome : opt.outcome;
      await resolveOptionOutcome(chosenOutcome, encounter);
      return true;
    })
    .build();
}

export function compileCustomEncounter(bp: CustomEncounterBlueprint): MysteryEncounter {
  let builder = MysteryEncounterBuilder.withEncounterType(bp.id as MysteryEncounterType)
    .withEncounterTier(TIER_MAP[bp.tier] ?? MysteryEncounterTier.COMMON)
    .withMaxAllowedEncounters(Math.max(1, bp.maxPerRun ?? 1))
    .withCatchAllowed(bp.catchAllowed ?? true)
    .withFleeAllowed(bp.fleeAllowed ?? true)
    .withAutoHideIntroVisuals(bp.stage.autoHideIntroVisuals ?? true)
    .withEnterIntroVisualsFromRight(bp.stage.enterFromRight ?? false)
    .withSceneRequirement(new WaveRangeRequirement([bp.waveRange.min, bp.waveRange.max]))
    .withTitle(bp.title?.trim() || "Mysterious Event")
    .withDescription(bp.description?.trim() || "Something unusual unfolds ahead.")
    .withQuery(bp.query?.trim() || "What will you do?")
    .withIntroDialogue(
      (bp.introDialogue ?? []).map(b => (b.speaker ? { speaker: b.speaker, text: b.text } : { text: b.text })),
    )
    .withIntroSpriteConfigs([]);

  if (bp.exactWaves && bp.exactWaves.length > 0) {
    builder = builder.withSceneRequirement(new ExactWaveRequirement(bp.exactWaves));
  }

  const disallowedModes = mapDisallowedGameModes(bp.disallowedModes);
  if (disallowedModes.length > 0) {
    builder = builder.withDisallowedGameModes(...disallowedModes);
  }
  const disallowedChallenges = mapDisallowedChallenges(bp.disallowedChallenges);
  if (disallowedChallenges.length > 0) {
    builder = builder.withDisallowedChallenges(...disallowedChallenges);
  }

  const sceneSplit = compileRequirementGroupSplit(bp.sceneRequirements);
  for (const sr of sceneSplit.sceneReqs) {
    builder = builder.withSceneRequirement(sr);
  }
  for (const pr of sceneSplit.partyReqs) {
    builder = builder.withPrimaryPokemonRequirement(pr);
  }

  const partySplit = compileRequirementGroupSplit(bp.partyRequirements);
  for (const sr of partySplit.sceneReqs) {
    builder = builder.withSceneRequirement(sr);
  }
  for (const pr of partySplit.partyReqs) {
    builder = builder.withPrimaryPokemonRequirement(pr);
  }

  builder = builder.withOnInit(() => {
    const encounter = globalScene.currentBattle.mysteryEncounter!;
    rollEncounterVariables(bp, encounter);
    encounter.spriteConfigs = resolveStageSpriteConfigs(bp, encounter);
    const state = ensureRuntimeState(encounter);
    state.subChoiceDepth = 0;
    state.selectedOutcomeBattle = false;
    return true;
  });

  builder = builder.withOnVisualsStart(() => {
    if (bp.stage.bgm) {
      try {
        globalScene.playBgm(bp.stage.bgm);
      } catch {
        // ignore missing bgm
      }
    }
    if (bp.stage.stageTint && /^#[0-9a-f]{6}$/i.test(bp.stage.stageTint)) {
      try {
        const tintHex = Number.parseInt(bp.stage.stageTint.slice(1), 16);
        const bg = (globalScene as unknown as { arenaBg?: { setTint?: (c: number) => void } }).arenaBg;
        bg?.setTint?.(tintHex);
      } catch {
        // ignore in headless/unit tests
      }
    }
    if (bp.stage.ambientVfx?.animSourceMoveId) {
      try {
        const sc = globalScene as unknown as {
          playSound?: (key: string) => void;
          cameras?: { main?: { flash?: (d: number, r: number, g: number, b: number) => void } };
        };
        if (bp.stage.ambientVfx.recolor?.tintHex && /^#[0-9a-f]{6}$/i.test(bp.stage.ambientVfx.recolor.tintHex)) {
          const hex = bp.stage.ambientVfx.recolor.tintHex;
          sc.cameras?.main?.flash?.(
            320,
            Number.parseInt(hex.slice(1, 3), 16),
            Number.parseInt(hex.slice(3, 5), 16),
            Number.parseInt(hex.slice(5, 7), 16),
          );
        }
      } catch {
        // ignore in headless/unit tests
      }
    }
    if (bp.stage.introCue === "EXCLAMATION") {
      try {
        doTrainerExclamation();
      } catch {
        // ignore in headless/unit tests
      }
    } else if (bp.stage.introCue === "CRY_FIRST_MON") {
      const firstMon = globalScene.currentBattle.mysteryEncounter?.spriteConfigs.find(s => s.isPokemon && s.species);
      if (firstMon?.species) {
        try {
          globalScene.playSound(`cry/${firstMon.species}`);
        } catch {
          // ignore if sound missing
        }
      }
    }
    return true;
  });

  for (const opt of bp.options) {
    builder = builder.withOption(buildOption(opt)) as typeof builder;
  }

  const compiled = (builder as unknown as { build(): MysteryEncounter }).build();

  // Post-battle Multi-Round Gauntlet Advancer + Split Victory Handler (Win KO vs Win Catch) + Party Restore
  compiled.doContinueEncounter = async () => {
    const encounter = globalScene.currentBattle.mysteryEncounter!;
    const state = ensureRuntimeState(encounter);
    const activeBattle = state.activeBattle;

    const nextIdx = state.gauntletIndex ?? 0;
    if (activeBattle?.gauntlet && nextIdx < activeBattle.gauntlet.length) {
      const nextWave = activeBattle.gauntlet[nextIdx];
      state.gauntletIndex = nextIdx + 1;
      encounter.continuousEncounter = true;
      await launchGauntletNextWave(activeBattle, nextWave, encounter);
      return;
    }

    restoreStashedTrialParty(encounter);
    encounter.continuousEncounter = false;

    if (activeBattle) {
      const battle = globalScene.currentBattle;
      const wasCaught =
        Boolean((battle as unknown as { lastEnemyCaught?: boolean }).lastEnemyCaught)
        || battle.enemyParty.some(e => e && (e as unknown as { isCaught?: boolean }).isCaught === true);
      const resolution = wasCaught && activeBattle.onWinCatch ? activeBattle.onWinCatch : activeBattle.onWinKO;

      if (resolution) {
        if (resolution.expMultiplier !== undefined) {
          encounter.expMultiplier = resolution.expMultiplier;
        }
        await playDialogueBeats(resolution.dialogue);
        await executeEffects(resolution.effects, encounter);
        if (resolution.rewards) {
          applyRewardSurface(resolution.rewards, encounter);
        }
      }
    }

    handleMysteryEncounterVictory(false);
  };

  // Non-Lethal Sparring & Guaranteed 1v1 Party Restore on Battle Loss
  compiled.onGameOver = () => {
    const encounter = globalScene.currentBattle?.mysteryEncounter;
    if (!encounter) {
      return true;
    }
    const state = ensureRuntimeState(encounter);
    restoreStashedTrialParty(encounter);

    const activeBattle = state.activeBattle;
    if (!activeBattle?.twists?.nonLethalSpar) {
      return true;
    }

    for (const p of globalScene.getPlayerParty()) {
      if (p.isFainted()) {
        p.hp = 1;
        p.resetStatus(true, false, false);
      }
    }

    encounter.continuousEncounter = false;
    const lossRes = activeBattle.onLossOrFlee;
    if (lossRes) {
      void (async () => {
        await playDialogueBeats(lossRes.dialogue);
        await executeEffects(lossRes.effects, encounter);
        if (lossRes.rewards) {
          applyRewardSurface(lossRes.rewards, encounter);
        }
      })();
    }

    handleMysteryEncounterBattleFailed(true);
    return false;
  };

  return compiled;
}
