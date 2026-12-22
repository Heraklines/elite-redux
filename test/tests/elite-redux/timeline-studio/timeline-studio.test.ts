/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Mode & Run Timeline Studio (Option A) - Phase 0 contract (design §3.4 / §8.4):
//   - golden parity: the pure core with `{ schema: 1 }` and the rewired runtime both reproduce the fixture
//     captured from the pre-studio baseline (golden-parity.json), apart from the Appendix A1 Fun fix;
//   - the runtime follows a non-trivial override exactly as the core resolves it;
//   - shipped defaults raise 0 errors and only the two baseline Sprint W96 chapter-start warnings;
//   - hashing, save-pin round-trip, Daily UTC rollover, co-op content parity (timeline + biome);
//   - Appendix A1 (Fun + Sprint), A2 (Daily state leak), A3 (Showdown move power);
//   - the editor / AI container bundles and catalogs match the committed copies.

import { getGameMode } from "#app/game-mode";
import {
  COOP_CAP_BIOME_OVERRIDES_PREFIX,
  COOP_CAP_TIMELINE_OVERRIDES_PREFIX,
  clearNegotiatedCoopCapabilities,
  describeCoopContentParityMismatch,
  findCoopContentParityMismatches,
} from "#data/elite-redux/coop/coop-capabilities";
import {
  type CoopResumeSessionSummary,
  coopResumeCommitmentMatches,
  deriveCoopResumeCommitment,
} from "#data/elite-redux/coop/coop-resume-marker";
import { CoopSessionController } from "#data/elite-redux/coop/coop-session-controller";
import { COOP_PROTOCOL_VERSION, createLoopbackPair } from "#data/elite-redux/coop/coop-transport";
import { ER_BALANCE_KNOB_BY_KEY } from "#data/elite-redux/er-balance-knobs";
import { setErBalanceTuningForTesting } from "#data/elite-redux/er-balance-tuning";
import { ER_TRAINER_CADENCE } from "#data/elite-redux/er-battle-frequency";
import { ER_CUSTOM_TRAINER_SPAWN_CONFIG_DEFAULT } from "#data/elite-redux/er-custom-trainers";
import { ghostWavesForCurrentRun } from "#data/elite-redux/er-ghost-waves";
import {
  getErDifficulty,
  resetErDifficulty,
  resetErRunStateForDaily,
  setErDifficulty,
} from "#data/elite-redux/er-run-difficulty";
import {
  addErSprintTrainerVoucherCredit,
  getErEarlyWaveMovePowerMultiplier,
  getErRunPacing,
  getErSprintVoucherCredit,
  getErStorySourceWave,
  isErSprintVoucherCreditAdditive,
  resetErRunPacing,
  setErRunPacing,
} from "#data/elite-redux/er-run-pacing";
import { setErTrainerTuningForTesting } from "#data/elite-redux/er-trainer-tuning";
import {
  CLASSIC_FIXED_BATTLES,
  cadenceForcesTrainer,
  computeTimelineHash,
  DEFAULT_TIMELINE_KNOBS,
  DEFAULT_TRAINER_CADENCE,
  type ErModeTimelineOverrides,
  earlyMovePowerMult,
  extraRivalsFor,
  finaleStartFor,
  ghostWavesFor,
  hellHandicapAt,
  isBossWave,
  isTrainerBossWave,
  isWaveFinal,
  knobsFromSources,
  meLegalWaves,
  meTarget,
  mirrorToSprint,
  normalizeTimelineOverrides,
  progressionWave,
  type ResolvedTimeline,
  resolveDailyPayload,
  resolveTimeline,
  rewardTierAt,
  rivalSequence,
  SPRINT_STORY_SOURCE_WAVES,
  solveLevelCurve,
  stampTimelineDailyMeta,
  TIMELINE_BALANCE_KEYS,
  TIMELINE_MODES,
  type TimelineCtx,
  type TimelineDifficulty,
  type TimelinePacing,
  validateTimelineCollisions,
  validateTimelineOverridesDelta,
  waveLegality,
  youngsterFreeInnateSlots,
} from "#data/elite-redux/timeline-studio/er-timeline-core";
import {
  getActiveTimeline,
  getErTimelineHash,
  getErTimelinePinHash,
  getErTimelineSaveData,
  pinErTimelineForRun,
  restoreErTimelinePin,
  setErTimelineOverridesForTesting,
} from "#data/elite-redux/timeline-studio/er-timeline-runtime";
import { computeBiomeBundleHash } from "#data/elite-redux/world-studio/er-world-core";
import { ClassicFixedBossWaves } from "#enums/fixed-boss-waves";
import { GameModes } from "#enums/game-modes";
import {
  buildTimelineCatalogs,
  bundleTimelineCore,
  TIMELINE_BUNDLE_FILES,
  TIMELINE_CATALOG_FILES,
} from "#test/tests/elite-redux/tools/timeline-bundle";
import { classicFixedBattles, sprintFixedBattles } from "#trainers/fixed-battle-configs";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import shippedTimelineJson from "../../../../src/data/elite-redux/er-mode-timeline-overrides.json";
import trainerTuningJson from "../../../../src/data/elite-redux/er-trainer-tuning.json";
import goldenFixture from "./golden-parity.json";
import {
  CAPTURE_DIFFICULTIES,
  CAPTURE_PACINGS,
  captureLiveTimeline,
  type LiveTimelineCapture,
} from "./live-timeline-capture";

