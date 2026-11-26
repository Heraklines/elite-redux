/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B07 / event effect (Synchronize's nature half), Tier C, WHEN event.wild-pokemon-created (dispatch key SyncEncounterNatureAbAttr,
// provides holder and other). No battle scenario reaches the moment, so L2 accepts the written l2StaticReason below and the
// dispatch is driven directly (original, rebuilt, control) in test/tests/elite-redux/decomp/B07/flag-sites.test.ts.
//
// Clause classification (read from the source, in the original order):
//   canApply  none of its own (AbAttr default: true; `showAbility` is false, `super(false)`).
//   apply     `target.setNature(pokemon.getNature())`  -> the effect. No chance roll in the class (vanilla gen 5+ has 50%,
//             this game copies every time), no closure, no random draw.
// Dispatch (encounter-phase.ts, wild encounters only): for each generated wild Pokemon, for each of the player's front
// party members in REVERSE order, `applyAbAttrs("SyncEncounterNatureAbAttr", { pokemon: playerPokemon, target: enemy })`.
// Reverse order means the FIRST party member's Synchronize is applied last and wins when several hold it.
import { SyncEncounterNatureAbAttr } from "#abilities/ab-attrs";
import { defineDecl } from "#data/elite-redux/ability-studio/define-decl";

export default defineDecl(SyncEncounterNatureAbAttr, {
  tier: "C",
  kind: "event-effect",
  when: "event.wild-pokemon-created",
  label: "Give wild Pokemon my nature",
  summary: () =>
    "Every wild Pokemon that appears gets the same nature as me. Example: with an Adamant lead, wild Pokemon are Adamant too. If several party members have it, the first in the party wins.",
  synonyms: ["synchronize", "copy nature", "same nature", "match nature", "wild nature", "nature sync"],
  examples: ["Wild Pokemon get my nature, like Synchronize"],
  params: [],
  noParamsReason:
    "A fixed rule with nothing to choose: the wild Pokemon always gets the holder's own nature. The class has no constructor argument (`super(false)` only).",
  conditions: [],
  guards: [],
  feasibility: ["Only happens for wild Pokemon created for an encounter, and only for the front of the player's party"],
  effect: { id: "effect.package", params: [] },
  reusableAlone: { when: true, if: true, do: true },
  flags: { rng: "none", state: "none", simulated: "ignores" },
  probes: [{ name: "a wild Pokemon is created while the holder leads", axes: {} }],
  l2StaticReason:
    "The dispatch lives in the wild encounter generation (EncounterPhase), before any battle exists, so no scenario template of the battle twin can reach it. It is driven directly with a fresh target Pokemon in test/tests/elite-redux/decomp/B07/flag-sites.test.ts.",
  status: "decomposed",
  notes:
    "Event effect, Tier C, one-piece effect (no library effect copies a nature, R-B07-5). Read only by encounter-phase.ts. User: Synchronize (28, attr 0); its second attr SynchronizeStatusAbAttr (status copy) is another class. Observation (not fixed): the nature of the first party member wins because the loop runs in reverse; the class itself has no 50% roll.",
});
