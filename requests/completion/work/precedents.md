# Precedents completion worklist

Read-only analysis on decomp/all (HEAD 639c9976c5). `EV/` = `src/data/elite-redux/ability-studio/vocabulary/evaluate/`,
`BND` = `decl/precedents/bindings.ts`, `FPM` = `src/data/elite-redux/abilities/fakemon-pitch-mechanics.ts`. Pending decls: none.

## Counts

| item | count |
|---|---|
| legacy sites total | 3 |
| REBIND | 2 |
| REBIND-NEEDS-PREREQ | 0 |
| STAY | 1 |
| mismatched gates rows (settings) | 9 (PostDefendContactApplyStatusEffectAbAttr `statuses`) |
| fixed by P1 | 0 (P1 alone is not enough) |
| fixed by retarget | 0 |
| STAY | 9 |
| effect retargets | 0 |
| pending decls | 0 |

## A. Legacy clauses

| ability (id) | attr | slot | class | verdict | spec or reason | gateParams | evidence |
|---|---|---|---|---|---|---|---|
| Sugar Rush (5356) | 2 | ctor:0 (defend) | ReceivedMoveDamageMultiplierAbAttr | STAY | `holderHasUpcycle(holder) \|\| isErFoodPokemon(attacker)`: no atom for ER food / upcycle state | - | BND:157 |
| Madness Enhancement (5518) | 0 | ctor:0 (defend) | ReceivedMoveDamageMultiplierAbAttr | REBIND | `{ any: [ { id: "tag.has", who: "holder", tag: "ER_ENRAGE" }, { id: "field.weather-fog" } ] }` | none | closure archetype-dispatcher.ts:7638-7641 `target => target.getTag(ER_ENRAGE) != null \|\| isFogWeather(arena.weather?.weatherType)`; BND:162. asDefendCondition (EV/conditions.ts:1141-1145) holder = target. tag.has EV:510-515 `getTag(tag) !== undefined`; getTag returns `BattlerTag \| undefined` (pokemon.ts:6950), so `!= null` is the same test. field.weather-fog EV:797 `isFogWeather(arena.weather?.weatherType)`, the same call (weather.ts:45-47: FOG or EERIE_FOG). The old reason ("needs an any-fog atom") is answered by LIBRARY-DECISIONS 1 `field.weather-fog`. Same order (any[] short-circuits like `\|\|`), pure. |
| Oracle (6047) | 3 | ctor:0 (defend) | ReceivedMoveDamageMultiplierAbAttr | REBIND | `{ id: "time.marker-set", who: "holder", scope: "switch-in", key: "oracle:guard:", match: "prefix" }` | none | closure FPM:1701 `target => oracleGuardActive(target)`, FPM:929-931 `summonData.erAbilityProvenance.some(e => e.startsWith("oracle:guard:"))`; BND:167. Atom EV/conditions.ts:867-878 (switch-in = summonData, prefix = `some(startsWith)`). Exact (B17 triage R3 applies to Oracle, not Lingering Musk). |

Test to update with the two rebinds: test/tests/elite-redux/decomp/precedents/precedents.test.ts:80-84 expects the legacy list
`["Madness Enhancement", "Oracle", "Sugar Rush"]`; it becomes `["Sugar Rush"]`. Update the decl note
(ReceivedMoveDamageMultiplierAbAttr.decl.ts:67, "61 of 64 closures map") to 63 of 64.

## B/C. Settings mismatches