const SHIPPED_KNOBS = knobsFromSources({
  trainerFrequency: trainerTuningJson.frequency,
  ctrConfig: { windowSize: 18, windowChancePct: 55 },
});

/**
 * The er-trainer-tuning.json frequency block in force when golden-parity.json was captured (Elite cadence 5).
 * Golden tests pin it (and default balance knobs) so later editor tuning saves never move the fixture.
 */
const GOLDEN_TRAINER_FREQUENCY = { elite: { trainerCadence: 5 }, hell: {} };
const GOLDEN_KNOBS = knobsFromSources({ trainerFrequency: GOLDEN_TRAINER_FREQUENCY });

/** The core's view of the same capture shape (pure; no runtime state). */
function captureCoreTimeline(r: ResolvedTimeline): LiveTimelineCapture {
  const out: LiveTimelineCapture = {};
  for (const pacing of CAPTURE_PACINGS as TimelinePacing[]) {
    const final = pacing === "sprint" ? 100 : 200;
    const waves = Array.from({ length: final }, (_, i) => i + 1);
    const ctx = (seedB: boolean): TimelineCtx => ({ mode: "classic", pacing, difficulty: "ace", seedB });
    const movePower: number[] = [];
    for (const w of waves) {
      const mult = earlyMovePowerMult(w, "classic", pacing, r);
      if (mult >= 1) {
        break;
      }
      movePower.push(Math.round(mult * 1e6) / 1e6);
    }
    const rewardTierStarts: number[] = [];
    let lastTier = 0;
    for (const w of waves) {
      const tier = rewardTierAt(w, pacing, DEFAULT_TIMELINE_KNOBS);
      if (tier !== lastTier) {
        rewardTierStarts.push(w);
        lastTier = tier;
      }
    }
    const modes: LiveTimelineCapture[string]["modes"] = {};
    for (const mode of TIMELINE_MODES) {
      const finalWaves: number[] = [];
      for (let w = 1; w <= 500; w++) {
        if (isWaveFinal(w, mode, pacing)) {
          finalWaves.push(w);
        }
      }
      modes[mode] = { finalWaves, meWindow: meLegalWaves(mode, pacing, r) };
    }
    const difficulties: LiveTimelineCapture[string]["difficulties"] = {};
    for (const difficulty of CAPTURE_DIFFICULTIES as TimelineDifficulty[]) {
      const ghostWaves = ghostWavesFor(r, pacing, difficulty);
      difficulties[difficulty] = {
        ghostWaves: [...ghostWaves],
        ghostIndex: ghostWaves.map((w, i) => [w, i]),
        extraRivals: extraRivalsFor(r, pacing, difficulty).map(e => [e.wave, e.stage]),
        rivalSequence: rivalSequence(r, pacing, difficulty).map(e => [e.wave, e.stage]),
        forcedCadenceWaves: waves.filter(w => cadenceForcesTrainer(w, r, pacing, difficulty, GOLDEN_KNOBS)),
        hellHandicap:
          difficulty === "hell"
            ? waves
                .map(w => [w, hellHandicapAt(progressionWave(w, pacing), r)] as [number, number])
                .filter(([, h]) => h !== 0)
            : [],
        youngsterInnates: Array.from({ length: 100 }, (_, i) =>
          difficulty === "youngster" ? youngsterFreeInnateSlots(i + 1, r) : 0,
        ),
      };
    }
    out[pacing] = {
      final,
      gymInterval: r.pacing[pacing].gymInterval,
      meTarget: meTarget("classic", pacing, r),
      finaleRoutingStartWave: finaleStartFor(pacing, r),
      lateZoneStart: finaleStartFor(pacing, r),
      movePower,
      rewardTierStarts,
      gymBoss: {
        seedA: waves.filter(w => isTrainerBossWave(w, ctx(false), r)),
        seedB: waves.filter(w => isTrainerBossWave(w, ctx(true), r)),
      },
      boss: waves.filter(w => isBossWave(w, "classic", pacing)),
      modes,
      difficulties,
    };
  }
  return out;
}

