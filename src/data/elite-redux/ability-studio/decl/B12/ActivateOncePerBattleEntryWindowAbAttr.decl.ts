/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B12 chunk 2. "The first time I enter, open a named timed window" (the first half of Forewarn's two-turn Soothsayer shield).
//
// Source: src/data/elite-redux/archetypes/time-limited-effectiveness-floor.ts, ActivateOncePerBattleEntryWindowAbAttr (extends
// PostSummonAbAttr). Constructor: `(key)`, a non-empty name; `super(true)`. Clauses, in the original order (Tier B):
//   canApply  `!pokemon.waveData.entryEffectsFired.has(key)`                              GATE (replaceable): the window was not opened yet
//                                                                                         in this wave
//   apply     skipped when `simulated` OR when the key is already present (second guard, same test as the gate); then
//               1. `pokemon.waveData.entryEffectsFired.add(key)`                 remember "opened" for the rest of the wave
//               2. `pokemon.tempSummonData.abilityEntryWindows.add(key)`         open the window (reset when I switch out)
// The window is read by TimeLimitedEffectivenessFloorAbAttr (its `activeWindowKey`). No random draw.
//
// Tier B and package for the effect only: no library effect opens a named window (request R-B12-15) and no atom reads one (R-B12-16).
// The trigger is the shared WHEN and the gate is the replaceable condition; the key is a typed setting.
import { defineDecl } from "#data/elite-redux/ability-studio/define-decl";
import { ActivateOncePerBattleEntryWindowAbAttr } from "#data/elite-redux/archetypes/time-limited-effectiveness-floor";

export default defineDecl(ActivateOncePerBattleEntryWindowAbAttr, {
  tier: "B",
  kind: "package",
  when: "event.on-entry",
  label: "Start a shield timer the first time I enter (like Forewarn)",
  summary: params =>
    `The first time I enter in a wave, I start a timer called "${params.key}". It lasts until I leave the field and cannot restart in the same wave. Shields with the same timer name use it.`,
  synonyms: [
    "start a timer when I enter",
    "first entry only",
    "once per wave on entry",
    "first switch-in timer",
    "temporary shield timer",
    "forewarn",
  ],
  examples: ["The first time I enter, start a shield timer that lasts until I leave, like Forewarn"],
  params: [
    {
      id: "key",
      ctorIndex: 0,
      path: "key",
      control: "text",
      label: "Name of the timer (any short text; the shield that uses this timer must use the same name)",
      editable: true,
      default: "entry-window",
    },
  ],
  // The name is also the memory key the gate reads (the library atom time.once-per-unused), so a moved setting must move the gate's key.
  gateParams: [{ param: "key", block: "time.once-per-unused", field: "key" }],
  conditions: [
    // The gate: "the window has not been opened in this wave yet", time.once-per-unused { wave, key }: the same read of
    // waveData.entryEffectsFired, and the atom never writes (the class's apply writes the key and opens the window).
    { slot: "gate", ctx: "params", lib: "time.once-per-unused", removable: true, editable: true },
  ],
  guards: [],
  feasibility: [
    "Nothing happens when the game only previews the move",
    "The window closes when I leave the field and cannot reopen in the same wave",
  ],
  effect: { id: "effect.package", params: ["key"] },
  reusableAlone: { when: true, if: true, do: true },
  flags: { rng: "none", state: "entry", simulated: "respects" },
  probes: [{ name: "first entry, then a second entry in the same wave", axes: {} }],
  l2StaticReason:
    "The effect is a package (no library effect opens a named window, R-B12-15), so the shared L2 has no composed rule to twin. B12's own test (B12/chunk2.test.ts) drives the original attr through two entries and a simulated entry, and drives the original gate and the rebuilt gate (time.once-per-unused) on the same Pokemon before and after the window opened.",
  status: "decomposed",
  notes:
    "Package for the effect only: opening a NAMED window (an entry-local flag in `tempSummonData.abilityEntryWindows` that resets on switch, plus the per-wave 'already opened' memory) has no library effect (R-B12-15) and the window has no reading atom (R-B12-16: `time.in-entry-window{key}`). 1 attr: Forewarn (108 attr 1, key 'upgrade:forewarn:two-turn-soothsayer', the shipped upgrade that gives Forewarn a two-turn Soothsayer; attr 0 is EntryEffectAbAttr, attr 2 TimeLimitedEffectivenessFloorAbAttr). The gate is `canApply` moved into `gate` (Tier B split, pure move of code), bound to time.once-per-unused { wave, key }: the same read of `waveData.entryEffectsFired`, and the atom never writes. (time.once-per { wave, key } would read AND write the same Set right BEFORE this class's `apply` runs, and `apply` returns early when the key is already present, so the window would never open; a test in B12/chunk2.test.ts proves it.) Oddities, not fixed: (a) the name says 'once per battle' but the memory is `waveData`, which is reset every wave, so the window opens once per WAVE; (b) `apply` re-tests the key although the dispatcher already ran `canApply`, which is harmless but is what makes the writing once-per atom unusable; (c) a simulated call neither opens the window nor remembers the key.",
});
