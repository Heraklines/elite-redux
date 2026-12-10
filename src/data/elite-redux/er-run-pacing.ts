import {
  earlyMovePowerMult,
  type ResolvedPacing,
  SPRINT_STORY_SOURCE_WAVES,
  sprintVoucherCreditStep,
} from "#data/elite-redux/timeline-studio/er-timeline-core";
import { getActiveTimeline } from "#data/elite-redux/timeline-studio/er-timeline-runtime";
import { GameModes } from "#enums/game-modes";

export type ErRunPacing = "normal" | "sprint";

/** Locked structure (final wave, progression scale, checkpoints) plus the Timeline Studio's resolved rules. */
export type ErRunPacingProfile = Readonly<ResolvedPacing>;

let currentPacing: ErRunPacing = "normal";
let sprintVoucherCredit = 0;

export function getErRunPacing(): ErRunPacing {
  return currentPacing;
}

export function setErRunPacing(pacing: ErRunPacing): void {
  currentPacing = pacing === "sprint" ? "sprint" : "normal";
}

export function resetErRunPacing(): void {
  currentPacing = "normal";
  sprintVoucherCredit = 0;
}

export function resetErSprintVoucherCredit(): void {
  sprintVoucherCredit = 0;
}

export function getErSprintVoucherCredit(): number {
  return sprintVoucherCredit;
}

export function restoreErSprintVoucherCredit(credit?: number): void {
  sprintVoucherCredit = Number.isFinite(credit) ? Math.max(0, Math.min(0.999, credit!)) : 0;
}

/** Whether the Timeline Studio's opt-in Sprint trainer-voucher add-on is active (default off). */
export function isErSprintVoucherCreditAdditive(): boolean {
  return getActiveTimeline().pacing.sprintVoucherCredit.mode === "additive";
}

export function addErSprintTrainerVoucherCredit(
  difficulty: "youngster" | "ace" | "elite" | "hell" | "mystery",
): number {
  const step = sprintVoucherCreditStep(sprintVoucherCredit, difficulty, getActiveTimeline());
  sprintVoucherCredit = step.credit;
  return step.awards;
}

export function isErSprintRun(): boolean {
  return currentPacing === "sprint";
}

/** Modes that share Classic's full run structure and may opt into Sprint pacing. */
export function supportsErSprintPacing(modeId: GameModes): boolean {
  return modeId === GameModes.CLASSIC || modeId === GameModes.CHALLENGE || modeId === GameModes.FUN;
}

export function isErSprintMode(modeId: GameModes): boolean {
  return supportsErSprintPacing(modeId) && isErSprintRun();
}

export function getErRunPacingProfile(pacing: ErRunPacing = currentPacing): ErRunPacingProfile {
  return getActiveTimeline().pacing[pacing];
}

export function getErFinalWave(): number {
  return getErRunPacingProfile().finalWave;
}

export function getErProgressionWave(runWave: number): number {
  return Math.max(1, Math.floor(runWave)) * getErRunPacingProfile().progressionScale;
}

/**
 * Scale resolved move power from the Timeline's start percent on wave 1 to full power at the pacing cap.
 * Showdown's single level-100 duel is exempt (Appendix A3): it always deals full power.
 */
export function getErEarlyWaveMovePowerMultiplier(
  runWave: number,
  pacing: ErRunPacing = currentPacing,
  modeId?: GameModes,
): number {
  return earlyMovePowerMult(runWave, modeId === GameModes.SHOWDOWN ? "showdown" : "classic", pacing, getActiveTimeline());
}

export function getErCheckpointInterval(): number {
  return getErRunPacingProfile().checkpointInterval;
}

export function isErCheckpointWave(runWave: number): boolean {
  return runWave > 0 && runWave % getErCheckpointInterval() === 0;
}

export function isErChapterStartWave(runWave: number): boolean {
  return runWave > 0 && (runWave - 1) % getErCheckpointInterval() === 0;
}

export function getErChapterSlot(runWave: number): number {
  return ((Math.max(1, runWave) - 1) % getErCheckpointInterval()) + 1;
}

export function isErMajorCheckpointWave(runWave: number): boolean {
  return runWave > 0 && runWave % getErRunPacingProfile().majorCheckpointInterval === 0;
}

export function getErMysteryEncounterTarget(pacing: ErRunPacing = currentPacing): number {
  return getErRunPacingProfile(pacing).mysteryEncounterTarget;
}

export function getErMysteryEncounterLegalWaves(pacing: ErRunPacing = currentPacing): [number, number] {
  return [1, getErRunPacingProfile(pacing).mysteryEncounterMaxWave];
}

export function getErFinaleRoutingStartWave(pacing: ErRunPacing = currentPacing): number {
  return getErRunPacingProfile(pacing).finaleRoutingStartWave;
}

/** Gym spacing for Classic-family runs (Endless/Daily keep the engine's fixed 30). */
export function getErGymInterval(pacing: ErRunPacing = currentPacing): number {
  return getErRunPacingProfile(pacing).gymInterval;
}

/** Return the original Classic story-wave identity for authored reward/seed data. */
export function getErStorySourceWave(runWave: number): number {
  return isErSprintRun() ? (SPRINT_STORY_SOURCE_WAVES[runWave] ?? runWave) : runWave;
}