| rows | class | sites | decl params | block settings | resolution |
|---|---|---|---|---|---|
| 9:0 Static, 38:0 Poison Point, 49:0 Flame Body, 5358:0 White Noise, 5479:0 Venom Crown, 5480:1 Blight Scale, 5541:1 Poison Quills, 5667:2 Toxic Shell, 5733:2 Smoldering Wood | PostDefendContactApplyStatusEffectAbAttr | 9 | `chance` (gate rng.chance via gateParams), `statuses` (rest list) | effect.inflict-status: `target` (default "holder"), `status` (one of six) | STAY. A P1 `[{ setting: "status", param: "statuses" }, { setting: "target", value: "other" }]` would validate (every live site has one status: init-abilities.ts:325, 465, 518; the six ER ids are composites copying those attrs, [INFERENCE] from golden-attr-order.json, not traced per site), but the block is not the class: (1) the class residual `attacker.canSetStatus(picked, true, false, holder)` (ab-attrs.ts:1335-1337) is not a feasibility of the V1 status runner (EV/effects.ts:1271), so the carrier shows the flyout and queues a phase for an attacker that cannot be statused; (2) the class sets the status inside apply (ab-attrs.ts:1339-1344) and ignores `simulated`; the block queues AbilityStudioRuleEffectPhase (rule-ab-attrs.ts:96-104) and skips previews; (3) a multi-status list draws twice (prepare + apply, ab-attrs.ts:1319-1323, 1340-1342), which one `status` cannot express. Needed: inflict-status feasibility `canSetStatus`, P1 above, NEW twin "inflict-status on the other Pokemon twins PostDefendContactApplyStatusEffectAbAttr (single status, immune attacker, preview)". |

## F. Effect retargets

None. Notes:
- PostSummonCopyAbilityAbAttr (36:0 Trace): package; effect.give-ability gives MY ability to the other Pokemon, the class copies the
  foe's ability to me. STAY.
- BerserkOnThresholdAbAttr (201:0, 5365:3, 5693:0): decl.effect is `effect.stat-stage` with params [] (BerserkOnThresholdAbAttr.decl.ts:39),
  which would unpack to the block defaults (holder, Attack, +1), not "the higher attacking stat". It is blocked at the dump's
  ability-level-condition stage today, so no row changes. Candidate target `effect.stat-stage-on-highest` [unverified: tie rule
  and stat list not compared with the class; needs a NEW twin].
- PostDamageForceSwitchAbAttr (193:0, 194:0): blocked at the ability-level-condition stage; effect already force-switch-out.

## Prerequisites needed

- None for the two rebinds.
- For the 9 status rows: inflict-status feasibility + P1 + NEW twin (above).

## Expected gain

Coverage-full attrs: ReceivedMoveDamageMultiplierAbAttr 5518:0 and 6047:3 (Tier A, guards [], feasibility [], one ctor:0 slot). 2 attrs.
Abilities that become full: none. Madness Enhancement 5518: attr 1 BlockRecoilDamageAttr (Tier C) and attr 2 PostSummonAddBattlerTagAbAttr
(feasibility non-empty). Oracle 6047: attrs 1-2 are packages, attr 0 PostSummonScriptedMove (B10).

gates.json rows that become unpackable:
- no prerequisite: 5518:0 (multiply-damage-taken 0.5) and 6047:3 (multiply-damage-taken 0.5). Both pass the dump's condition stage
  today (they stop at "not rebuilt from blocks"), and the class has no feasibility, so the unpacked rule is exact.
- after P1: none. After PREREQ-WHEN: none.

Proof: `DECOMP_CLASSES=ReceivedMoveDamageMultiplierAbAttr` (l0-lint, l1, l2-twin DECOMP_L2_MODE=all). The L1 grid has no fog and no
Oracle marker: add direct closure-vs-spec checks for ER_ENRAGE on/off x FOG/EERIE_FOG/other weather, and for summonData markers
"oracle:guard:3" / none / "oracle:first-entry" (the last must answer false).

## Wave 1 outcome

- Rebound: Madness Enhancement 5518:0, Oracle 6047:3 (specs of section A). `precedents.test.ts` now expects only Sugar Rush
  legacy; `decomp/precedents/completion-rebinds.test.ts` drives ER_ENRAGE x weather (FOG, EERIE_FOG, RAIN, NONE, none) and
  the Oracle markers (guard, none, first-entry, a battle-scope guard marker that must not count).
- Left legacy: Sugar Rush 5356:2. The 9 status rows stay as analysed.
