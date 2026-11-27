# Completion pass: integration notes (wave 1)

Branch `completion/integration` merges the wave-1 builder branches and the serial steps. Items the integrator must
handle before any push; each line says what proves it done.

## Unpack rows (per-row proof, `effect.unpackRows` + `expectUnpackRowMatchesClass`)
- Builders wrote effect twins without opening rows. Converting a twin to a row proof needs the battle helper per row key;
  every row that newly opens in the regenerated `gates.json` is reviewed against the class before the push.
- Do NOT open these rows, whatever a positive battle twin shows (known mismatches a twin cannot exercise):
  - B12 SuperEffectiveMultiplierBoostAbAttr 5224:1, 5294:0, 5295:0, 5936:1, 20000:1: the declared feasibility says a
    matchup exception means "false"; the mapped rule (`move.effectiveness` + multiply-power) lets the exception through.
    Open only after a test that injects a throwing `getMoveEffectiveness` shows both paths return false.
  - B17 Void 6102:0: end-of-turn adds "I am not fainted"; the class has no such check.
  - B11 StatChangeOnAttack 5186:8-10, 5941:9-11: the twin compares apply only; the after-my-hit trigger adds
    "hit connected".
  - B08 Drakelp Head 5690:1: a Substitute-absorbed hit reaches the class with 0 damage and the class still acts.
- B13 HeavyweightPower: its only feasibility line moved to notes; check its rows did not open through the automatic
  check without a row proof.
- Stale comments naming `effect.unpackTwin`: `decomp/B08/completion-twins.test.ts:9`, `decomp/B18/completion-twins.test.ts:9`,
  `decomp/B12/chunk2.test.ts:477`, `decl/B17/VoidPostTurnStealAbAttr.decl.ts:75`.

## Legacy sites waiting on shared changes
- Harness parameter builders (SerialS5): `event.weather-each-turn`, `event.terrain-changed`, `event.got-status`:
  B05 44:0, 87:0, 87:1, 115:1, 5632:4, 5953:1, 282:1; B11 5208:1, 5402:1; B12 137:3; B03 Synchronize 28:1.
- L1 holder-memory isolation (SerialS5): B10 PostFaintDetonate 106:0, 253:1, 5721:2, 6085:1.
- Owner decision: Celestial Jelly 6078:0 (class throws on an undefined weather, the atom answers false; aligning them is
  a game change).
- Class edit needed: Relativity 5911:0 gate parameters carry no holder.

## Generated files
- `editor/data/blocks.json`, `instances.json`, `workers/er-ability-ai/container/blocks.json` were taken from
  `completion/s0b` during the merge; regenerate all catalog and gates data once after the last merge.

## Editor Unpack: ability metadata
- Unpack can drop inherited `bypassFaint` / `postSummonPriority` (they come from source abilities only, not from
  composition rules). Fix in progress on `completion/s0b` (preserve the flag, refuse a priority change); re-merge it.

## Unpack rows opened in wave 1 (UnpackRowsWave1, commits 4dd2ea1e76, 0160e22bc7, 9d98bad6eb, cbb9cebec3)
- Opened by per-row battle proof: B08 DamageReduction 65 rows, B11 SelfHighestStatBoostOnSummon 6, B15
  PostTurnHurtNonTyped 7, B17 Pressure 46:2. Opened by the automatic check: B18 5041:0, 5075:0. All need the
  review against their class before the push.
- Not openable with today's helper (no trace difference, the proof's "class acted" check fails):
  - B11 PriorityModifier 18 rows: the class only acts while the move's priority is previewed (`Move.getPriority`
    defaults to preview; the turn queue passes `true`), and the helper ignores preview applies.
  - B13 5990:0, 5982:0, 5997:1: `decomp-l2-reach.json` lists `calc.move-power` as never reached.

