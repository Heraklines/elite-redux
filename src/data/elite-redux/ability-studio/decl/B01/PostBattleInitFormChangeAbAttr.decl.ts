/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B01, Tier A event-effect whose one constructor argument is a NUMBER-returning closure. See ../PRECEDENTS.md.
//
// "When a battle begins, if my form is not the one my form function names, run my ability's form change." Clauses:
//   - `canApply`: `formFunc(pokemon) !== pokemon.formIndex` = feasibility (nothing to change when the form is right),
//     then `!simulated` = the class does nothing for a simulated call (no side effect either way, so "respects").
//     The order matters only in that `formFunc` runs BEFORE the simulated test; every user's function is pure.
//   - `apply`: `globalScene.triggerPokemonFormChange(pokemon, SpeciesFormChangeAbilityTrigger, false)`. The function's
//     number is only used to DECIDE whether a change is needed; the target form always comes from the species'
//     registered ability-trigger form changes. Unusual, but it is what the game does and it is kept.
// Dispatch: applyAbAttrs("PostBattleInitAbAttr", { pokemon }) at battle-scene.ts:2684 and in two mystery encounters
// (colosseum, the-winstrate-challenge). `simulated` is never passed there, so it is undefined (falsy).
//
// THE CLOSURE: `formFunc` answers "which form index should I have?" with a number, not a yes/no. Its only consumer is
// the `!== pokemon.formIndex` test above, so the slot is a "form-gate" (define-decl.ts): the bound library rule answers
// "my form changes now", and the adapter returns -1 (never a form index) for yes and the current form index for no.
// Every user but Revelation is bound (bindings.ts); Revelation's form number is found at start-up and stays legacy.
import { PostBattleInitFormChangeAbAttr } from "#abilities/ab-attrs";
import { defineDecl } from "#data/elite-redux/ability-studio/define-decl";

export default defineDecl(PostBattleInitFormChangeAbAttr, {
  tier: "A",
  kind: "event-effect",
  when: "event.battle-start",
  label: "Reset my form when a battle begins",
  summary: () =>
    "When a battle begins, my form is set back to the right one for my ability. Example: Zen Mode or Ice Face go back to their normal form.",
  synonyms: ["revert form", "reset form", "back to normal form", "zen mode", "disguise", "start in base form"],
  examples: ["Return to my normal form at the start of every battle, like Zen Mode"],
  params: [],
  noParamsReason:
    "The only argument is a function that returns a form number; the class only asks whether that number differs from my current form, which is the yes/no rule of the form-gate slot. There is no number or word staff could type.",
  conditions: [
    // A form function whose only consumer tests `formFunc(p) !== p.formIndex`: the rule is "my form changes now".
    { slot: "ctor:0", ctx: "form-gate", path: "formFunc", removable: false, editable: false },
  ],
  guards: [],
  feasibility: [
    "The form must differ from the form my ability asks for",
    "Does nothing in a simulated preview",
    "The species must have a form change registered for its ability (otherwise nothing happens)",
  ],
  effect: { id: "effect.ability-form-change", params: [] },
  reusableAlone: { when: true, if: false, do: true },
  flags: { rng: "none", state: "none", simulated: "respects" },
  probes: [{ name: "start of a battle", axes: {} }],
  l2StaticReason:
    "The shared battle-start template never calls applyAbAttrs for the start of a battle, so no template evaluates this attr; the test/tests/elite-redux/decomp/B01/post-battle-init.test.ts drives the real dispatch with a stand-in form function.",
  status: "decomposed",
  notes:
    "Users (10 attrs): Zen Mode, Schooling, Disguise (attr 3), Ice Face (attr 5), Zero to Hero (attr 2) and Patchwork (attr 3) return 0 (bound: not form number 0); Shields Down returns formIndex % 7, keeping its colour (bound: form number at least 7); Battle Bond returns 1 and carries an attr-level condition (Greninja, not fused; bound: not form number 1); Power Construct returns formIndex - 2 and carries an attr-level condition (form 4 or 5; bound: always, since formIndex - 2 never equals formIndex); Revelation returns the School form above 25% HP and the base form at or below it (legacy: its form number is found at start-up). test/tests/elite-redux/decomp/B01/post-battle-init.test.ts compares every bound site with its live function over every form index. The class is also pushed by init-elite-redux-unown-school.ts (Revelation) and appears in Pokemon.FORM_CHANGE_DRIVER_ATTRS (pokemon.ts:3581), which lets a locked innate still drive a form change. The effect is effect.ability-form-change ('Change to the form my ability asks for'): the target form comes from the species' registered ability-trigger form changes, never from the closure number (R-B01-4).",
});
