<!--
SPDX-FileCopyrightText: 2024-2026 Pagefault Games

SPDX-License-Identifier: AGPL-3.0-only
-->

# Completion pass: plan

Branch `decomp/all`, planned against HEAD `639c9976c5` (2026-11-26). This document was written read-only: no code,
declaration or test was changed. The per-site evidence (closure source line, atom evaluator line, every legacy site of
the batch) is in `requests/completion/work/Bnn.md`; the Unpack rows each batch starts from are in
`requests/completion/work/gates-Bnn.json` (extracted from `editor/data/gates.json` at HEAD).

Goal: every declaration uses the blocks the library now has, so more attrs count as fully decomposed
(`test/tests/elite-redux/decomp/harness/coverage.ts` `classifyAttr`) and more Unpack rows in `editor/data/gates.json`
become `unpackable: true`, with **zero change to battle behaviour**.

## 0. Baseline

`editor/data/gates.json` at HEAD: 2375 rows (one per ability attr of a declaration with one `effect` and no `branches`).

| Reason (staff text) | Rows | Where it is decided (dump-composition-data.test.ts) |
|---|---|---|
| unpackable | 384 | line 183 |
| its trigger or its effect is not wired into the block builder yet | 1410 | line 104: WHEN not `composable` or effect not `implemented` |
| this ability uses settings the block does not have yet | 293 | line 172-177: a `decl.effect.params` id is not a setting of the block |
| a condition of this ability has not been rebuilt from blocks yet | 209 | line 130-150: a slot bound with `bindLegacyClosure` |
| the ability also has a condition of its own that blocks cannot express yet | 59 | line 112-120: `extraCondition` or ability `.conditions` |
| this ability's settings do not fit the block's choices yet | 20 | line 177: a value outside the block's choices / not an integer |

Of the 1410: 675 have neither a composable WHEN nor an implemented effect, 504 have a composable WHEN but an
unimplemented effect (mostly `effect.package` 584 overall, `effect.negate` 204, `effect.apply-tag` 163), and 231 have an
implemented effect on a WHEN that is not composable (calc.stat-value 87, calc.hit-count 40, event.biome-changed 24,
event.stat-changed 20, event.on-win 12, event.after-crit-taken 11, calc.foe-stat-value 11, event.switch-out 6,
event.ally-stat-changed 6, and 14 more on eleven other WHENs). Only 12 of 112 WHENs are composable.

Coverage fixture (`test/fixtures/elite-redux/ability-studio/decomp-coverage.json`, written 2026-11-25 14:58, before
the library completion): attrs full 294 / 2875, abilities full 53 / 1285. An attr is "full" only when its declaration
is not a package, not exempt, not Tier C, has **no guards and no feasibility lines**, and every declared condition slot
has a library binding. Only 41 of the 609 declarations have no guards, no feasibility and are not Tier C, so most
rebinds raise the Unpack count and the "bound" share but do not, alone, make an attr "full"; the expected-gain
numbers below count both separately.

## 1. Work types

### a. Legacy-closure rebinding

**What changes.** In the batch's own `decl/Bnn/bindings.ts`, one `bindLegacyClosure(abilityId, attrIndex, reason, slot)`
becomes `bindCondition(abilityId, attrIndex, spec, slot)` with the same `slot`
(`src/data/elite-redux/ability-studio/bindings.ts:60-77` vs `81-97`). Loops over a site list (`legacyEach`, `for ... of`)
are split: the sites that become exact move to a `bindEach(spec, sites, slot)` call (the helper of
`decl/B02/bindings.ts:15-19`), the rest stay in the legacy loop with their reason. The spec is written in the short form
(`{ id: "atom", ...settings }`, `{ all | any: [...] }`, `{ not: ... }`), normalised by `normalizeBindingSpec`
(`bindings.ts:38-58`) and validated for ids and settings by `validateConditionSpec` at load.

Existing example of exactly this shape, `decl/B02/bindings.ts` (Two-Faced, MoveTypeChangeAbAttr ctor:1):

```ts
const RAW_NORMAL = { id: "move.type", type: "NORMAL", effective: false };
bindCondition(5486, 8, { all: [{ not: { id: "mon.in-form", who: "holder", key: "hangry" } }, RAW_NORMAL] }, "ctor:1");
```

**gateParams.** Only for slot `"gate"` of a Tier B class: when the spec repeats an editable class param as a literal
(a chance, a type, a threshold), the declaration must list it in `gateParams` (`define-decl.ts:166-184`, applied by
`build-attr.ts:182-222` `applyGateParams` in `recomposeAttr`, and by the dump at line 135). L0 refuses an editable param
of a gated class that is neither `gateIndependent` nor in `gateParams` (`decl-lint.ts:118-131`). Example:
`decl/B02/PostDefendMoveDisableAbAttr.decl.ts:43` `gateParams: [{ param: "chance", block: "rng.chance", field: "pct" }]`.
Use `occurrence` when the gate repeats the same block once per setting and `unusedValue` for a "NONE" slot
(`decl/B10/PostAttackSetTerrainByMoveTypeAbAttr.decl.ts`). A `ctor:N` slot has no gateParams: its binding replaces the
closure itself, so a literal there must equal the instance's own literal per site (which is why ctor bindings are
written per ability).

**Rules.** The spec must have the same reads, the same short-circuit order and the same RNG draws in the same position
as the closure (spec section 3, checklist step 7). The atoms flagged in `requests/triage/README.md` ("Read before the
completion pass rebinds anything") and LIBRARY-DECISIONS section 5 "Deferred" (`time.once-per` for B08-26, B08-48,
B15-7) are never used. Order constraints from BUILT-A: `rng.chance` before `move.chosen-is-damaging` (A19);
`not-simulated` before `time.max-uses-per-wave` (A25); `move.type-is-mine` reads `frame.holder` (A1); `stat.is` sees the
first stat only (A2); `move.can-be-multi-strike-enhanced` needs `moveUser` (A13); `foe.average-defense-not-higher`
contains the feasibility, so Download needs the atom and its negation (A15). Also update the slot's `lib` note in the
declaration (`DeclCondition.lib`) when it names the missing atom, and remove the request id from `notes` once answered.

**Why a rebind cannot change a battle.** No game module outside `ability-studio/` imports `decl-registry.ts`,
`bindings.ts` or `catalog.ts` (checked with grep at HEAD). A binding only reaches an attr through `recomposeAttr` /
`buildAttr` (`build-attr.ts:228-263`), which build a fresh instance and set `gateOverride` on it
(`gate-residual.ts:16, 41-43`); the live attrs built by `init-abilities.ts` and the archetype dispatcher keep the class
code. What a rebind changes is the harness (L1/L2 now compare the class with the blocks), the coverage numbers and the
Unpack table (staff can now replace the class with blocks), which is why the proof below is still required.

