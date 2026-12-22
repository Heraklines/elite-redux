/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Pins the co-op digests and the per-surface epoch / floor / reset behaviour, so sharing their code
// cannot change what two peers compute.

import {
  commandOpenMaterialDigest,
  interactionOpenMaterialDigest,
  replacementOpenMaterialDigest,
  trainerVictoryOpenMaterialDigest,
} from "#data/elite-redux/coop/authority-v2/adapters/control-open";
import { replacementImageDigest } from "#data/elite-redux/coop/authority-v2/adapters/faint-replacement";
import { interactionMaterialDigest as learnDigest } from "#data/elite-redux/coop/authority-v2/adapters/interactions-learn";
import { interactionMaterialDigest as mysteryDigest } from "#data/elite-redux/coop/authority-v2/adapters/interactions-mystery";
import { digestOfInteractionMaterial } from "#data/elite-redux/coop/authority-v2/adapters/interactions-reward";
import { computeTurnCommitDigest } from "#data/elite-redux/coop/authority-v2/adapters/turn-command";
import { digestOfMaterial } from "#data/elite-redux/coop/authority-v2/adapters/wave-terminal";
import { digestOfCoopV2InteractionEnvelope } from "#data/elite-redux/coop/authority-v2/cutover-interaction";
import * as ability from "#data/elite-redux/coop/coop-ability-operation";
import * as bargain from "#data/elite-redux/coop/coop-bargain-operation";
import { canonicalize, fnv1a64 } from "#data/elite-redux/coop/coop-battle-checksum";
import * as biome from "#data/elite-redux/coop/coop-biome-operation";
import * as catchFull from "#data/elite-redux/coop/coop-catch-full-operation";
import * as colosseum from "#data/elite-redux/coop/coop-colosseum-operation";
import * as faintSwitch from "#data/elite-redux/coop/coop-faint-switch-operation";
import * as learnMove from "#data/elite-redux/coop/coop-learn-move-operation";
import * as me from "#data/elite-redux/coop/coop-me-operation";
import {
  applyCoopOperationEpoch,
  COOP_OPERATION_SURFACE_LIFECYCLE,
  resetCoopOperationSurfaces,
  restoreCoopOperationRevisionFloors,
} from "#data/elite-redux/coop/coop-operation-epoch";
import { createCoopRuntimeOpState, setActiveCoopRuntimeOpState } from "#data/elite-redux/coop/coop-operation-runtime";
import { COOP_OPERATION_SURFACES } from "#data/elite-redux/coop/coop-operation-surface-registry";
import * as revival from "#data/elite-redux/coop/coop-revival-operation";
import * as reward from "#data/elite-redux/coop/coop-reward-operation";
import * as stormglass from "#data/elite-redux/coop/coop-stormglass-operation";
import * as wave from "#data/elite-redux/coop/coop-wave-operation";
import { afterEach, describe, expect, it } from "vitest";

const input = {
  kind: "k",
  surface: "s",
  z: [1, "é✓𝄞", null, true, { b: 2, a: undefined }],
  a: { negativeZero: -0, nan: Number.NaN, fraction: 1 / 3, big: 1e21 },
  long: "x".repeat(400),
} as never;

describe("co-op digests", () => {
  it("are unchanged for fixed inputs", () => {
    expect({
      commandOpen: commandOpenMaterialDigest(input),
      interactionOpen: interactionOpenMaterialDigest(input),
      replacementOpen: replacementOpenMaterialDigest(input),
      trainerVictoryOpen: trainerVictoryOpenMaterialDigest(input),
      faintReplacement: replacementImageDigest(input),
      learn: learnDigest(input),
      mystery: mysteryDigest(input),
      reward: digestOfInteractionMaterial(input),
      wave: digestOfMaterial(input),
      envelope: digestOfCoopV2InteractionEnvelope(input),
      turn: computeTurnCommitDigest(input),
      canonical: canonicalize(input),
      checksum: fnv1a64(canonicalize(input)),
    }).toMatchSnapshot();
  });
});

