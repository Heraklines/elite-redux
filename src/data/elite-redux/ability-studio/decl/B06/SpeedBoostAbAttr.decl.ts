/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B06, Tier B event-effect. See ../PRECEDENTS.md.
//
// "At the end of every turn, raise my Speed by 1 stage, unless I only just switched in or I failed to run away" (Speed Boost,
// Max Acceleration). Clauses, in the ORIGINAL order (ab-attrs.ts, SpeedBoostAbAttr; `canApply` is now just the gate):
//   1. gate   `simulated || (!pokemon.turnData.switchedInThisTurn && !pokemon.turnData.failedRunAway)`. The `simulated ||`
//             short-circuit comes first (a preview always passes); then "I did not switch in this turn" and "I did not fail
//             to run away this turn" are the two real conditions staff reasonably change.
//   effect-side `apply`: queues a StatStageChangePhase for Speed +1 (the stat and the amount are now constructor settings, defaults Speed and +1).
// Both users bind the gate to `any[ time.previewing, all[ not time.switched-in-this-turn holder, not time.failed-run-away holder ] ]`,
// the same clauses in the same order (bindings.ts). Staff can replace the IF tree or remove it (for example to boost on the turn I
// switched in).
import { SpeedBoostAbAttr } from "#abilities/ab-attrs";
import { defineDecl } from "#data/elite-redux/ability-studio/define-decl";
import { enumCodec } from "#data/elite-redux/ability-studio/param-codecs";
import { Stat } from "#enums/stat";

export default defineDecl(SpeedBoostAbAttr, {
  tier: "B",
  kind: "event-effect",
  when: "event.end-of-turn",
  label: "Raise a stat every turn (Speed by default)",
  summary: params =>
    `At the end of every turn, my ${params.stat} goes up by ${params.stages} stages. Example: Speed Boost. It does not trigger on the turn I switched in or after I failed to run away.`,
  synonyms: ["speed boost", "speed up each turn", "get faster", "max acceleration", "turn end speed", "gradual speed"],
  examples: ["Raise Speed by 1 stage at the end of every turn, like Speed Boost"],
  params: [
    {
      id: "stat",
      ctorIndex: 0,
      path: "stat",
      control: "select",
      label: "Stat that goes up",
      editable: true,
      // Only the effect reads it; the gate (switched in, failed to run away) never repeats it.
      gateIndependent: true,
      default: "SPD",
      options: ["ATK", "DEF", "SPATK", "SPDEF", "SPD"],
      codec: enumCodec(Stat, "stat"),
    },
    {
      id: "stages",
      ctorIndex: 1,
      path: "stages",
      control: "number",
      min: 1,
      max: 6,
      step: 1,
      label: "Stages it goes up by",
      editable: true,
      gateIndependent: true,
      default: 1,
    },
  ],
  conditions: [
    // The IF staff may swap or drop: "a preview, or I did not just switch in and did not fail to run away".
    { slot: "gate", ctx: "params", removable: true, editable: true },
  ],
  guards: [],
  feasibility: ["The stage can only go up to +6 (the stat change itself fails at the limit)"],
  effect: { id: "effect.stat-stage", params: ["stat", "stages"] },
  reusableAlone: { when: true, if: true, do: true },
  flags: { rng: "none", state: "none", simulated: "respects" },
  probes: [{ name: "end of turn at full HP and at 1 HP", axes: { hp: ["max", 1] } }],
  status: "decomposed",
  notes:
    "Users (2 attrs): Speed Boost (3, attr 0) and Max Acceleration (5379, attr 0, followed by two SpeedBonusToStatAbAttr). Both gates are the library tree any[ time.previewing, all[ not time.switched-in-this-turn, not time.failed-run-away ] ] on the holder: the `simulated ||` short-circuit is the atom time.previewing (frame.simulated), so a staff-replaced gate keeps it only if staff keep that block (harmless today, because a preview only reads the gate). library-completion-s3.test.ts compares the tree with SpeedBoostAbAttr.gate. Oddity, not fixed: the class comment says the simulated check could move to apply. The stat raise is a StatStageChangePhase with showAbility true; at +6 the phase itself reports the stat cannot go higher.",
});