## Row review of the 92 new rows (RowReview, 2026-11-26)
- Wrong: 6044:1 Bitter Drill, 5921:1 Synchronized Current (banner: class shows it, the calc carrier does not); also
  already-open 5922:0 Positive Feedback (same) and 5278:0, 5320:0 FirstTurnDirectDamageMultiplier (class applies to
  fixed damage, carrier does not). B15 PostTurnHurtNonTyped 7 rows: end-of-turn moment gate, as Void. SelfHighest 6 rows:
  Endless Ability Echo skips names containing "PostSummon" (carrier name differs).
- Fix in progress: structural causes in `harness/gate-row.ts` that a twin cannot override (W3H), key removals (W3C),
  stronger B08 proofs (contact/type-change/weather suppression/4x) (W3C). Wave-1 push candidate must include them.
- After merging w3c + w3h: drop Magician 170:0 from `effect.unpackRows` in decl/B17/ErMagicianStealAbAttr.decl.ts
  (structural moment cause: after-my-hit adds "hit connected"; W3C already dropped the other 23 keys L0 flags).
- Stale `l2StaticReason` texts for calc.move-power (W3H's reach table now marks it reached): FanFavorite, Heavyweight
  and the classes W3H lists (B02 LowHpMoveTypePowerBoost, MovePowerBoost, MoveTypePowerBoost; B08 ConditionalDamage,
  DefenseStatSwapOnFlag; B09 FlagDamageBoost; B10 OneShotTypeBoost; B11 RepeatMovePowerBoost; B12 OffensiveTypeMultiplier,
  SuperEffectiveMultiplierBoost, TypeDamageBoost, WeatherTypeBoost; B13 EclipseWing, FanFavorite, FinalSeason, Heavyweight,
  Porous, TwoFaced; B14 BitterDrill, ElectrodynamicsGalvanize, PositiveFeedback, SynchronizedCurrentBothAttack; B15
  BrainOverBrawn, Crosscut; B16 Stellarize; B17 PentaPunchFury; B18 FirstTurnDirectDamageMultiplier,
  SameTypeStabOtherwiseBoost). Removing them makes L2 actually run those classes: do it with an L2 mode=all run per
  group, after the wave-3 merge. StabAdd keeps its reason (5123:1 not evaluated) and so its feasibility lines.
- Defiant family (B02) stays legacy: Mist-cancelled drops reach the class with an empty stat list (battle test
  B02/stat-change-empty.test.ts).
- B05 weather gates 44:0, 87:0, 87:1, 115:1, 5632:4, 5953:1 rebound after the reach-probe fix (W3B, f2427e22ee):
  L0/L1/L2 mode=all green, HAIL direct test added.

## Final verification of 6656d438ac (2026-11-27): FAILED, not pushed
- L1 41/41 slices green. L2 signatures: 3 of 8 shards failed. Batch folders: 5 groups failed (B06, B07, B08.g1, B08.g4,
  B08.g5). L2 mode=all: 7 of 16 shards failed (reach on cancel.burn-attack-cut, scenarios that never reach Hydration /
  Old Ocean Relic, a Radiance trace difference, three soft-locks). Triage on branches completion/fix-t1 (L2) and
  completion/fix-t2 (batch folders), each failure classified against the pushed tip.
- Triage done (2026-11-27): fix-t2 (Speed Boost stale test; B07/B08 failures were worker freezes under outside memory
  pressure, each with 2+ clean reruns) and fix-t1 (twin loop records throws per scenario; reach probe runs templates in
  the declarations' probe states: cancel.burn-attack-cut and five more now reached; Hydration/Leaf Guard probes run in
  rain and sun; Old Ocean Relic probe uses Dazzling Gleam; Radiance checked by its real id because the engine's
  failIfRadianceOnFieldCondition looks it up). Hydration, Old Ocean Relic and Radiance failed on the pushed tip too.
  The three mode=all soft-locks (Flame Body, Cotton Down, Final Blow) did not reproduce.
