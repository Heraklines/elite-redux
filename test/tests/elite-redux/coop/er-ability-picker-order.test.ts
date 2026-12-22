/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Pins the relay / settle / end order of the four ability pickers, for the owner and the watcher.

import type { BattleScene } from "#app/battle-scene";
import { globalScene, initGlobalScene } from "#app/global-scene";
import * as operation from "#data/elite-redux/coop/coop-ability-operation";
import * as relay from "#data/elite-redux/coop/coop-ability-picker-relay";
import * as state from "#data/elite-redux/coop/coop-authority-state-hooks";
import * as runtime from "#data/elite-redux/coop/coop-runtime";
import { ErAbilityCapsulePhase } from "#phases/er-ability-capsule-phase";
import { ErDexNavPhase } from "#phases/er-dex-nav-phase";
import { ErGreaterAbilityCapsulePhase } from "#phases/er-greater-ability-capsule-phase";
import { ErGreaterAbilityRandomizerPhase } from "#phases/er-greater-ability-randomizer-phase";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const events: string[] = [];
let relayed: number[] = [];

const fakeScene = {
  currentBattle: { waveIndex: 7, turn: 2 },
  phaseManager: {
    tryRemovePhase: (name: string) => events.push(`remove ${name}`),
    shiftPhase: () => events.push("end"),
    getStandbyPhase: () => null,
  },
  ui: { getMode: () => 0, setMode: () => Promise.resolve() },
  getPlayerParty: () => [{ name: "mon", id: 1 }],
} as unknown as BattleScene;

function stubCoop(): void {
  const log = (line: string) => {
    events.push(line);
    return true;
  };
  vi.spyOn(state, "captureCoopOperationAuthorityState").mockImplementation(() => {
    log("capture");
    return null;
  });
  vi.spyOn(runtime, "getCoopRuntime").mockReturnValue(null);
  vi.spyOn(runtime, "notifyCoopV2InteractionSurfaceReady").mockImplementation((() => true) as never);
  vi.spyOn(runtime, "getCoopController").mockReturnValue({ role: "host" } as never);
  vi.spyOn(runtime, "getCoopInteractionRelay").mockReturnValue({
    awaitInteractionChoice: async () => ({ data: relayed, operationId: "op" }),
  } as never);
  vi.spyOn(runtime, "isCoopV2InteractionHumanInputFrozen").mockReturnValue(false);
  vi.spyOn(runtime, "advanceCoopInteractionForContinuation").mockImplementation(seq => {
    log(`advance ${seq}`);
  });
  vi.spyOn(runtime, "settleCoopV2InteractionOperation").mockImplementation(id => log(`settleV2 ${id}`));
  vi.spyOn(runtime, "failCoopSharedSession").mockImplementation((message => log(`fail ${message}`)) as never);
  vi.spyOn(operation, "captureCoopAbilityOperationBinding").mockReturnValue(null as never);
  vi.spyOn(operation, "isCoopAbilityPresentationAuthorityActive").mockReturnValue(false);
  vi.spyOn(operation, "settleCoopAbilityAuthorityResult").mockImplementation(seq => {
    log(`settleResult ${seq}`);
    return "op";
  });
  vi.spyOn(operation, "adoptAbilityWatcherOutcome").mockImplementation((args: { committed?: boolean }) => {
    log(`adopt committed=${args.committed}`);
    return { accepted: true, operationId: "op", requiresAuthorityCommit: true, projectionApplied: true } as never;
  });
  vi.spyOn(operation, "settleCoopAbilityOperation").mockImplementation(id => log(`settle ${id}`));
  vi.spyOn(operation, "commitAbilityWatcherOutcome").mockImplementation(((
    id: string,
    args: { committed: boolean; data: number[] },
  ) => log(`commit ${id} committed=${args.committed} data=${args.data}`)) as never);
  vi.spyOn(relay, "sendCoopAbilityPickerOutcome").mockImplementation((_relay, seq, data) =>
    log(`send ${seq} data=${data}`),
  );
}

const { GRAND, CAP_CYCLE, GCAP_PERM, DEX_NAV, CANCEL } = relay.COOP_ABILITY_OP;

interface Picker {
  coopOutcome: number[];
  pickedSpeciesIds?: number[];
  candidateSpeciesIds?: number[] | null;
  commitAndEnd(): void;
  cancelAndEnd(): void;
  start(): void;
}

const cases: [string, new (i: number, seq: number, watcher: boolean) => unknown, number[]][] = [
  ["capsule", ErAbilityCapsulePhase, [CAP_CYCLE]],
  ["greater capsule", ErGreaterAbilityCapsulePhase, [GCAP_PERM, 1]],
  ["greater randomizer", ErGreaterAbilityRandomizerPhase, [GRAND, 1, 5]],
  ["dex nav", ErDexNavPhase, [DEX_NAV, 16, 19]],
];

let previousScene: BattleScene;

describe.each(cases)("%s picker co-op order", (_name, Ctor, outcome) => {
  beforeEach(() => {
    events.length = 0;
    previousScene = globalScene;
    initGlobalScene(fakeScene);
    stubCoop();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    initGlobalScene(previousScene);
  });

  const make = (watcher: boolean) => {
    const phase = new Ctor(0, 42, watcher) as Picker;
    if (phase.candidateSpeciesIds !== undefined) {
      phase.candidateSpeciesIds = [16, 19];
      phase.pickedSpeciesIds!.push(16, 19);
    }
    return phase;
  };

  it("owner commit", () => {
    const phase = make(false);
    phase.coopOutcome = outcome;
    phase.commitAndEnd();
    expect(events).toEqual([
      "capture",
      "remove SelectModifierPhase",
      "advance 42",
      "end",
      "settleResult 42",
      "settleV2 op",
      `send 42 data=${outcome}`,
    ]);
  });

  it("owner cancel", () => {
    make(false).cancelAndEnd();
    expect(events).toEqual(["capture", "end", "settleResult 42", "settleV2 op", `send 42 data=${CANCEL}`]);
  });

  const watch = async (data: number[]) => {
    relayed = data;
    make(true).start();
    await new Promise(resolve => setTimeout(resolve, 0));
  };

  it("watcher commit", async () => {
    await watch(outcome);
    expect(events).toEqual([
      "adopt committed=true",
      "remove SelectModifierPhase",
      "advance 42",
      "capture",
      "end",
      "settle op",
      "settleV2 op",
      `commit op committed=true data=${outcome}`,
    ]);
  });

  it("watcher cancel", async () => {
    await watch([CANCEL]);
    expect(events).toEqual([
      "adopt committed=false",
      "capture",
      "end",
      "settle op",
      "settleV2 op",
      `commit op committed=false data=${CANCEL}`,
    ]);
  });
});