const SURFACES = {
  ability: [
    ability.setCoopAbilityOperationEpoch,
    ability.setCoopAbilityOperationRevisionFloor,
    ability.resetCoopAbilityOperationState,
  ],
  bargain: [
    bargain.setCoopBargainOperationEpoch,
    bargain.setCoopBargainOperationRevisionFloor,
    bargain.resetCoopBargainOperationState,
  ],
  biome: [
    biome.setCoopBiomeOperationEpoch,
    biome.setCoopBiomeOperationRevisionFloor,
    biome.resetCoopBiomeOperationState,
  ],
  catchFull: [
    catchFull.setCoopCatchFullOperationEpoch,
    catchFull.setCoopCatchFullOperationRevisionFloor,
    catchFull.resetCoopCatchFullOperationState,
  ],
  colosseum: [
    colosseum.setCoopColosseumOperationEpoch,
    colosseum.setCoopColosseumOperationRevisionFloor,
    colosseum.resetCoopColosseumOperationState,
  ],
  faintSwitch: [
    faintSwitch.setCoopFaintSwitchOperationEpoch,
    faintSwitch.setCoopFaintSwitchOperationRevisionFloor,
    faintSwitch.resetCoopFaintSwitchOperationState,
  ],
  learnMove: [
    learnMove.setCoopLearnMoveOperationEpoch,
    learnMove.setCoopLearnMoveOperationRevisionFloor,
    learnMove.resetCoopLearnMoveOperationState,
  ],
  me: [me.setCoopMeOperationEpoch, me.setCoopMeOperationRevisionFloor, me.resetCoopMeOperationState],
  revival: [
    revival.setCoopRevivalOperationEpoch,
    revival.setCoopRevivalOperationRevisionFloor,
    revival.resetCoopRevivalOperationState,
  ],
  reward: [
    reward.setCoopRewardOperationEpoch,
    reward.setCoopRewardOperationRevisionFloor,
    reward.resetCoopRewardOperationState,
  ],
  stormglass: [
    stormglass.setCoopStormglassOperationEpoch,
    stormglass.setCoopStormglassOperationRevisionFloor,
    stormglass.resetCoopStormglassOperationState,
  ],
  wave: [
    wave.setCoopWaveAdvanceOperationEpoch,
    wave.setCoopWaveAdvanceOperationRevisionFloor,
    wave.resetCoopWaveAdvanceOperationState,
  ],
} as const;

type State = Record<string, unknown>;

function dirty(s: State): void {
  for (const [key, value] of Object.entries(s)) {
    if (value instanceof Map) {
      value.set("k", key === "receiptWaiters" ? [() => {}] : { timer: 0 });
    } else if (value instanceof Set) {
      value.add("k");
    } else if (key === "watcherStateByRole") {
      s[key] = { host: "x", guest: "x" };
    } else if (value === null) {
      s[key] = "x";
    } else if (typeof value === "number" && key !== "epoch" && key !== "revisionFloor") {
      s[key] = 9;
    }
  }
}

function view(s: State): State {
  return Object.fromEntries(
    Object.entries(s)
      .filter(([key]) => key !== "terminalTransactions")
      .map(([key, value]) => [key, value instanceof Map || value instanceof Set ? value.size : value]),
  );
}

