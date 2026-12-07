/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defineDecl } from "#data/elite-redux/ability-studio/define-decl";
import { enumListCodec } from "#data/elite-redux/ability-studio/param-codecs";
// B09 chunk 2. "Until my first-move bonus is spent, moves with a chosen property get +1 priority" (Cutthroat, Edgelord,
// Coil Up, Quick Charge ...).
//
// Source: src/data/elite-redux/archetypes/first-move-priority.ts, class FirstFlaggedMovePriorityAbAttr (extends
// ChangeMovePriorityAbAttr). Dispatched from Move.getPriority (src/data/moves/move.ts, `applyAbAttrs("ChangeMovePriorityAbAttr")`
// for the USER of the move).
// Clauses of the original canApply, in order:
//   1. `!hasUsedPriority(pokemon)`                 the one-shot memory (tempSummonData[USED_FLAG], set by the sister
//                                                  classes, cleared on switch-out with the rest of tempSummonData)  -> guards()
//   2. `flags.some(flag => move.hasFlag(flag))`    the move carries one of the printed flags (move.hasFlag, NOT
//                                                  doesFlagEffectApply)                                              -> gate (IF)
// apply: `priority.value += amount` (ctor arg, default 1). The constructor passes `() => false` and 0 to the parent, so the parent's own rule and
// amount are dead. No random draw, nothing reads `simulated`.
// Constructor: (flag | flags[], amount = 1). Quick Charge (arrow or reckless moves) and Flicker Jab (horn or punching moves) pass two.
// Tier B: guards = clause 1, gate = clause 2, no prepare, no residual.
//
// The gate of all 9 users is move.inherent-flag (move.hasFlag, the printed flag the class reads), an any group for two flags.
// move.flag is not used: it calls doesFlagEffectApply, which also counts flags OTHER abilities inject (Rapier, Taekkyeon). The
// memory (clause 1) has no atom (R-B09-03) and stays the class's guard.
import { FirstFlaggedMovePriorityAbAttr } from "#data/elite-redux/archetypes/first-move-priority";
import { MoveFlags } from "#enums/move-flags";

export default defineDecl(FirstFlaggedMovePriorityAbAttr, {
  tier: "B",
  kind: "calc-modifier",
  when: "calc.priority",
  label: "Give my first move of one kind a priority boost",
  summary: params =>
    `Until my first-move bonus is spent, my moves of the kind "${params.flags}" get ${params.amount ?? 1} priority and go before normal moves. Other blocks spend and restore the bonus.`,
  synonyms: [
    "first bite goes first",
    "first slash goes first",
    "cutthroat",
    "edgelord",
    "coil up",
    "quick charge",
    "one time priority",
    "priority on entry",
    "go first once",
    "act before the foe",
  ],
  examples: [
    "My first slicing move after I enter gets a priority boost, like Cutthroat",
    "My first biting move goes first, like Sidewinder",
  ],
  params: [
    {
      id: "flags",
      ctorIndex: 0,
      path: "flags",
      control: "text",
      label: "Kinds of move that get the bonus (comma separated, any of them counts)",
      // Decides the SHAPE of the gate (one atom per property, an any group for several): staff replace the whole gate instead.
      editable: false,
      default: "SLICING_MOVE",
      codec: enumListCodec(MoveFlags, "move property"),
    },
    {
      id: "amount",
      gateIndependent: true,
      ctorIndex: 1,
      path: "amount",
      control: "number",
      min: -7,
      max: 7,
      step: 1,
      label: "Priority steps added to the move (+1 = one step earlier)",
      editable: true,
      default: 1,
    },
  ],
  conditions: [
    // The gate: "the move carries the printed property". Each user's binding names its own list (bindings.ts).
    { slot: "gate", ctx: "params", removable: true, editable: true },
  ],
  guards: [],
  feasibility: [
    "The bonus must not be spent yet (it is spent by a move of the chosen kind, and some abilities give it back); it resets when I switch out",
  ],
  effect: { id: "effect.change-priority", params: ["amount"] },
  reusableAlone: { when: true, if: true, do: true },
  flags: { rng: "none", state: "entry", simulated: "ignores" },
  probes: [
    {
      name: "my attack against a foe that uses a status, a physical and a special move",
      axes: { foeMove: ["TACKLE", "WATER_GUN"] },
    },
  ],
  status: "decomposed",
  notes:
    "Tier B. 9 users: Coil Up (5040 attr 0), Sidewinder (5380 attr 0), Cutthroat (5444 attr 0), Edgelord (5583 attr 0), Curlipede (5687 attr 1), First Serpent (5933 attr 0), Head First (6033 attr 0), Quick Charge (6092 attr 0, two flags), Flicker Jab (6093 attr 0, two flags). All 9 gates are bound to move.inherent-flag (the class's own move.hasFlag call on the printed property; an any group for the two-flag users, in the live list's order); move.flag is not used because it also sees flags other abilities inject (Rapier, Taekkyeon). The priority step is the constructor argument amount (default 1, so all 9 users keep +1); the parent's changeAmount is 0 and never used. The memory lives in tempSummonData under a module-private Symbol; the sister classes ConsumeFirstFlaggedMovePriorityAbAttr, ConsumeFirstFlaggedMoveOnUseAbAttr and RearmFirstFlaggedMoveOnMoveAbAttr write it. The rebuild shares it because it reads the same Symbol. Parent ChangeMovePriorityAbAttr (B05) will get its own gate/gateOverride members; at merge this class's gateOverride and gate need the `override` keyword.",
});