/** The baseline fixture with the Appendix A1 fix applied (Fun follows Sprint: final W100, ME window 1..90). */
function expectedGolden(): LiveTimelineCapture {
  // JSON imports widen tuples to number[][]; the fixture was written by captureLiveTimeline itself.
  const fixture: LiveTimelineCapture = JSON.parse(JSON.stringify(goldenFixture));
  fixture.sprint.modes.fun = { finalWaves: [100], meWindow: [1, 90] };
  return fixture;
}

const NON_TRIVIAL_OVERRIDE: ErModeTimelineOverrides = {
  schema: 1,
  schedules: {
    ghostWaves: { normal: { hell: [63, 87, 113, 137, 153, 176, 178, 192] }, sprint: { elite: [44, 69, 79] } },
    extraRivals: {
      normal: {
        elite: [
          { wave: 42, stage: "RIVAL_2" },
          { wave: 72, stage: "RIVAL_3" },
          { wave: 122, stage: "RIVAL_4" },
        ],
      },
      sprint: { hell: [{ wave: 22, stage: "RIVAL_2" }] },
    },
  },
  pacing: {
    normal: {
      gymInterval: 40,
      mysteryEncounterMaxWave: 160,
      mysteryEncounterTarget: 20,
      finaleRoutingStartWave: 160,
      earlyMovePowerCapWave: 20,
    },
    sprint: {
      gymInterval: 20,
      mysteryEncounterMaxWave: 80,
      mysteryEncounterTarget: 12,
      finaleRoutingStartWave: 80,
      earlyMovePowerCapWave: 10,
    },
    earlyMovePowerStartPct: 60,
  },
  difficulty: {
    hellLevelHandicap: [
      { belowProgressionWave: 10, levels: 4 },
      { belowProgressionWave: 30, levels: 2 },
    ],
    youngsterInnateUnlockLevels: { slot2: 10, slot3: 20 },
  },
};