describe("co-op operation surfaces", () => {
  afterEach(() => setActiveCoopRuntimeOpState(null));

  function install(): Map<string, unknown> {
    const opState = createCoopRuntimeOpState("host");
    setActiveCoopRuntimeOpState(opState);
    return opState.surfaces;
  }

  it.each(Object.entries(SURFACES))("%s keeps its epoch, floor and reset behaviour", (name, [epoch, floor, reset]) => {
    const s = install().get(name) as State;
    const step = (label: string, run: () => void) => {
      dirty(s);
      run();
      return [label, view(s)];
    };
    expect([
      step("epoch 5", () => epoch(5)),
      step("same epoch", () => epoch(5)),
      step("epoch 0", () => epoch(0)),
      step("epoch -1", () => epoch(-1)),
      step("epoch 1.5", () => epoch(1.5)),
      step("floor 7", () => floor(7)),
      step("same floor", () => floor(7)),
      step("floor 0", () => floor(0)),
      step("floor NaN", () => floor(Number.NaN)),
      step("reset", () => reset()),
    ]).toMatchSnapshot();
  });

  it("moves every surface to the negotiated epoch and ignores an invalid one", () => {
    const surfaces = install();
    applyCoopOperationEpoch(4);
    applyCoopOperationEpoch(0);
    applyCoopOperationEpoch(2.5);
    expect([...surfaces].map(([name, s]) => [name, (s as State).epoch]).sort()).toEqual(
      Object.keys(SURFACES).map(name => [name, 4]),
    );
  });
});

describe("co-op operation surface table", () => {
  afterEach(() => {
    setActiveCoopRuntimeOpState(null);
    colosseum.resetCoopColosseumOperationFlag();
    colosseum.resetCoopColosseumOperationState();
  });

  it("covers every surface, and only the wave entry uses the wave binding", () => {
    expect(Object.keys(COOP_OPERATION_SURFACE_LIFECYCLE).sort()).toEqual([...COOP_OPERATION_SURFACES].sort());
    const active = createCoopRuntimeOpState("host");
    const captured = createCoopRuntimeOpState("host");
    setActiveCoopRuntimeOpState(active);
    const waveBinding = { opState: captured, durability: null };
    for (const surface of COOP_OPERATION_SURFACES) {
      const name = surface.slice("op:".length);
      const target = (surface === "op:wave" ? captured : active).surfaces.get(name) as State;
      const lifecycle = COOP_OPERATION_SURFACE_LIFECYCLE[surface];
      lifecycle.setEpoch(5, waveBinding);
      expect(target.epoch, surface).toBe(5);
      lifecycle.setRevisionFloor(7, waveBinding);
      expect(target.revisionFloor, surface).toBe(7);
      lifecycle.reset(waveBinding);
      expect(target.revisionFloor, surface).toBe(0);
    }
  });

  it("restores each surface's own saved mark, and 0 for a surface without one", () => {
    const active = createCoopRuntimeOpState("host");
    const captured = createCoopRuntimeOpState("host");
    setActiveCoopRuntimeOpState(active);
    const waveBinding = { opState: captured, durability: null };
    const floor = (surface: string) => {
      const state = surface === "op:wave" ? captured : active;
      return (state.surfaces.get(surface.slice("op:".length)) as State).revisionFloor;
    };
    const marks = Object.fromEntries(COOP_OPERATION_SURFACES.map((surface, i) => [surface, i + 1]));
    restoreCoopOperationRevisionFloors(marks, waveBinding);
    expect(COOP_OPERATION_SURFACES.map(floor)).toEqual(COOP_OPERATION_SURFACES.map((_, i) => i + 1));
    resetCoopOperationSurfaces(waveBinding);
    restoreCoopOperationRevisionFloors({}, waveBinding);
    expect(COOP_OPERATION_SURFACES.map(floor)).toEqual(COOP_OPERATION_SURFACES.map(() => 0));
  });

  it("clears the colosseum's operation-off boards on a session reset", () => {
    setActiveCoopRuntimeOpState(createCoopRuntimeOpState("host"));
    colosseum.setCoopColosseumOperationEnabled(false);
    const board = () =>
      colosseum.commitColosseumBoard({ pinned: 2, labels: ["a", "b"], localRole: "host", wave: 1 })?.round;
    expect([board(), board()]).toEqual([0, 1]);
    resetCoopOperationSurfaces({ opState: createCoopRuntimeOpState("host"), durability: null });
    expect(board()).toBe(0);
  });
});