**Proof.**
1. L0 for the class: `DECOMP_CLASSES=<Class> npx vitest run test/tests/elite-redux/decomp/harness/l0-lint.test.ts`.
2. L1: `DECOMP_CLASSES=<Class> npx vitest run test/tests/elite-redux/decomp/harness/l1.test.ts`. Structural identity: the
   recomposed attr equals the live one. Predicate differential (`ctor:N` slots with ctx attack/defend/holder only,
   `harness/differential.ts:187`): `bindingCases` evaluates the ORIGINAL closure and the compiled spec over the state grid
   with draws counted; the "bindings=" count of the `DECOMP_L1 differential` line must rise by the rebound `ctor:N` sites.
   Gate slots (ctx params) are proven by the attr differential (`runAttrDifferential`, rebuilt with `recomposeAttr`),
   which needs a `PARAM_BUILDERS` entry for the WHEN (`harness/world.ts:328`); "noParamBuilder" must not list the site.
3. L2: `DECOMP_CLASSES=<Class> DECOMP_L2_MODE=all npx vitest run test/tests/elite-redux/decomp/harness/l2-twin.test.ts`
   (battle twin of every ability using the class). B08 runs with `--maxWorkers=2`; a worker that dies of heap exhaustion
   can still exit 0, so green means exit 0 AND a passing "Tests" summary line.
4. Where the grid cannot reach a clause the atom reads (a Tera species, a charge count, a marker, a wave counter), add a
   boundary test in `test/tests/elite-redux/decomp/Bnn/` that drives the original closure and the compiled spec on the
   same Pokemon for both answers (the shape of `library-completion-wave-a.test.ts`, "answers like X.gate").
5. After the batch: regenerate `editor/data/gates.json`
   (`ER_SCENARIO=1 npx vitest run test/tests/elite-redux/tools/dump-composition-data.test.ts`) and the coverage fixture
   (`ER_WRITE_COVERAGE=1 npx vitest run test/tests/elite-redux/decomp/harness/coverage.test.ts`); the ratchet only moves up.

### b. Settings whose names differ from the block's (293 rows)

**Decision: a per-declaration mapping in the declaration (serial prerequisite S1). Block settings are not renamed.**

Why not rename: a block setting name is part of every saved staff composition. `vocabulary/params.ts:153` rejects a
setting the block does not have ("has no setting called"), and `ability-blueprint.ts:642-643` runs
`validateComposition` on every stored blueprint `composition`, so renaming `percent`, `status` or `multiplier` would make
existing blueprints fail to load. The `v1Effect` payloads of the live entries (`vocabulary/effects-library.ts`) read
those names too.

Why the mapping is safe: `decl.effect` is description only. Its readers are `catalog.ts:107,114` (blocks.json),
`decl-lint.ts:178-194` (L0) and `dump-composition-data.test.ts:83-160` (gates.json). `buildAttr` / `recomposeAttr`
(`build-attr.ts:76-166, 228-263`) never read it, so no battle path changes. What a mapping does change is what
**Unpack** produces: the editor replaces the class with the block (`editor/composition-builder.js:831-882` builds
`{ when, if, do: gate.do }`, no guards). So a mapping is only allowed when the block with the mapped settings is the
class formula, proven by a twin test (the BUILT-BC twin table, or a new one written by the batch).

Shape (S1 adds it; batches only fill it):

```ts
// define-decl.ts, next to DeclEffect
export interface DeclEffectSetting {
  /** The block setting this entry fills. */
  readonly setting: string;
  /** The class param that feeds it; absent = the constant `value`. */
  readonly param?: string;
  readonly value?: ParamValue;
  /** Numeric: setting = param * scale + offset (DamageReduction: scale -1, offset 1). */
  readonly scale?: number;
  readonly offset?: number;
  /** Value table, applied before scale/offset ("Me" -> "me", 6.25 -> 16). */
  readonly values?: Readonly<Record<string, ParamValue>>;
}
export interface DeclEffect {
  readonly id: string;
  readonly params: readonly string[];
  /** How the class params fill the block's settings when they are not named alike. Absent = same names (today). */
  readonly settings?: readonly DeclEffectSetting[];
}
```

Two declarations as they would read (B11 PriorityModifier, a rename; B08 DamageReduction, a linear map), each with the
NEW twin its worklist names:

```ts
effect: { id: "effect.change-priority", params: ["priority"], settings: [{ setting: "amount", param: "priority" }] },
effect: {
  id: "effect.multiply-damage-taken",
  params: ["reduction", "affectsFixedDamage"],
  settings: [
    { setting: "multiplier", param: "reduction", scale: -1, offset: 1 },
    { setting: "affectsFixedDamage", param: "affectsFixedDamage" },
  ],
},
```

### c. Settings that do not fit the block's choices (20 rows)