describe("Mode & Run Timeline Studio", () => {
  beforeEach(() => {
    setErTimelineOverridesForTesting();
  });

  afterEach(() => {
    setErTimelineOverridesForTesting();
    resetErRunPacing();
    resetErDifficulty();
    clearNegotiatedCoopCapabilities();
  });

  describe("golden parity", () => {
    beforeEach(() => {
      setErTrainerTuningForTesting({ frequency: GOLDEN_TRAINER_FREQUENCY });
      setErBalanceTuningForTesting({});
    });

    afterEach(() => {
      setErTrainerTuningForTesting();
      setErBalanceTuningForTesting();
    });

    it("the core with { schema: 1 } reproduces the baseline fixture", () => {
      expect(captureCoreTimeline(resolveTimeline({ schema: 1 }))).toEqual(expectedGolden());
    });

    it("the rewired runtime reproduces the baseline fixture", () => {
      setErTimelineOverridesForTesting({ schema: 1 });
      expect(captureLiveTimeline()).toEqual(expectedGolden());
    });

    it("the runtime follows a non-trivial override exactly as the core resolves it", () => {
      expect(validateTimelineOverridesDelta(NON_TRIVIAL_OVERRIDE)).toEqual({ ok: true });
      setErTimelineOverridesForTesting(NON_TRIVIAL_OVERRIDE);
      const live = captureLiveTimeline();
      const core = captureCoreTimeline(resolveTimeline(NON_TRIVIAL_OVERRIDE));
      expect(live).toEqual(core);
      expect(live).not.toEqual(expectedGolden());
      expect(live.normal.gymBoss.seedA).toEqual([20, 60, 100, 140, 180]);
      expect(live.normal.modes.classic.meWindow).toEqual([1, 160]);
      expect(live.normal.lateZoneStart).toBe(160);
    });

    it("core fixed-battle tables and the Sprint story map match the engine tables", () => {
      expect(Object.keys(CLASSIC_FIXED_BATTLES).map(Number)).toEqual(Object.keys(classicFixedBattles).map(Number));
      expect(Object.keys(SPRINT_STORY_SOURCE_WAVES).map(Number)).toEqual(Object.keys(sprintFixedBattles).map(Number));
      setErRunPacing("sprint");
      for (const [sprintWave, source] of Object.entries(SPRINT_STORY_SOURCE_WAVES)) {
        expect(getErStorySourceWave(Number(sprintWave))).toBe(source);
      }
      expect(CLASSIC_FIXED_BATTLES[ClassicFixedBossWaves.CHAMPION]).toBe("Champion");
    });
  });

  describe("validation", () => {
    it("shipped defaults raise 0 errors and only the baseline Sprint W96 chapter-start warnings", () => {
      const result = validateTimelineCollisions(resolveTimeline({ schema: 1 }), GOLDEN_KNOBS);
      expect(result.errors).toBe(0);
      const warnings = result.issues.filter(i => i.severity === "warning");
      expect(warnings.map(i => [i.code, i.pacing, i.difficulty, i.wave, i.baseline])).toEqual([
        ["W_CHAPTER_START", "sprint", "elite", 96, true],
        ["W_CHAPTER_START", "sprint", "hell", 96, true],
      ]);
      expect(result.newErrors + result.newWarnings).toBe(0);
    });

    it("the committed overrides file and trainer tuning stay valid with 0 collision errors", () => {
      expect(validateTimelineOverridesDelta(shippedTimelineJson)).toEqual({ ok: true });
      expect(validateTimelineCollisions(resolveTimeline(shippedTimelineJson), SHIPPED_KNOBS).errors).toBe(0);
    });

    it("flags boss, story-buffer, same-wave and merged gym-interval collisions", () => {
      const r = resolveTimeline({ schema: 1 });
      expect(waveLegality(60, "ghost", "normal", "hell", r).map(i => i.code)).toContain("E_BOSS_WAVE");
      expect(waveLegality(57, "rival", "normal", "hell", r).map(i => i.code)).toContain("E_RIVAL_NEAR_FIXED");
      expect(waveLegality(42, "ghost", "normal", "hell", r).map(i => i.code)).toContain("E_GHOST_RIVAL_SAME");
      expect(waveLegality(96, "ghost", "sprint", "hell", r).map(i => i.code)).toEqual([
        "W_CHAPTER_START",
        "I_GHOST_NEAR_FIXED",
        "I_LATE_HELL_OVERLAP",
      ]);
      const gyms40 = validateTimelineCollisions(
        resolveTimeline({ schema: 1, pacing: { normal: { gymInterval: 40 } } }),
      );
      expect(gyms40.errors).toBe(0);
      expect(gyms40.issues.some(i => i.code === "W_SUPER_EXP_DESYNC" && i.pacing === "normal")).toBe(true);
      const delta = { pacing: { normal: { mysteryEncounterMaxWave: 190 } } };
      expect(validateTimelineOverridesDelta(delta).ok).toBe(false);
      expect(validateTimelineOverridesDelta({ meta: { author: "x" } }).ok).toBe(false);
      expect(validateTimelineOverridesDelta({ schedules: { ghostWaves: { normal: { ace: [50] } } } }).ok).toBe(false);
      expect(validateTimelineOverridesDelta({ pacing: { normal: { gymInterval: null } } })).toEqual({ ok: true });
    });

    it("core knob defaults mirror the balance-knob registry, trainer cadence and custom-trainer window defaults", () => {
      for (const [field, key] of Object.entries(TIMELINE_BALANCE_KEYS)) {
        expect(DEFAULT_TIMELINE_KNOBS[field as keyof typeof DEFAULT_TIMELINE_KNOBS], key).toEqual(
          ER_BALANCE_KNOB_BY_KEY.get(key)?.default,
        );
      }
      expect(DEFAULT_TRAINER_CADENCE).toEqual(ER_TRAINER_CADENCE);
      expect(DEFAULT_TIMELINE_KNOBS.ctr).toEqual(ER_CUSTOM_TRAINER_SPAWN_CONFIG_DEFAULT);
    });

    it("solves the level curve inverse and mirrors Normal ghosts onto legal Sprint waves", () => {
      expect(solveLevelCurve(67, 165)).toEqual({ waveSlope: 2, quadDivisor: 25, feasible: true });
      expect(solveLevelCurve(67, 120).feasible).toBe(false);
      const r = resolveTimeline({ schema: 1 });
      const mirrored = mirrorToSprint(r.ghostWaves.normal.hell, "ghost", "hell", r);
      for (const wave of mirrored.waves) {
        expect(waveLegality(wave, "ghost", "sprint", "hell", r).filter(i => i.severity === "error")).toEqual([]);
      }
      expect(mirrored.moves.find(m => m.from === 63)).toEqual({ from: 63, ideal: 32, to: 34, reason: "E_FIXED_WAVE" });
    });
  });

  describe("hashing", () => {
    it("vanilla, default-equal and meta-only payloads hash to vanilla; key order is invariant", () => {
      expect(computeTimelineHash({ schema: 1 })).toBe("vanilla");
      expect(computeTimelineHash({ schema: 1, meta: { author: "a", updatedAt: "2026-12-10T00:00:00.000Z" } })).toBe(
        "vanilla",
      );
      expect(
        computeTimelineHash({
          schema: 1,
          pacing: { normal: { gymInterval: 30 } },
          difficulty: { youngsterInnateUnlockLevels: { slot2: 15, slot3: 24 } },
        }),
      ).toBe("vanilla");
      const a = computeTimelineHash({ schema: 1, pacing: { normal: { gymInterval: 40, mysteryEncounterTarget: 20 } } });
      const b = computeTimelineHash({ pacing: { normal: { mysteryEncounterTarget: 20, gymInterval: 40 } }, schema: 1 });
      expect(a).toMatch(/^[0-9a-f]{16}$/);
      expect(a).toBe(b);
      expect(computeTimelineHash({ schema: 1, schedules: { ghostWaves: { normal: { hell: [87, 63] } } } })).toBe(
        computeTimelineHash({ schema: 1, schedules: { ghostWaves: { normal: { hell: [63, 87, 87] } } } }),
      );
    });

    it("the shared content-hash extraction leaves Biome & World hashes unchanged", () => {
      expect(
        computeBiomeBundleHash({ schema: 1, biomes: { VOLCANO: { trainerChance: 10, biomeLinks: [6, 23] } } } as never),
      ).toBe("06dd932c14b2d33f");
      expect(
        computeBiomeBundleHash({
          schema: 1,
          updatedAt: "x",
          biomes: { PLAINS: { weatherPool: { RAIN: 2 } }, CAVE: { trainerChance: 3 } },
        } as never),
      ).toBe("cdba337cd9a6a71f");
      expect(computeBiomeBundleHash({ schema: 1, biomes: {} })).toBe("vanilla");
    });
  });

  describe("run pin and save round-trip", () => {
    it("a resumed run keeps its pinned rules after the bundle changes; legacy saves use the current bundle", () => {
      setErTimelineOverridesForTesting(NON_TRIVIAL_OVERRIDE);
      setErRunPacing("normal");
      setErDifficulty("hell");
      const pin = pinErTimelineForRun({ mode: "classic" });
      expect(pin.hash).toBe(computeTimelineHash(NON_TRIVIAL_OVERRIDE));
      const saved = JSON.parse(JSON.stringify(getErTimelineSaveData()));
      expect(ghostWavesForCurrentRun()).toEqual([63, 87, 113, 137, 153, 176, 178, 192]);

      setErTimelineOverridesForTesting({ schema: 1 });
      expect(getErTimelinePinHash()).toBeNull();
      expect(ghostWavesForCurrentRun()).toEqual(resolveTimeline({ schema: 1 }).ghostWaves.normal.hell);

      restoreErTimelinePin(saved);
      expect(getErTimelineHash()).toBe(pin.hash);
      expect(ghostWavesForCurrentRun()).toEqual([63, 87, 113, 137, 153, 176, 178, 192]);
      expect(getActiveTimeline().pacing.normal.gymInterval).toBe(40);

      restoreErTimelinePin(undefined);
      expect(getErTimelinePinHash()).toBeNull();
      expect(getErTimelineHash()).toBe("vanilla");
    });

    it("the Sprint voucher add-on stays off by default and accrues fractional credit when enabled", () => {
      expect(isErSprintVoucherCreditAdditive()).toBe(false);
      setErTimelineOverridesForTesting({
        schema: 1,
        pacing: { sprint: { sprintVoucherCredit: { mode: "additive", rates: { hell: 0.75 } } } },
      });
      expect(isErSprintVoucherCreditAdditive()).toBe(true);
      expect(addErSprintTrainerVoucherCredit("hell")).toBe(0);
      expect(getErSprintVoucherCredit()).toBeCloseTo(0.75);
      expect(addErSprintTrainerVoucherCredit("hell")).toBe(1);
      expect(getErSprintVoucherCredit()).toBeCloseTo(0.5);
    });
  });

  describe("Daily UTC rollover", () => {
    const NOW = Date.parse("2026-12-10T15:00:00.000Z");
    const MIDNIGHT = "2026-12-11T00:00:00.000Z";
    const harder: ErModeTimelineOverrides = {
      schema: 1,
      difficulty: { hellLevelHandicap: [{ belowProgressionWave: 10, levels: 1 }] },
    };

    it("defers a Daily-visible change to the next UTC midnight and keeps the first `previous` for later same-day commits", () => {
      const first = stampTimelineDailyMeta({ schema: 1 }, harder, NOW);
      expect(first).toEqual({ effectiveFromUtc: MIDNIGHT, previous: { schema: 1 } });
      const committed: ErModeTimelineOverrides = {
        ...harder,
        meta: { daily: { effectiveFromUtc: MIDNIGHT, previous: { schema: 1 } } },
      };
      const evenHarder: ErModeTimelineOverrides = {
        schema: 1,
        difficulty: { hellLevelHandicap: [] },
        pacing: { earlyMovePowerStartPct: 70 },
      };
      const second = stampTimelineDailyMeta(committed, evenHarder, NOW + 3_600_000);
      expect(second).toEqual(first);
      expect(
        stampTimelineDailyMeta({ schema: 1 }, { schema: 1, pacing: { sprint: { gymInterval: 20 } } }, NOW),
      ).toBeUndefined();
      expect(resolveDailyPayload(committed, NOW)).toEqual({ schema: 1 });
      expect(resolveDailyPayload(committed, Date.parse(MIDNIGHT))).toEqual(harder);
    });

    it("A2: a Daily resets pacing/difficulty/credit and pins the deferred Daily rules", () => {
      setErTimelineOverridesForTesting({
        ...harder,
        meta: { daily: { effectiveFromUtc: MIDNIGHT, previous: { schema: 1 } } },
      });
      setErRunPacing("sprint");
      setErDifficulty("hell");
      addErSprintTrainerVoucherCredit("ace");
      resetErRunStateForDaily(NOW);
      expect(getErRunPacing()).toBe("normal");
      expect(getErDifficulty()).toBe("ace");
      expect(getErSprintVoucherCredit()).toBe(0);
      expect(getErTimelinePinHash()).toBe("vanilla");
      expect(getActiveTimeline().difficulty.hellLevelHandicap).toEqual(
        resolveTimeline({ schema: 1 }).difficulty.hellLevelHandicap,
      );
      resetErRunStateForDaily(Date.parse(MIDNIGHT));
      expect(getActiveTimeline().difficulty.hellLevelHandicap).toEqual([{ belowProgressionWave: 10, levels: 1 }]);
    });
  });

  describe("co-op content parity (D1: timeline + biome)", () => {
    const T = COOP_CAP_TIMELINE_OVERRIDES_PREFIX;
    const B = COOP_CAP_BIOME_OVERRIDES_PREFIX;

    it.each([
      ["equal hashes", [`${T}aaaa000000000000`, `${B}vanilla`], [`${T}aaaa000000000000`, `${B}vanilla`], []],
      ["vanilla vs vanilla", [`${T}vanilla`, `${B}vanilla`], [`${T}vanilla`, `${B}vanilla`], []],
      ["vanilla vs an older peer without the keys", [`${T}vanilla`, `${B}vanilla`], ["opSurface.biome"], []],
      ["timeline differs", [`${T}aaaa000000000000`, `${B}vanilla`], [`${T}bbbb000000000000`, `${B}vanilla`], [T]],
      ["timeline vanilla vs peer edited", [`${T}vanilla`, `${B}vanilla`], [`${T}bbbb000000000000`, `${B}vanilla`], [T]],
      ["edited timeline vs older peer", [`${T}aaaa000000000000`, `${B}vanilla`], ["opSurface.biome"], [T]],
      ["biome differs", [`${T}vanilla`, `${B}cccc000000000000`], [`${T}vanilla`, `${B}dddd000000000000`], [B]],
      ["edited biome vs older peer", [`${T}vanilla`, `${B}cccc000000000000`], [], [B]],
      ["both differ", [`${T}aaaa000000000000`, `${B}cccc000000000000`], [`${T}vanilla`, `${B}vanilla`], [B, T]],
    ])("%s", (_label, local, peer, blockedPrefixes) => {
      const forward = findCoopContentParityMismatches(local, peer).map(m => m.prefix);
      const backward = findCoopContentParityMismatches(peer, local).map(m => m.prefix);
      expect(forward.sort()).toEqual([...blockedPrefixes].sort());
      // Two current builds always advertise both keys, so the refusal is symmetric between them.
      if (peer.some(key => key.startsWith(T))) {
        expect(backward.sort()).toEqual([...blockedPrefixes].sort());
      }
    });

    it("the session controller refuses launch (start or resume) until both peers share the timeline hash", async () => {
      const flush = async () => {
        const { promise, resolve } = Promise.withResolvers<void>();
        queueMicrotask(resolve);
        await promise;
      };
      const pair = async (hostTimeline: string, guestTimeline: string) => {
        clearNegotiatedCoopCapabilities();
        const { host, guest } = createLoopbackPair();
        const h = new CoopSessionController(host, {
          version: COOP_PROTOCOL_VERSION,
          localCapabilities: [`${T}${hostTimeline}`, `${B}vanilla`],
        });
        const g = new CoopSessionController(guest, {
          version: COOP_PROTOCOL_VERSION,
          localCapabilities: [`${T}${guestTimeline}`, `${B}vanilla`],
        });
        h.connect();
        g.connect();
        await flush();
        const result = {
          host: { accepted: h.compatibilityAccepted, blocked: h.contentParityMismatches.map(m => m.prefix) },
          guest: { accepted: g.compatibilityAccepted, blocked: g.contentParityMismatches.map(m => m.prefix) },
        };
        h.dispose();
        g.dispose();
        return result;
      };
      expect(await pair("aaaa000000000000", "aaaa000000000000")).toEqual({
        host: { accepted: true, blocked: [] },
        guest: { accepted: true, blocked: [] },
      });
      expect(await pair("aaaa000000000000", "bbbb000000000000")).toEqual({
        host: { accepted: false, blocked: [T] },
        guest: { accepted: false, blocked: [T] },
      });
    });

    it("resume: equal installed bundles but different saved run pins refuse the host's resume commitment", async () => {
      // The lobby gate compares installed bundles; a resumed run plays by the pin in each peer's own save. The
      // resume commitment binds the SHA-256 of the whole session JSON (erTimelinePin included), so a guest
      // whose saved pin differs can never accept the host's offer.
      const summary: CoopResumeSessionSummary = {
        gameMode: GameModes.COOP,
        waveIndex: 20,
        timestamp: 200,
        coopParticipants: { version: 1, players: ["Alice", "Bob"], seats: { host: "Alice", guest: "Bob" } },
        coopControlPlane: { interactionCounter: 40, journalHighWater: { envelope: 40 } },
        coopRun: { version: 1, runId: `test-run-${"a".repeat(24)}`, checkpointRevision: 8 },
      };
      const pinOf = (overrides: ErModeTimelineOverrides) => ({
        v: 1,
        hash: computeTimelineHash(overrides),
        overrides: normalizeTimelineOverrides(overrides),
      });
      const hostJson = JSON.stringify({ ...summary, erTimelinePin: pinOf({ schema: 1 }) });
      const guestJson = JSON.stringify({ ...summary, erTimelinePin: pinOf(NON_TRIVIAL_OVERRIDE) });
      const offer = await deriveCoopResumeCommitment(hostJson, summary);
      expect(offer).not.toBeNull();
      await expect(coopResumeCommitmentMatches(hostJson, summary, offer!)).resolves.toBe(true);
      await expect(coopResumeCommitmentMatches(guestJson, summary, offer!)).resolves.toBe(false);
    });

    it("no handshake yet never blocks; the refusal names the bundle and both hashes", () => {
      expect(findCoopContentParityMismatches([`${T}aaaa000000000000`], undefined)).toEqual([]);
      const [mismatch] = findCoopContentParityMismatches([`${T}a1b2000000000000`], [`${T}c3d4000000000000`]);
      expect(describeCoopContentParityMismatch(mismatch, "guest")).toBe(
        "Mode & Run Timeline rules differ (host c3d4..., you a1b2...). Both players must refresh.",
      );
    });
  });

  describe("Appendix A fixes", () => {
    it("A1: Fun Mode follows Sprint for the final wave and the ME window", () => {
      setErRunPacing("sprint");
      const sprintFun = getGameMode(GameModes.FUN);
      expect(sprintFun.isWaveFinal(100)).toBe(true);
      expect(sprintFun.isWaveFinal(200)).toBe(false);
      expect(sprintFun.isBattleClassicFinalBoss(100)).toBe(true);
      expect(sprintFun.getMysteryEncounterLegalWaves()).toEqual([1, 90]);
      setErRunPacing("normal");
      const normalFun = getGameMode(GameModes.FUN);
      expect(normalFun.isWaveFinal(200)).toBe(true);
      expect(normalFun.getMysteryEncounterLegalWaves()).toEqual([1, 180]);
    });

    it("A3: Showdown's wave-1 duel deals full move power; other modes keep the early ramp", () => {
      expect(getErEarlyWaveMovePowerMultiplier(1, "normal", GameModes.SHOWDOWN)).toBe(1);
      expect(getErEarlyWaveMovePowerMultiplier(1, "normal", GameModes.CLASSIC)).toBeCloseTo(0.4);
      expect(getErEarlyWaveMovePowerMultiplier(1, "normal")).toBeCloseTo(0.4);
      expect(getErEarlyWaveMovePowerMultiplier(30, "normal")).toBe(1);
    });
  });

  describe("bundle drift", () => {
    it("editor/timeline-core.js and the AI container timeline-core.mjs match the core", () => {
      expect(readFileSync(TIMELINE_BUNDLE_FILES.editor, "utf8")).toBe(bundleTimelineCore("iife"));
      expect(readFileSync(TIMELINE_BUNDLE_FILES.container, "utf8")).toBe(bundleTimelineCore("esm"));
    });

    it("the editor and AI timeline catalogs match the generator", () => {
      const catalogs = buildTimelineCatalogs();
      expect(readFileSync(TIMELINE_CATALOG_FILES.editor, "utf8")).toBe(`${JSON.stringify(catalogs.editor)}\n`);
      expect(readFileSync(TIMELINE_CATALOG_FILES.container, "utf8")).toBe(`${JSON.stringify(catalogs.container)}\n`);
    });
  });
});