Same mechanism as b (a `values` table, a numeric transform or a constant), or a retarget to the block that has the
choice. Of the 20 rows, the batch readers found an exact block for 3 (FirstDefendAttackerAtkDrop 5690:1 via
`effect.stat-stages`, StatChangeOnCategoryAttack 5425:0, Wind Rider 274:1 via `effect.stat-stage-on-highest`, each with S1
and a NEW twin); the other 17 stay: PassiveRecovery x14 (6.25 would map to `effect.heal-fraction-of-max-hp` `denominator: 16`, but neither
heal block shows the class's heal message and the BUILT-BC twin covers only "my adjacent allies"), PostTurnResetStatus x2
(cure message and ailments differ), HeavyweightDrop 5982:1. `target: "Me"`-style class choices map through `values` to the
block's `holder` / `me`. Proof as in b.

### d. Parked `*.decl.pending.ts`

`decl-registry.ts:37-38` loads `./decl/**/*.decl.ts` and `./decl/**/bindings.ts` only, so a parked file is activated by
renaming it (and moving its bindings into the batch's `bindings.ts`). Each needs its WHEN to exist and own the dispatch
key (L0), an `l2StaticReason` or a reachable scenario, then L0/L1/L2 for the class. Details in the B07 worklist.

### e. Shared changes (serial, section 2)

Anything in `vocabulary/`, `define-decl.ts`, `build-attr.ts`, `bindings.ts`, `decl-lint.ts`, the harness, or the dump
generator. These run before (or between) the parallel batch waves, never alongside them.

### f. Effect retarget (decl.effect -> a now-implemented block)

Not in the original list but required by "use the blocks": many declarations still name `effect.package` or a planned
id for a class that a BUILT-BC block now reproduces (the "classes that can use it" column). The change is
`effect: { id: "<new block>", params: [...], settings: [...] }` in the batch's own declaration, plus `kind` from
`"package"` to `"event-effect"`/`"calc-modifier"` where the class was a package only because the effect was missing.
Same proof as b: an existing BUILT-BC twin or a new twin test in `test/tests/elite-redux/decomp/Bnn/`, then L0, and the
gates regeneration. Exceptions recorded by BUILT-BC are not retargeted unless the class lacks the feature:
`effect.force-other-out` has no once-per-switch-in memory; `effect.drain-pp` has no refund; `effect.clear-marker` does
nothing while previewing (BallasterReset clears anyway); `effect.scripted-move-at` does not expose `nonReflectable` and
refuses a preview where PostSummonScriptedMove.canApply passes; carriers always show the ability banner on event moments
(PreSwitchOutHeal, PreSwitchOutResetStatus, the side cure and PostAttackRemoveTargetType are `showAbility = false`);
`effect.steal-item` has no `berryOnly`; `effect.hurt-percent-of-max-hp` / `effect.drain-adjacent-foes` share a
re-entrancy latch the classes do not have.

### g. Binding corrections and declaration text that go with a rebind (batch-local, no shared file)

- Existing bindings that read the wrong engine call (exact for shipped content only; zero battle change to correct):
  `move.flag` (= `doesFlagEffectApply`, which also answers for an injected flag) where the class calls `move.hasFlag`;
  correct to `move.inherent-flag`: Irradiated Fist 6035:0 (B16), Precise Fist 5112:2 (B18), Deadeye 5984:0 and 5984:1,
  Spirit Punch 5983:0, Heavyweight 5982:0, 5982:1, 5997:1 (B13).
- `gateParams` that name a block that does not exist or was renamed, so `applyGateParams` never patches the gate (an edit
  of the setting would not move the compiled gate): ErDefeatistStatMultiplierAbAttr `hp.ratio-at-most` -> `hp.at-most`,
  ElectromancyEffectChanceAbAttr `move.can-inflict-status` -> `move.inflicts-status` (B16; LIBRARY-DECISIONS section 5).
- Every rebound class whose `l2StaticReason` says the gate is a legacy closure must lose that text, otherwise the L2 twin
  is skipped (listed per file: B12 five decls, B14 six decls, B15 five, B16 five, B17 four). Remove the
  "legacy-closure-pending-request R-..." markers from `notes` and the `lib` hint of the slot.
- `test/tests/elite-redux/decomp/precedents/precedents.test.ts:80-84` lists the legacy sites of the precedents; it becomes
  `["Sugar Rush"]` after the two precedent rebinds.

### Proof matrix (what each work type must show before the batch commits)

| Work type | L0 | L1 | L2 | Twin / direct test | Regenerate |
|---|---|---|---|---|---|
| a. rebind, `ctor:N` slot (ctx attack/defend/holder) | yes | predicate differential (`bindingCases`, original closure vs compiled spec, draws counted) | `DECOMP_L2_MODE=all` | direct test when the grid has no state that separates the answers (Tera, charge, marker, wave counter, fog) | gates.json, coverage |
| a. rebind, `gate` slot (ctx params) | yes | attr differential only (`runAttrDifferential` rebuilds with `recomposeAttr`; the predicate differential skips `params` slots, `harness/differential.ts:187`); needs a `PARAM_BUILDERS` entry for the WHEN (`harness/world.ts:328`), otherwise the site lands in `noParamBuilder` and is unproven | `DECOMP_L2_MODE=all` | direct gate test when the class reads the gate inside `apply` (Oracle 6047:1/2, Perpetual Motion 6022:2; pattern `B16/chunk2.test.ts:354`) | gates.json, coverage |
| b/c/f. effect mapping or retarget | yes (S1 lint of the entries) | identity unchanged (decl.effect is not read by build) | not needed for battle (no battle path changes) | twin "block with mapped settings == class" (BUILT-BC twin table or a NEW one in `decomp/Bnn/`) | gates.json |
| d. activate parked decl | yes | identity | L2 or written `l2StaticReason` accepted by S5 | the class test of B07 | coverage |
| g. corrections | yes | yes | yes | — | gates.json, coverage |

## 2. Serial prerequisites (shared files; never in parallel with batch work)

Run them in this order, each as one change with its own tests; batch waves start after the step they depend on.

| Step | Unblocks | Files | Exact change | Proof |
|---|---|---|---|---|
| **S0 Unpack honesty** (done; per-row proof) | every Unpack gain below; removes rows that are wrong today | `test/tests/elite-redux/decomp/harness/gate-row.ts` (the row builder, shared by the dump and the twin), `harness/unpack-twin.ts`, `define-decl.ts` (`DeclEffect.unpackRows`), `decl-lint.ts` (`unpackRowProblems`), `harness/l0.ts` | A row is offered only when THAT row's key is in `DeclEffect.unpackRows` (its own battle proof). The honesty check (no unbundled guard/feasibility line, every class param reaches a block setting or the gate, no `MOMENT_GATES` check the class lacks) is necessary, never sufficient: it opens no row by itself (an unproven row reads "this rule has not been proven equal to the ability yet"), and a row it refuses opens only with the proof. The structural causes (`structuralUnpackCauses`) and `DeclEffect.unpackHold` close a row whatever its proof. A proof covers one row, never the class. **How a batch proves a row:** in `test/tests/elite-redux/decomp/Bnn/unpack-rows.test.ts`, one line per row key inside an `it`: `await expectUnpackRowMatchesClass("<abilityId>:<attrIndex>", { scenarios })`, then add the key to the declaration's `effect.unpackRows`. Signature: `expectUnpackRowMatchesClass(rowKey: string, options?: { scenarios?: { template?: ScenarioSpec; axes?: Axes }[] }): Promise<void>` (`harness/unpack-twin.ts`; `unpackRowTwin` returns the failures without asserting, for self-tests). It builds the row with the dump's `gateRow`, compiles the rule Unpack writes with `compileComposition`, puts it in place of the class attr (other attrs untouched) and runs the L2 battle twin: the class's declared scenarios plus `scenarios` (add the states the WHEN and the settings depend on: weather, items, non-contact moves, a battle long enough for a duration to run out). Traces must be identical (attr evaluations included), the attr must be reached in every scenario and the class must act at least once. A row that fails stays closed: drop it, do not loosen the proof. L0 fails a key with no `expectUnpackRowMatchesClass("<key>"` call (string literal) under `test/tests/elite-redux/decomp/`, or a key whose attr is another class. The editor puts the unpacked rule first in the composition (compiled right after the componentRules) and refuses Unpack when a LATER componentRule has a part whose class chain (blocks.json `classChain`) shares a class with the unpacked class, or a part of unknown class, so no dispatch pass changes order. What the blueprint inherits from its source abilities (compile-ability-blueprint.ts) is kept too: Unpack sets `flags.bypassFaint` when it removes the last source that worked while fainted, and refuses when it would lower the entry order (`postSummonPriority`, no flag exists) or when a source's values are unknown (ability-components.json carries both per ability). Both in `editor/unpack-order.test.ts`. | dump test; L0; `harness/unpack-twin.test.ts` (Thick Fat 47:0 and Raging Boxer 5057:1 fail it); `editor/unpack-order.test.ts` |
| S1 `DeclEffect.settings` (P1) | 102 rows by mapping, 35 by retarget + mapping | `define-decl.ts` (`DeclEffect`, new `DeclEffectSetting`, section 1b), `dump-composition-data.test.ts:152-160` (build `doParams` through the mapping; a value missing from `values` makes the row "settings do not fit"), `decl-lint.ts:190-194` (each entry names a declared param and a real block setting; constants and table values pass the block's `validateParamValues`), `catalog.ts:107,114` (export `settings` so blocks.json shows the mapping) | Variants the batches need: rename; linear `scale`/`offset` (DamageReduction `multiplier = 1 - reduction`); `values` table (PassiveRecovery 6.25 -> 16, PostTurnDrain 16.6667 -> 1/6 exact, "Myself" -> `me`); constant (`keepExtreme: false`, Metallosis `target: other`); several params into one setting (`params: [...]`, `values` keyed by the joined values, B01 stat-stages); accept-list only (B03 P1-require). | unit test of the mapping in the dump; L0 lint tests |
| S2 Condition contexts | 16 + 10 + 6 sites | `define-decl.ts:47` (`ConditionContext`), `build-attr.ts:43-53` (`adaptCondition`), `vocabulary/evaluate/conditions.ts` (adapters next to `asHolderCondition`), `harness/differential.ts:187-224` (`callClosure` per ctx) | `"form-gate"`: `p => cond({ holder: p, simulated: true }) ? -1 : p.formIndex` (every consumer only tests `formFunc(p) !== p.formIndex`: `ab-attrs.ts:294-295, 3022-3023, 3783`; apply never reads the number) for PostBattleInitFormChange, PostSummonFormChange, PostVictoryFormChange (B01 9, B03 7). `"stat-change"`: `(target, stats, stages) => cond({ holder: target, stat: stats[0], stages, simulated: true })` for PostStatStageChangeStatStageChange (B02 6). `"holder-move"`: `(pokemon, move) => cond({ holder: pokemon, move, moveUser: pokemon, simulated: true })` for MoveAbilityBypass, SuperEffectiveMoveAbilityBypass, PreventBypassSpeedChance (B07 10). Each declaration then changes its slot `ctx` from `"none"` (batch-local, after S2). | L1 differential on the new ctx with a self-test that a wrong spec fails (`selftest-drift.test.ts` pattern) |
| S3 Atoms | 9 + 2 + 2 + 1 sites | `vocabulary/conditions-library.ts`, `evaluate/conditions.ts`, `texts-conditions.ts`, a test in `library-completion-*.test.ts` | `hit.credited-knock-out` (the formula of guard `credited-with-the-knock-out`, `evaluate/guards.ts:99-102`, as a condition; bindings cannot name guards): StatTriggerOnKo 9 sites (B12). `time.previewing` = `frame.simulated` (the negation of guard `not-simulated`): Speed Boost x2 (B06). `stat.is-highest` gains `who` (default holder, today's call): Flower Gift 122:5/6 (B18). `who: first-active-ally` = `holder.getAllies().find(a => a?.isActive(true))` in `holderLikeOf` (`evaluate/frame.ts:138-149`) without changing `frame.ally`: Synchronized Current 5921:2 (B14). | boundary tests against the class closure |
| S4 Frame and slot facts | 3 + 1 + 2 sites | `vocabulary/when-registry.ts:802-805, 568-577, 1247-1270`, `evaluate/frame.ts:93` | `calc.ability-bypass`: provides `[H, O, M, MU]`, `WHEN_MOVE_USER["calc.ability-bypass"] = "holder"` (B07 3). `calc.effect-chance`: add `MU`, `WHEN_MOVE_USER["calc.effect-chance"] = "holder"` (the only dispatch passes `pokemon: user`, `move.ts:2040-2045`) (B12 5475:1). D6: `other` = `raw.defender` for `calc.defensive-stat-pick` only, not in the global `firstPokemon` list (B08 Exploit Weakness, Relentless). No current binding reads those frames, so nothing live changes. | l3-compile matrix; carrier parity |
| S5 Harness | B07 pending decls, 1 B03 site | `harness/scenarios.ts`, `harness/l2-twin.test.ts`, `harness/l0.ts` / `decl-lint.ts:72-79`, `catalog.ts:64-69` | L2: accept the written `l2StaticReason` of `event.wild-pokemon-created` and `event.ability-lost` (no scenario can reach them) in a single-class run, or add a template entry. L0/catalog: a declaration with status `exempt` whose dispatch key is in `UNEXPOSED_DISPATCH_KEYS` may name no WHEN (LIBRARY-DECISIONS section 5, the two AI classes). Foe-species axis for the Spectralize L2 twin (B03 c1-20). | harness self-tests |
| S6 WHEN wiring (one WHEN per change) | rows listed per WHEN below | `when-registry.ts` (`composable: true`), `compile-composition.ts` (`MOMENT_GATES`, `ENGINE_FIELDS`, `SHOWS_ABILITY` as the class needs), `carrier-parity.test.ts` (`DO_BY_WHEN`), the WHEN split of LIBRARY-DECISIONS section 5 where the carrier would hang on a shared key | Order by gain: `calc.stat-value` (up to 62 StatMultiplier + 16 B11 + 5 B12; FieldMultiplyStat reads `attr.stat` of other holders, `ab-attrs.ts:1875`, so `calc.foe-stat-value` needs `ENGINE_FIELDS` first), `calc.effect-chance` (B02 4, B08 2, B12 7, B16 1), `event.on-win` (B11 7, B03 12), `calc.crit-multiplier` (B05 4, B08 4), `calc.accuracy` (B05 3, B13 1), `calc.crit-stage` (B05 1, B08 2), `calc.incoming-effect-chance` (B02 3, B11 2), `calc.trap-check` (B06 3), `event.leave-field` (B04 6, with a class split), `calc.defensive-stat-pick` (B04 3, B08 2; needs S4 D6 and the `statChoice` rename, BUILT-BC review 6), `cancel.stat-reflect` (B04 3). Owner decision first: `event.switch-out` (carriers always show the banner; PreSwitchOutHeal and PreSwitchOutResetStatus do not). | carrier parity, l3-compile, a composition-battle test per WHEN |

Items that are NOT in this pass (need an owner or engine decision): A26 `defenderTypes` (Miracle Blade 6064:0), Grit's
gate parameters (6110:0, ADAPTER-grit-params), RelativityAbAttr gate params (5911:0, class edit), the restore-berry class
split (Harvest family x4, class edit), `effect.inflict-status` feasibility `canSetStatus` (Metallosis 6049:1, the 9
precedent status rows), the class-to-block exceptions of 1f.

## 3. Per-batch worklists

Every legacy site of every batch, with the exact spec, is in `requests/completion/WORKLIST.md` (one line each) and with
its evidence (closure source line, atom evaluator line, checked differences) in `requests/completion/work/Bnn.md`.
"Rows" are `editor/data/gates.json` rows; "full" is `classifyAttr`. Unpack counts follow the current dump rule; under S0
each of them also needs its per-row twin (`unpackRows`, S0).

| Batch | Legacy sites | REBIND | needs prereq | STAY | settings rows: S1 / retarget / STAY | effect retargets | new full attrs | new full abilities | rows unpackable: no prereq (hazard) | after S1 | after S6 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B01 | 45 | 35 | 9 form-gate | 1 | 15: 0 / 14 / 1 | 0 | 0 | 0 | 0 (269:0, 269:1) | 18 | 0 |
| B02 | 79 | 49 | 6 stat-change | 24 | 12: 0 / 0 / 12 | 1 (+2 S6) | 15 | 1 | 33 (5 LowHp) | 0 | stat-value <=62, effect-chance 4, incoming 3 |
| B03 | 24 | 14 | 7 form-gate, 1 harness | 2 | 41: 20 / 13 / 8 | 2 | 0 | 0 | 0 | 38 | on-win 12 |
| B04 | 7 | 0 | 4 decl ctx | 3 | 0 | 4 (+12 S6) | 0 | 0 | 2 | 2 | 12 |
| B05 | 10 | 10 | 0 | 0 | 0 | 8 (S6) | 2 | 1 | 2 | 0 | 8 |
| B06 | 25 | 1 | 6 (S3 previewing 2, berry split 4) | 18 | 2: 0 / 0 / 2 | 3 (S6) | 0 | 0 | 0 | 0 | 3 (+2 after S3) |
| B07 | 15 | 1 | 13 (S2 holder-move 10, S4 3) | 1 | 1: 0 / 1 / 0 | 1 | 0 | 0 | 0 | 1 | 0 |
| B08 | 18 | 9 | 2 (S4 D6) | 7 | 122: 56 / 1 / 65 | 4 (S6) | 9 | 5 | 0 | 66 | 10 |
| B09 | 36 | 22 | 0 | 14 | 25: 0 / 0 / 25 | 0 | 0 | 0 | 0 (9 FirstFlaggedMovePriority) | 0 | 0 |
| B10 | 32 | 26 | 0 | 6 | 28: 0 / 0 / 28 | 1 | 0 | 0 | 0 | 3 | 0 |
| B11 | 103 | 95 | 1 (Fog Machine decl) | 7 | 23 (+5): 18 / 6 / 4 | 6 | 5 | 2 | 58 | 30 | 25 |
| B12 | 45 | 33 | 10 (S3 credited-ko 9, S4 1) | 2 | 27: 5 / 0 / 22 | 3 | 0 | 0 | 11 (137:2) | 5 (+8 after S3) | 13 |
| B13 | 15 | 3 | 0 | 12 | 1: 0 / 0 / 1 | 4 | 1 (+2 optional) | 0 | 1 | 3 | 1 |
| B14 | 17 | 8 | 3 (S3 who, grit, A26) | 6 | 0 | 2 (branches) | 4 | 0 | 3 | 0 | 0 |
| B15 | 7 | 5 | 1 (relativity) | 1 | 1: 1 / 0 / 0 | 1 (7 rows) | 1 | 0 | 1 (5908:1) | 8 | 0 |
| B16 | 9 | 6 | 0 | 3 | 0 | 2 (S6) | 4 | 0 | 2 | 0 | 1 |
| B17 | 14 | 5 | 0 | 9 | 0 (6049:1 latent) | 2 | 0 | 0 | 0 (6049:1) | 2 | 0 |
| B18 | 6 | 2 | 2 (S3 who) | 2 | 6: 2 / 0 / 4 | 0 (3 later) | 0 | 0 | 0 | 2 | 0 |
| precedents | 3 | 2 | 0 | 1 | 9: 0 / 0 / 9 | 0 | 2 | 0 | 2 | 0 | 0 |
| **Total** | **510** | **326** | **65** | **119** | **313 (+5): 102 / 35 / 181** | | **43** | **9** | **115 (+20 hazards)** | **178 (+8)** | see S6 |

The 43 new full attrs and 9 full abilities were recomputed across batches from `editor/data/instances.json` buckets: an
ability counts only when every one of its attrs is full afterwards. The abilities: Opportunist (290), Blitz Boxer (5015),
Permafrost (5055), Primal Armor (5056), Thick Skin (5291), Flame Shield (5415), Presto (5468), Feathercoat (5705), Jungle
Fever (5728). Coverage goes from 294 to 337 full attrs and from 53 to 62 full abilities.

Why so few full attrs: of 609 declarations only 41 have no guards, no feasibility and are not Tier C
(`coverage.ts:44-56`). 283 more rebound sites lose their last legacy slot (they become rebuildable from blocks end to
end) but stay "partly" because their class keeps feasibility lines.

### B01 (`decl/B01`, 27 decls)
- REBIND 35: FieldPriorityMoveImmunity x15 gate `move.effective-priority gt 0`; MoveImmunity x8 ctor:0 (`not side.is self`
  + `move.inherent-flag` POWDER/BALLBOMB; Telepathy `mon.is-first-ally` + `move.is-attack-move`; Good as Gold);
  MoveImmunityStatStageChange (Wind Rider and the wind family); Wonder Guard gate `move.is-attack-move` +
  `move.type-multiplier lt 2`; PostDefendApplyArenaTrapTag, PostDefendHpGatedStatStageChange (`hp.crossed-below`
  `damage-value`) x3, PostDefendStatStageChange x3 and PostDefendApplyBattlerTag (Wind Power) on `move.inherent-flag`,
  Seed Sower's PostDefendTerrainChange and PostDefendPartyStatusHeal (`hit.landed-damage`).
- Needs S2 form-gate: 9 PostBattleInitFormChange sites. STAY 1.
- Settings: 14 PostDefendStatStageChange rows -> retarget `effect.stat-stages` with S1 (several params into `target`) and
  the NEW twin "stat-stages (me / the other) twins PostDefendStatStageChangeAbAttr"; Cotton Down 238:0 STAY (`opponentsOnly`).
- Hazards: 269:0 (no twin for PostDefendTerrainChange: NEW twin "set-terrain twins PostDefendTerrainChangeAbAttr"),
  269:1 (block cures one Pokemon, class the whole party: point the decl effect at `effect.package` or keep S0).

### B02 (`decl/B02`, 30 decls)
- REBIND 49: MoveTypeChange ctor:1 x13 (`move.ability-can-change-type` + raw `move.type`; Liquid Voice adds `move.flag`
  SOUND), StatMultiplier ctor:2 x2 (Propeller Tail `field.weather-in-effect`, Jungle Fever `field.terrain-unhidden`),
  MovePowerBoost x29 (raw flag and type atoms) and LowHpMoveTypePowerBoost x5 (`hp.at-most` `rounded-ratio`).
- Needs S2 stat-change: Defiant, Competitive, Contempt, Narcissist, Lucha Libre, Duality (ctor:0 `stage.just-changed`
  lowered). STAY 24 (missing atoms named per row).
- Settings: 12 status rows STAY (no outcome pool, no `canSetStatus`, queued phase). Retarget PostDefendAbilityGive ->
  `effect.give-ability` (twin exists, no S1).
- Hazards: the 5 LowHp rows would unpack without the boosted type (class param `type` is not an effect setting).

### B03 (`decl/B03`, 28 decls)
- REBIND 14, which covers the nine README abilities (all verified exact): PostAttackApplyBattlerTag gate x10 (Stench,
  Pungency, Balloon Bomb, Frostmaw, Deep Cuts, Puncture, Sharp Talons, Icicle Fist, Wrestle Showman, Hollow Ice Zone;
  `move.damaging`, `rng.chance` with `alwaysRoll` where the class always draws, `move.has-flinch-effect`,
  `move.hits-substitute`), IgnoreOpponentStatStages x2 (Grip Pincer, Venoblaze Pincers; `tag.trapped`), Download
  (`foe.average-defense-not-higher`), Synchronize (`status.just-set`). None becomes full (the classes keep feasibility
  lines); Pungency's other attr and Icicle Fist's MovePowerBoost attr stay legacy elsewhere.
- Needs S2 form-gate: 7 (161:1, 197:1, 208:1, 211:1, 248:2, 307:0, 210:0); needs S5 foe-species axis: Spectralize.
- Settings: PostSummonMessage x18 and PostSummonUnnamedMessage x2 -> S1 (`message` -> `text` / `announcement`, twin exists);
  PostSummonStatStageChange 13 -> `effect.stat-stages` + S1 (twin exists, `intimidateRules`); 8 STAY (Fear follow-up).
  Retargets: PostSummonAllyHeal -> `effect.heal-fraction-of-max-hp` (adjacent allies, twin exists), PostSummonRemoveArenaTag
  -> `effect.remove-arena-tags` (twin exists; ER_SMOKESCREEN needs a library alias).
- Hazards today: Sweet Veil 175:1, PostKnockOutStatStageChange x3 on `event.on-ko` (class fires on any faint).

### B04 (`decl/B04`, 30 decls)
- REBIND 0. 4 Flower Veil / Jungle's Guard Grass checks become `mon.has-type{type: GRASS, originalIfStellar: true}` once the
  two declarations change the slot ctx `"none"` -> `"holder"` (batch-local; the adapter exists). STAY 3.
- Retargets: 59:1, 122:1 -> `effect.match-weather-form` (twin exists); 13:1, 6020:2 -> `effect.clear-weather` with S1
  constant `keepExtreme: false` (README: the default keeps extreme weather, these classes clear it). 12 more after S6.
  The 6 switch-out rows STAY (banner).

### B05 (`decl/B05`, 28 decls)
- REBIND 10: Ape Shift (`hp.*` rounded-ratio), Opportunist (`who: any-foe`), Penta-Punch (`move.is-move` ER move), 6
  weather gates (`field.weather-in-effect` with `reapAndSow: true`), Quark Drive (`field.terrain-just-set`).
- Gain: 290:0 and 6015:2 full; Opportunist full. Retargets SetMoveAccuracy, BonusCrit, MultCrit after S6 (two NEW twins).

### B06 (`decl/B06`, 29 decls)
- REBIND 1: Magnet Pull. Needs S3 `time.previewing` + NEW twin "stat-stage twins SpeedBoostAbAttr.apply" (Speed Boost x2);
  Harvest family x4 needs the class split (not this pass). STAY 18 (number-valued form pickers).
- Settings 131:1, 5484:1 STAY (cure message, ailments). ArenaTrap -> `effect.trap-foe` after S6 `calc.trap-check`.

### B07 (`decl/B07`, 24 decls + `pending/`)
- REBIND 1: the Illusion gate. 10 sites need S2 holder-move, 3 need S4 `calc.ability-bypass`. STAY 1 (Honey Gather).
- Wind Rider 274:1 -> `effect.stat-stage-on-highest` + S1 + NEW twin.
- Parked: `SyncEncounterNatureAbAttr.decl.pending.ts`, `IllusionBreakAbAttr.decl.pending.ts`: WHENs exist
  (`when-registry.ts:116`, `:123`); after S5 rename to `.decl.ts`, run L0/L1/L2 (static reason). AiMovegen and
  SummonTerrainAiMovegen (+ `bindings.chunk4.pending.ts`, 43 legacy lines): after S5 exempt rule, rename, set status
  `exempt`, move the bindings into `bindings.ts`; SummonTerrain also needs its class to store its two settings (R-B07-16,
  class edit). Coverage notStarted 49 -> 0 when all four land.

### B08 (`decl/B08`, 34 decls)
- REBIND 9: DamageReduction gates of Permafrost, Primal Armor, Thick Skin, Flame Shield, Dead Bark, Fire Ruler,
  Cryogenesis (`move.type-chart-effectiveness gt 1`), Feathercoat (`move.damaging` + chart between 0 and 1), Bad Omen
  (`move.damaging` + `hit.critical who: holder`). 9 attrs and 5 abilities become full.
- Needs S4 D6: Exploit Weakness, Relentless. STAY 7: Lunar Affinity (localized move names), the six CritStageBonus gates
  (owner decision R-B08-29: `{ all: [] }` equals today's battles because the engine never passes a move; +6 full attrs,
  +Perfectionist if accepted).
- Settings: DamageReduction 56 (+9) -> S1 `multiplier = 1 - reduction` (scale -1, offset 1) + `affectsFixedDamage`, NEW twin
  "multiply-damage-taken equals DamageReductionAbAttr.apply"; 5690:1 -> `effect.stat-stages` + S1 + NEW twin (after-hit adds
  `damage > 0`). STAY 65: ChanceStatusOnAttack 37, ChanceStatusOnHit 10, CounterAttackOnHit 17, AllyAttackPowerBoost 1.
- Retargets after S6: CritStageBonus -> `effect.raise-crit-stage`, CritDamageMultiplier -> `effect.multiply-crit-damage`,
  EffectChanceModifier -> `effect.multiply-effect-chance`, DefenseStatSwapOnStatusedFoe -> `effect.use-weaker-defense`.
- Not to extend: Coward 5165:0 and Anticipation/Telepathy 107:1, 140:2 are already bound to `time.once-per` (LIBRARY-DECISIONS
  section 5 says that is a twin memory); owner decides whether to revert them to legacy.
- L2: B08 runs with `--maxWorkers=2` (heap).

### B09 (`decl/B09`, 36 decls)
- REBIND 22: FirstFlaggedMovePriority x9 and ConsumeFirstFlaggedMovePriority x7 (`move.inherent-flag`),
  ConsumeFirstFlaggedMoveOnUse x2 (`time.last-move-flag`), LifestealOnHit x4 (`move.inherent-flag` MAKES_CONTACT). STAY 14 (R-B09-06 no-move-since-entry, R-B09-12 flag mask).
- Settings 25 STAY: LifestealOnKo (Liquid Ooze, message, full-HP check, biting bonus), TypeAbsorb* (immunity skips status
  moves; no heal or stat part).
- Hazard: after the rebind the 9 FirstFlaggedMovePriority rows pass the dump but drop the "bonus not spent" check. Ship
  with S0, or point the decl effect at `effect.package`. HitMultiplierPower's 16 `extraStrikesOnly` rows are wrong today.

### B10 (`decl/B10`, 37 decls)
- REBIND 26: OnFaintEffect x5 ("attacker exists" written as `any` of the three `side.is` kinds = `other !== undefined`),
  PassiveRecovery sleep users (`status.asleep-or-comatose`), PostAttackScriptedMove x7 (`move.type-counts-as`), No Turning
  Back (decl adds `gateParams` for `tagType`), PostFaintDeferredRevive (Shallow Grave fog, Backup Power
  `field.terrain-unhidden`), PostFaintDetonate x4 (`hit.would-knock-out` `ignoreOneHpMax`), PostSummonClearTerrain x3,
  PostSummonScriptedMove Wishmaker/Daydreamer (`time.max-uses-per-wave`, after the preview check).
  STAY 6.
- Settings 28 STAY: PassiveRecovery 14 (no heal block shows the class message; no self-heal twin), PostAttackScriptedMove
  12 (re-aim, spread, cast first), PostAttackSetTerrainByMoveType 2 (terrain per move type). Retarget PostTurnDrain ->
  `effect.drain-adjacent-foes` + S1 table (twin exists; note the shared latch, 1f).

### B11 (`decl/B11`, 36 decls)
- REBIND 95: StabAdd ctor:2 x59 `{ not: { id: "move.type-is-mine", includeTera: false } }` (the class closure reads
  `pokemon.getTypes(false, false)`, `stab-add.ts:133-140`; atom `evaluate/conditions.ts:882-890`; the recursion latch can
  only answer on re-entry for the same holder, which calc.move-power never causes); SpeedBonusToStat x14
  (`move.inherent-flag`), PriorityModifier (`move.inherent-flag`, `move.accuracy lt 80`), Sand* (`field.weather-in-effect`
  SANDSTORM), StatBlend (`stat.is`), StabSuppressAura (`includeTera: true`), Energized (`time.last-move-type`), Soul
  Linker (`mon.has-ability`), terrain, turn-cadence and Forecast gates. Fog Machine 5606:0 waits for its decl effect fix.
- 5 full attrs (PriorityModifier), Blitz Boxer and Presto full. 58 StabAdd rows unpack.
- Settings: PriorityModifier 18 -> S1 `amount <- priority` + NEW twin; StatChangeOnAttack "Myself" 6 -> `effect.stat-stages`
  + S1 + NEW twin; 3 "The Pokemon I hit" + SePriorityBonus STAY. Retargets: SelfHighestStatBoostOnSummon ->
  `effect.stat-stage-on-highest` (twin exists), PostVictoryClearRecharge (S6 on-win), StatBlend and SpeedBonusToStat (S6
  stat-value, NEW twin for StatBlend), SandSecondaryEffectImmunity (S6 incoming-effect-chance, NEW twin).
- Hazard today: Resilience 5692:0 unpacks without the heal message.
- Owner decision: StabAdd's two feasibility lines only describe the closures that become atoms; dropping them makes 59 more
  attrs full and Mystic Power (5025) full.

### B12 (`decl/B12`, 36 decls)
- REBIND 33: StatusChanceMultiplier x6 (`move.inflicts-status`), TypeConversion x6 and TypeConversionPowerBoost x6
  (`move.inherent-flag` SOUND_BASED, raw `move.type`), WeatherStatMultiplier x5, WeatherTypeBoost x2,
  WeatherDamageReduction x2, WeatherGroundAirborne (`field.weather-in-effect`), ToxicTerrain x2 (`field.terrain-unhidden`,
  `field.terrain-just-set`), TypedImmunityWithArenaTag (Evaporate, `move.is-attack-move`), ActivateOncePerBattleEntryWindow
  (Forewarn, `time.once-per-unused`), StatTriggerOnHit (Super Hot Goo). Needs S3 credited-ko: StatTriggerOnKo x9; S4: Corrupted
  Mind 5475:1. STAY 2.
- Settings: SuperEffectiveMultiplierBoost 5 -> S1 `factor` -> `multiplier`; StatTrigger single-stat rows STAY (after-hit adds
  `damage > 0`); Forsaken Heart STAY (on-ko adds the credited check).
- Hazard: Toxic Boost 137:2 would unpack without the class banner on entry.

### B13 (`decl/B13`, 43 decls)
- REBIND 3 (Center of Attention 5993:0 `move.spread` -> full attr). STAY 12 (single-use memory atoms rejected in section 5).
- Retargets: FanFavoritePower, HeavyweightPower -> `effect.multiply-power-per-count` (twins exist, S1); FanFavoriteAccuracy
  (S6 calc.accuracy). Corrections in 1g. Optional: HeavyweightPower kind -> `calc-modifier` (+2 full attrs).

### B14 (`decl/B14`, 50 decls)
- REBIND 8: Southern Cross Punch and Bitter Drill x2 (`move.inherent-flag`), Celestial Jelly, Electrodynamics Galvanize
  and its power rider (raw `move.type` NORMAL + `move.ability-can-change-type`), Synchronized Current both-attack power
  (`party.any-ally-active`, `party.active-ally-chose-damaging-move`), Overloaded chip (`mon.charge-stacks eq 4`).
  4 full attrs. Needs: S3 who first-active-ally (5921:2), Grit params and A26 (not this pass). STAY 6 (Photovoltaic add-type,
  Overloaded HP loss: README).
- Hazard today: Low Tide 6071:2 unpacks to `effect.scripted-move`, which is not the class.

### B15 (`decl/B15`, 44 decls)
- REBIND 5: Crosscut x2 (multi-hit and flag atoms), Pressure Vessel (`stat.is`), Rain Pump (`field.weather-in-effect`),
  Relativity defense (`time.acted-before other-first`) -> 5911:1 full. Relativity offense needs its class
  params renamed (not this pass). STAY 1. Dandelion Burst (B15-7) untouched.
- Settings 5425:0 -> S1 + NEW twin. Retarget PostTurnHurtNonTyped (7 rows) -> `effect.hurt-percent-of-max-hp` + S1 (twin
  exists; shared latch).
- Hazard: 5908:1 Crosscut would unpack without its strike check.

### B16 (`decl/B16`, 25 decls)
- REBIND 6: Stellarize power x2 (raw `move.type` NORMAL + a Tera/Stellar any-group, WORKLIST), Defeatist x2
  (`hp.at-most` rounded-ratio), Electromancy (`move.inflicts-status`), Eulogy (`time.marker-set`, direct gate test). 4 full
  attrs. STAY 3. gateParams renames in 1g. Retargets Electromancy, Hydromancy after S6 effect-chance.

### B17 (`decl/B17`, 25 decls)
- REBIND 5: Metallosis (`move.damaging` + `hit.critical who: other`), Oracle entry and guard tick (`time.marker-set`),
  Penta-Punch fury (`move.is-move` FIVE_STAR_FURY), Perpetual Motion resolution (`time.last-move` ROLLOUT); direct gate
  tests for the three in-apply gates. STAY 9 (Lingering Musk marker, R21/R34 and single-use memory).
- Retargets: ClearOpponentStatBuffsOnSummon -> `effect.reset-stat-stages` (`onlyRaised`, adjacent foes; twin exists),
  VoidPostTurnSteal -> `effect.steal-item` `from: any-foe` (twin exists); both S1.
- Hazard: Metallosis 6049:1 must not unpack until S1 gives it `target: other` and the block checks `canSetStatus`.

### B18 (`decl/B18`, 33 decls)
- REBIND 2: Flower Gift 122:3/4 (`stat.is-highest`, with `gateParams` `candidates` -> `stats`); 122:5/6 need S3
  `stat.is-highest who`. STAY 2. README 20/30/33 verified exact, none is a legacy site.
- Settings: 5041:0, 5075:0 -> S1 + NEW twin; 44:1, 82:2 (`berryOnly`), 5121:1, 5164:1 (move filter) STAY.

### precedents (`decl/precedents`, owned by the group that takes B01)
- REBIND 2: Madness Enhancement 5518:0, Oracle 6047:3 (ReceivedMoveDamageMultiplier ctor:0) -> 2 full attrs, 2 rows unpack.
  STAY 1 (Sugar Rush). Status rows (9) STAY.

## 4. Batch grouping for parallel builders

Each builder owns, for each of its batches, `src/data/elite-redux/ability-studio/decl/Bnn/`,
`test/tests/elite-redux/decomp/Bnn/` and `requests/Bnn.md`, nothing else. No builder edits `vocabulary/`, `define-decl.ts`,
`build-attr.ts`, `bindings.ts`, the harness, the dump generator or generated JSON; the integrator regenerates
`editor/data/gates.json`, `blocks.json` and the coverage fixture once per wave (they are shared files).

**Wave 0 (serial):** S0, S1.
**Wave 1 (parallel, after S0/S1):** all REBIND sites, the S1 mappings and retargets whose twin exists or is batch-written,
the 1g corrections, B04's ctx edits.

| Builder | Batches | REBIND | S1/retarget rows | Notes |
|---|---|---|---|---|
| W1 | B11 | 95 | 30 | biggest single batch; 58 rows unpack with no prerequisite |
| W2 | B02, B05, B07 | 60 | 5 | B07 parked decls wait for S5 |
| W3 | B01, B03, B04, precedents | 51 | 60 | B01/B03 form-gate sites wait for S2 |
| W4 | B08, B18 | 11 | 68 | B08 L2 with `--maxWorkers=2` |
| W5 | B09, B10, B06 | 49 | 3 | B06 mostly waits for S3 |
| W6 | B12, B13, B14, B15, B16, B17 | 60 | 18 | many single-class decls; direct gate tests for in-apply gates |

**Wave 2 (serial):** S2, S3, S4, S5, then S6 one WHEN at a time (stat-value, effect-chance, on-win, crit-multiplier,
accuracy, crit-stage, incoming-effect-chance, trap-check, leave-field, defensive-stat-pick, stat-reflect).
**Wave 3 (parallel, same groups):** the REBIND-NEEDS-PREREQ sites (65) and the S6 retargets of each batch.

Each wave ends with: L0 full, L1 full, L2 for the changed classes, the dump regeneration and the coverage ratchet
(`decomp-coverage-ratchet.json` only moves up).

## 5. Expected gain, summed

| After | full attrs | full abilities | unpackable rows (current dump rule) |
|---|---|---|---|
| HEAD | 294 | 53 | 384 (314 of them have a decl guard/feasibility, an unconsumed class param or a moment gate; 70 pass the S0 auto-check) |
| Wave 1 rebinds only | 337 (+43) | 62 (+9) | +115 safe; 20 more flip but are hazards (S0 keeps them off) |
| + S1 mappings and retargets | 337 | 62 | +178 (+8 after S3) |
| + S2-S4 and their sites | +0 (all those classes keep feasibility) | +0 | small (B06 2, B12 8) |
| + S6 WHENs | +0 | +0 | about 153 more (stat-value up to 83, effect-chance 14, on-win 19, crit and accuracy 15, others 22), each subject to its twin |
| owner decisions (StabAdd feasibility, CritStageBonus `{all:[]}`) | +65 | +2 (Mystic Power, Perfectionist) | 0 |

Rows that are `unpackable: true` today and replace the class with a different rule (found by the batch readers; S0 turns
them off): ReceivedTypeDamageMultiplier 28 and MoveTypePowerBoost 16, FieldMoveTypePowerBoost 6, UserFieldMoveTypePowerBoost
3, AllyMoveCategoryPowerBoost 2 (the type or category filter is a class param, not in the rule: Thick Fat 47:0 unpacks to
"halve all damage"), HitMultiplierPower 16 (`extraStrikesOnly` dropped), Effect Spore 27:0 (poisons the holder), Sweet Veil
175:1, PostKnockOutStatStageChange x3 (fires on the holder's knockout only), Resilience 5692:0, Low Tide 6071:2.

## 6. Decisions for the owner (none blocks wave 1 except S0)

1. S0: make Unpack require a per-row twin (`unpackRows`) where the class is not plainly the rule. Without it, regenerating
   gates.json after this pass adds about 20 known-wrong rows to the 78 wrong rows already shipped (section 5).
2. B08 R-B08-29: bind the six CritStageBonus gates to `{ all: [] }` (exact today; drops the declared move filter).
3. B11: drop StabAdd's two descriptive feasibility lines (59 attrs full).
4. B08-26: revert Coward / Anticipation / Telepathy `time.once-per` bindings to legacy, or keep.
5. `event.switch-out` composability (carrier banner vs `showAbility = false` classes).
