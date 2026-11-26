<!--
SPDX-FileCopyrightText: 2024-2026 Pagefault Games

SPDX-License-Identifier: AGPL-3.0-only
-->

# Completion pass: every legacy-closure site, one line each

Companion of `PLAN.md` section 2. Generated from section A of `requests/completion/work/Bnn.md` (planning HEAD
`639c9976c5`). Each REBIND spec is the exact `bindCondition` argument (short form, `normalizeBindingSpec`). "same as N"
refers to the row of ability N in the same table. STAY reasons and prerequisite notes are cut at 300/400 characters; the
full text, the closure source line and the atom evaluator line of every row are in the batch's work file.

Totals: 510 sites; REBIND 326; REBIND-NEEDS-PREREQ 65; STAY 119.

### B01

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Queenly Majesty (214) | 0 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | `{"id": "move.effective-priority", "cmp": "gt", "n": 0}` |
| Dazzling (219) | 0 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | same as 214 |
| Armor Tail (296) | 0 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | same |
| Jungle's Guard (5194) | 4 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | same |
| Sand Guard (5213) | 1 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | same |
| Sun Basking (5293) | 1 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | same |
| Sepia Lens (5506) | 2 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | same |
| Royal Decree (5558) | 0 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | same |
| Sand Fiend (5601) | 3 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | same |
| Empress (5625) | 0 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | same |
| Rain Shroud (5660) | 1 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | same |
| Lucha Libre (5686) | 0 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | same |
| Moonarch (6074) | 0 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | same |
| Duplicity (20010) | 1 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | same |
| Radiant Jewel (20019) | 2 | gate | FieldPriorityMoveImmunityAbAttr | REBIND | same |
| Shield Dust (19) | 1 | ctor:0 | MoveImmunityAbAttr | REBIND | `{"all": [{"not": {"id": "side.is", "kind": "self"}}, {"id": "move.inherent-flag", "flag": "POWDER_MOVE"}]}` |
| Overcoat (142) | 1 | ctor:0 | MoveImmunityAbAttr | REBIND | same as 19:1 |
| Powder Burst (5243) | 1 | ctor:0 | MoveImmunityAbAttr | REBIND | same as 19:1 |
| Guardian Coat (5539) | 2 | ctor:0 | MoveImmunityAbAttr | REBIND | same as 19:1 |
| Bulletproof (171) | 0 | ctor:0 | MoveImmunityAbAttr | REBIND | `{"all": [{"not": {"id": "side.is", "kind": "self"}}, {"id": "move.inherent-flag", "flag": "BALLBOMB_MOVE"}]}` |
| Chestnut Shield (5657) | 1 | ctor:0 | MoveImmunityAbAttr | REBIND | same as 171:0 |
| Telepathy (140) | 0 | ctor:0 | MoveImmunityAbAttr | REBIND | `{"all": [{"id": "mon.is-first-ally"}, {"id": "move.is-attack-move"}]}` |
| Good as Gold (283) | 0 | ctor:0 | MoveImmunityAbAttr | REBIND | `{"all": [{"not": {"id": "side.is", "kind": "self"}}, {"id": "move.category", "category": "STATUS"}, {"not": {"id": "move.targets-whole-side"}}]}` |
| Wind Rider (274) | 0 | ctor:0 | MoveImmunityStatStageChangeAbAttr | REBIND | `{"all": [{"not": {"id": "side.is", "kind": "self"}}, {"id": "move.inherent-flag", "flag": "WIND_MOVE"}, {"id": "move.damaging"}]}` |
| Wonder Guard (25) | 0 | gate | NonSuperEffectiveImmunityAbAttr | REBIND | `{"all": [{"id": "move.is-attack-move"}, {"id": "move.type-multiplier", "cmp": "lt", "n": 2}]}` |
| Toxic Debris (295) | 0 | ctor:0 | PostDefendApplyArenaTrapTagAbAttr | REBIND | `{"id": "move.inherent-flag", "flag": "MAKES_CONTACT"}` |
| Wind Power (277) | 0 | ctor:0 | PostDefendApplyBattlerTagAbAttr | REBIND | `{"id": "move.inherent-flag", "flag": "WIND_MOVE"}` |
| Gooey (183) | 0 | ctor:0 | PostDefendStatStageChangeAbAttr | REBIND | `{"id": "move.inherent-flag", "flag": "MAKES_CONTACT"}` |
| Mucus Membrane (5685) | 0 | ctor:0 | PostDefendStatStageChangeAbAttr | REBIND | same as 183:0 |
| Slime Mold (5734) | 1 | ctor:0 | PostDefendStatStageChangeAbAttr | REBIND | same as 183:0 |
| Anger Shell (271) | 0 | gate | PostDefendHpGatedStatStageChangeAbAttr | REBIND | `{"all": [{"id": "move.damaging"}, {"id": "hp.crossed-below", "who": "holder", "ratio": 0.5, "rounding": "damage-value"}]}` · gateParams: already present: `{ param: "hpGate", block: "hp.crossed-below", field: "ratio" }` (decl:152) |
| Anger Shell (271) | 1 | gate | PostDefendHpGatedStatStageChangeAbAttr | REBIND | same as 271:0 · gateParams: same |
| No Turning Back (5372) | 0 | gate | PostDefendHpGatedStatStageChangeAbAttr | REBIND | `{"all": [{"id": "move.damaging"}, {"not": {"id": "tag.has", "who": "holder", "tag": "NO_RETREAT"}}, {"id": "hp.crossed-below", "who": "holder", "ratio": 0.5, "rounding": "damage-value"}]}` · gateParams: same |
| Seed Sower (269) | 0 | gate | PostDefendTerrainChangeAbAttr | REBIND | `{"id": "hit.landed-damage"}` |
| Seed Sower (269) | 1 | gate | PostDefendPartyStatusHealAbAttr | REBIND | `{"id": "hit.landed-damage"}` |
| Zen Mode (161) | 0 | ctor:0 | PostBattleInitFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | form gate `{"not": {"id": "mon.form-number", "who": "holder", "cmp": "eq", "n": 0}}` |
| Schooling (208) | 0 | ctor:0 | PostBattleInitFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | same as 161:0 |
| Disguise (209) | 3 | ctor:0 | PostBattleInitFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | same as 161:0 |
| Ice Face (248) | 5 | ctor:0 | PostBattleInitFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | same as 161:0 |
| Zero to Hero (278) | 2 | ctor:0 | PostBattleInitFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | same as 161:0 |
| Patchwork (5396) | 3 | ctor:0 | PostBattleInitFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | same as 161:0 |
| Battle Bond (210) | 1 | ctor:0 | PostBattleInitFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | `{"not": {"id": "mon.form-number", "who": "holder", "cmp": "eq", "n": 1}}` |
| Shields Down (197) | 0 | ctor:0 | PostBattleInitFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | `{"id": "mon.form-number", "who": "holder", "cmp": "gte", "n": 7}` |
| Power Construct (211) | 0 | ctor:0 | PostBattleInitFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | `{"all": []}` (`formIndex - 2` never equals formIndex) |
| Revelation (5586) | 0 | ctor:0 | PostBattleInitFormChangeAbAttr | STAY | the form number `revelationIndex` is found at start-up (init-elite-redux-unown-school.ts:420-443); no atom can name it (triage B03 c4-51, Deferred) |

### B02

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Overgrow (65) | 0 | ctor:2 | LowHpMoveTypePowerBoostAbAttr | REBIND | `{"id": "hp.at-most", "who": "holder", "pct": 33, "rounding": "rounded-ratio"}` |
| Blaze (66) | 0 | ctor:2 | LowHpMoveTypePowerBoostAbAttr | REBIND | same as 65:0 |
| Torrent (67) | 0 | ctor:2 | LowHpMoveTypePowerBoostAbAttr | REBIND | same |
| Swarm (68) | 0 | ctor:2 | LowHpMoveTypePowerBoostAbAttr | REBIND | same |
| Lepidopteran (5672) | 0 | ctor:2 | LowHpMoveTypePowerBoostAbAttr | REBIND | same |
| Parental Bond (185) | 1 | ctor:1 | MoveDamageBoostAbAttr | STAY | `turnData.hitCount > 1 && hitsLeft === 1` has no atom (`move.last-hit` reads frame.hits, absent in an attack-closure frame; `hit.first-strike` is `hitCount === hitsLeft`); `move.can-be-multi-strike-enhanced` (A13) covers only the third clause (B02-18) |
| Plus (57) | 0 | ctor:0 | MovePowerBoostAbAttr | STAY | abilityQuery over every ally; `party.ally-ability` is the first ally's hasAbility (B02-26) |
| Minus (58) | 0 | ctor:0 | MovePowerBoostAbAttr | STAY | same |
| Rivalry (79) | 0 | ctor:0 | MovePowerBoostAbAttr | STAY | same-gender: no atom; `not mon.opposite-gender` also accepts genderless (B02-27) |
| Empress (5625) | 1 | ctor:0 | MovePowerBoostAbAttr | STAY | same |
| Iron Fist (89) | 0 | ctor:0 | MovePowerBoostAbAttr | STAY | `hasFlag(F) \|\| AddMoveFlagAbAttr.userGrantsFlag(...)`: no atom for granted flags (B02-23) |
| Sharpness (292) | 0 | ctor:0 | MovePowerBoostAbAttr | STAY | same |
| Nika (5200) | 0 | ctor:0 | MovePowerBoostAbAttr | STAY | same |
| Atomic Punch (5385) | 0 | ctor:0 | MovePowerBoostAbAttr | STAY | same |
| Icicle Fist (5718) | 0 | ctor:0 | MovePowerBoostAbAttr | STAY | same |
| Technician (101) | 0 | ctor:0 | MovePowerBoostAbAttr | STAY | `!move.hasAttr(VariablePowerAttr)` has no atom (B02-24) |
| Ninja's Blade (5191) | 0 | ctor:0 | MovePowerBoostAbAttr | STAY | same |
| Bandit (5702) | 2 | ctor:0 | MovePowerBoostAbAttr | STAY | same |
| Sheer Force (125) | 0 | ctor:0 | MovePowerBoostAbAttr | STAY | `move.chance >= 1`; `move.has-effect-chance` is `>= 0` (EV:463); A27 `move.effect-chance-between` was skipped (BUILT-A) |
| Big Pecks (145) | 0 | ctor:0 | MovePowerBoostAbAttr | REBIND | `CONTACT_RAW` |
| Tough Claws (181) | 0 | ctor:0 | MovePowerBoostAbAttr | REBIND | `CONTACT_RAW` |
| Nosferatu (5122) | 1 | ctor:0 | MovePowerBoostAbAttr | REBIND | `CONTACT_RAW` |
| Apex Predator (5399) | 0 | ctor:0 | MovePowerBoostAbAttr | REBIND | `CONTACT_RAW` |
| Lead Claws (5621) | 0 | ctor:0 | MovePowerBoostAbAttr | REBIND | `CONTACT_RAW` |
| Ice Picks (5633) | 0 | ctor:0 | MovePowerBoostAbAttr | REBIND | `CONTACT_RAW` |
| Bird of Prey (5704) | 0 | ctor:0 | MovePowerBoostAbAttr | REBIND | `CONTACT_RAW` |
| Reaper's Embarce (5726) | 0 | ctor:0 | MovePowerBoostAbAttr | REBIND | `CONTACT_RAW` |
| World Serpent (5550) | 0 | ctor:0 | MovePowerBoostAbAttr | REBIND | `{"all": [{"id": "move.category", "category": "PHYSICAL"}, {"not": {"id": "move.inherent-flag", "flag": "MAKES_CONTACT"}}]}` |
| First Serpent (5933) | 2 | ctor:0 | MovePowerBoostAbAttr | REBIND | same as 5550:0 |
| Analytic (148) | 0 | ctor:0 | MovePowerBoostAbAttr | STAY | `!phaseManager.hasPhaseOfType(MovePhase, ...)` (moving last) has no atom; `time.acted-before` compares two Pokemon, not the queue (B02-29) |
| Calculative (5494) | 0 | ctor:0 | MovePowerBoostAbAttr | STAY | same |
| Strategic Pause (5515) | 1 | ctor:0 | MovePowerBoostAbAttr | STAY | same |
| Haste Makes Waste (5561) | 1 | ctor:0 | MovePowerBoostAbAttr | STAY | same |
| Illusion (149) | 3 | ctor:0 | MovePowerBoostAbAttr | STAY | `summonData.illusion != null`: no atom (B02-28) |
| Stakeout (198) | 0 | ctor:0 | MovePowerBoostAbAttr | REBIND | `{"id": "time.switched-in-this-turn", "who": "other"}` |
| Overwatch (5429) | 0 | ctor:0 | MovePowerBoostAbAttr | REBIND | same as 198:0 |
| Mimicry (250) | 2 | ctor:0 | MovePowerBoostAbAttr | STAY | `resolveRequestedMoveType` + "not one of my types" for that resolved type: no atom (B02-31) |
| Quick Draw (259) | 1 | ctor:0 | MovePowerBoostAbAttr | STAY | third clause `abilityQuery(target, QUICK_DRAW_TARGET)` has no atom |
| Minigun (5996) | 1 | ctor:0 | MovePowerBoostAbAttr | STAY | same closure (Quick Draw constituent, composite-newcomers.ts:324-327) |
| Gunman (5481) | 2 | ctor:0 | MovePowerBoostAbAttr | REBIND | `{"any": [{"id": "time.marker-set", "who": "holder", "scope": "turn", "key": "quick-draw:proc", "match": "exact"}, {"id": "time.marker-set", "who": "holder", "scope": "turn", "key": "quick-claw:proc", "match": "exact"}]}` |
| Vengeance (5014) | 1 | ctor:0 | MovePowerBoostAbAttr | REBIND | `{"all": [{"id": "move.type", "type": "GHOST", "effective": false}, {"id": "hp.at-most", "who": "holder", "pct": 33, "rounding": "rounded-ratio"}]}` |
| Earthbound (5037) | 1 | ctor:0 | MovePowerBoostAbAttr | REBIND | same with `"type": "GROUND"` |
| Vengeful Spirit (5283) | 2 | ctor:0 | MovePowerBoostAbAttr | REBIND | same as 5014:1 (GHOST) |
| Refrigerate (174) | 1 | ctor:0 | MovePowerBoostAbAttr | REBIND | `{"all": [RAW_NORMAL, ANY_TYPE]}` |
| Pixilate (182) | 1 | ctor:0 | MovePowerBoostAbAttr | REBIND | same as 174:1 |
| Aerilate (184) | 1 | ctor:0 | MovePowerBoostAbAttr | REBIND | same |
| Galvanize (206) | 1 | ctor:0 | MovePowerBoostAbAttr | REBIND | same |
| Atomic Burst (5152) | 2 | ctor:0 | MovePowerBoostAbAttr | REBIND | same |
| Pixilate (5954) | 1 | ctor:0 | MovePowerBoostAbAttr | REBIND | same |
| Fluttering Spirit (6019) | 1 | ctor:0 | MovePowerBoostAbAttr | REBIND | same |
| Thunder Gods Vessel (20005) | 3 | ctor:0 | MovePowerBoostAbAttr | REBIND | same |
| Malicious Empathy (20006) | 3 | ctor:0 | MovePowerBoostAbAttr | REBIND | same |
| Fae Heart (20007) | 1 | ctor:0 | MovePowerBoostAbAttr | REBIND | same |
| Color Spectrum (5403) | 0 | ctor:0 | MovePowerBoostAbAttr | REBIND | `{"id": "move.type-is-mine", "includeTera": true}` |
| Sugar Rush (5356) | 0 | ctor:0 | MovePowerBoostAbAttr | STAY | upcycle / food-type helpers: no atom (B02-34) |
| Sugar Rush (5356) | 1 | ctor:0 | MovePowerBoostAbAttr | STAY | same |
| Nika (5200) | 1 | ctor:0 | MovePowerBoostAbAttr | REBIND | `{"all": [{"id": "field.weather-in-effect", "weathers": "SUNNY,HARSH_SUN", "reapAndSow": false}, {"id": "move.type", "type": "WATER", "effective": true}]}` |
| Flourish (5310) | 0 | ctor:0 | MovePowerBoostAbAttr | REBIND | `{"all": [{"id": "move.type", "type": "GRASS", "effective": false}, {"id": "field.terrain-unhidden", "terrains": "GRASSY"}]}` |
| Normalize (96) | 0 | ctor:1 | MoveTypeChangeAbAttr | REBIND | `ANY_TYPE` |
| Refrigerate (174) | 0 | ctor:1 | MoveTypeChangeAbAttr | REBIND | `{"all": [RAW_NORMAL, ANY_TYPE]}` |
| Pixilate (182) | 0 | ctor:1 | MoveTypeChangeAbAttr | REBIND | same as 174:0 |
| Aerilate (184) | 0 | ctor:1 | MoveTypeChangeAbAttr | REBIND | same |
| Galvanize (206) | 0 | ctor:1 | MoveTypeChangeAbAttr | REBIND | same |
| Atomic Burst (5152) | 1 | ctor:1 | MoveTypeChangeAbAttr | REBIND | same |
| Pixilate (5954) | 0 | ctor:1 | MoveTypeChangeAbAttr | REBIND | same |
| Fluttering Spirit (6019) | 0 | ctor:1 | MoveTypeChangeAbAttr | REBIND | same |
| Thunder Gods Vessel (20005) | 2 | ctor:1 | MoveTypeChangeAbAttr | REBIND | same |
| Malicious Empathy (20006) | 2 | ctor:1 | MoveTypeChangeAbAttr | REBIND | same |
| Fae Heart (20007) | 0 | ctor:1 | MoveTypeChangeAbAttr | REBIND | same |
| Liquid Voice (204) | 0 | ctor:1 | MoveTypeChangeAbAttr | REBIND | `{"all": [{"id": "move.flag", "flag": "SOUND_BASED"}, RAW_NORMAL, ANY_TYPE]}` |
| Siren's Song (20015) | 1 | ctor:1 | MoveTypeChangeAbAttr | REBIND | same as 204:0 |
| Defiant (128) | 0 | ctor:0 | PostStatStageChangeStatStageChangeAbAttr | REBIND-NEEDS-PREREQ:ADAPTER-stat-change | `{"id": "stage.just-changed", "direction": "lowered"}` |
| Competitive (172) | 0 | ctor:0 | PostStatStageChangeStatStageChangeAbAttr | REBIND-NEEDS-PREREQ:ADAPTER-stat-change | same |
| Contempt (5312) | 1 | ctor:0 | PostStatStageChangeStatStageChangeAbAttr | REBIND-NEEDS-PREREQ:ADAPTER-stat-change | same |
| Narcissist (5617) | 0 | ctor:0 | PostStatStageChangeStatStageChangeAbAttr | REBIND-NEEDS-PREREQ:ADAPTER-stat-change | same |
| Lucha Libre (5686) | 3 | ctor:0 | PostStatStageChangeStatStageChangeAbAttr | REBIND-NEEDS-PREREQ:ADAPTER-stat-change | same |
| Duality (5725) | 1 | ctor:0 | PostStatStageChangeStatStageChangeAbAttr | REBIND-NEEDS-PREREQ:ADAPTER-stat-change | same |
| Propeller Tail (239) | 1 | ctor:2 | StatMultiplierAbAttr | REBIND | `{"id": "field.weather-in-effect", "weathers": "RAIN,HEAVY_RAIN", "reapAndSow": true}` |
| Jungle Fever (5728) | 0 | ctor:2 | StatMultiplierAbAttr | REBIND | `{"id": "field.terrain-unhidden", "terrains": "GRASSY"}` |

### B03

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Stench (1) | 0 | gate | PostAttackApplyBattlerTagAbAttr | REBIND | `{"all": [{"id": "move.damaging"}, {"id": "rng.chance", "pct": 10}, {"not": {"id": "move.has-flinch-effect"}}, {"not": {"id": "move.hits-substitute"}}]}` |
| Pungency (6085) | 0 | gate | PostAttackApplyBattlerTagAbAttr | REBIND | same as 1:0 |
| Balloon Bomb (5318) | 2 | gate | PostAttackApplyBattlerTagAbAttr | REBIND | `{"all": [{"id": "move.damaging"}, {"id": "rng.chance", "pct": 100, "alwaysRoll": true}, {"any": [{"id": "move.is-move", "moveId": "EXPLOSION"}, {"id": "move.is-move", "moveId": "SELF_DESTRUCT"}, {"id": "move.is-move", "moveId": "MISTY_EXPLOSION"}]}]}` |
| Frostmaw (5395) | 0 | gate | PostAttackApplyBattlerTagAbAttr | REBIND | `{"all": [{"id": "move.damaging"}, {"id": "rng.chance", "pct": 50}, {"id": "move.inherent-flag", "flag": "BITING_MOVE"}]}` |
| Deep Cuts (5438) | 0 | gate | PostAttackApplyBattlerTagAbAttr | REBIND | same with `"flag": "SLICING_MOVE"` |
| Puncture (5942) | 0 | gate | PostAttackApplyBattlerTagAbAttr | REBIND | same as 5438:0 |
| Sharp Talons (5651) | 0 | gate | PostAttackApplyBattlerTagAbAttr | REBIND | same with `"flag": "KICKING_MOVE"` |
| Icicle Fist (5718) | 1 | gate | PostAttackApplyBattlerTagAbAttr | REBIND | `{"all": [{"id": "move.damaging"}, {"id": "rng.chance", "pct": 30}, {"id": "move.inherent-flag", "flag": "PUNCHING_MOVE"}]}` |
| Wrestle Showman (5663) | 1 | gate | PostAttackApplyBattlerTagAbAttr | REBIND | `{"all": [{"id": "move.damaging"}, {"id": "rng.chance", "pct": 100, "alwaysRoll": true}, {"id": "move.is-move", "moveId": "FLYING_PRESS"}]}` |
| Hollow Ice Zone (5680) | 0 | gate | PostAttackApplyBattlerTagAbAttr | REBIND | `{"all": [{"id": "move.damaging"}, {"id": "rng.chance", "pct": 100, "alwaysRoll": true}, {"id": "move.type", "type": "ICE", "effective": true}]}` |
| Spectralize (5123) | 2 | gate | PostAttackApplyBattlerTagAbAttr | REBIND-NEEDS-PREREQ:HARNESS-L2-foeSpecies | spec ready: `{"all": [{"id": "move.damaging"}, {"id": "rng.chance", "pct": 10}, {"id": "mon.has-type", "who": "holder", "type": "GHOST"}, {"id": "move.type", "type": "GHOST", "effective": true}]}` |
| Grip Pincer (5110) | 1 | ctor:1 | IgnoreOpponentStatStagesAbAttr | REBIND | `{"id": "tag.trapped", "who": "holder"}` |
| Venoblaze Pincers (5354) | 3 | ctor:1 | IgnoreOpponentStatStagesAbAttr | REBIND | same as 5110:1 |
| Download (88) | 0 | gate | DownloadAbAttr | REBIND | `{"id": "foe.average-defense-not-higher"}` |
| Synchronize (28) | 1 | gate | SynchronizeStatusAbAttr | REBIND | `{"id": "status.just-set", "statuses": "BURN,PARALYSIS,POISON,TOXIC"}` |
| Zen Mode (161) | 1 | ctor:0 | PostSummonFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | `{"any": [{"all": [{"id": "hp.at-most", "who": "holder", "pct": 50, "rounding": "rounded-ratio"}, {"not": {"id": "mon.form-number", "who": "holder", "cmp": "eq", "n": 1}}]}, {"all": [{"not": {"id": "hp.at-most", "who": "holder", "pct": 50, "rounding": "rounded-ratio"}}, {"not": {"id": "mon.form-number", "who": "holder", "cmp": "eq", "n": 0}}]}]}` |
| Shields Down (197) | 1 | ctor:0 | PostSummonFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | `{"all": [{"id": "mon.form-number", "who": "holder", "cmp": "lt", "n": 7}, {"id": "hp.at-most", "who": "holder", "pct": 50, "rounding": "rounded-ratio"}]}` |
| Schooling (208) | 1 | ctor:0 | PostSummonFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | with `LOW = {"any": [{"id": "mon.level", "who": "holder", "cmp": "lt", "n": 20}, {"id": "hp.at-most", "who": "holder", "pct": 25, "rounding": "rounded-ratio"}]}`: `{"any": [{"all": [LOW, {"not": {"id": "mon.form-number", "who": "holder", "cmp": "eq", "n": 0}}]}, {"all": [{"not": LOW}, {"not": {"id": "mon.form-number", "who": "holder", "cmp": "eq", "n": 1}}]}]}` |
| Power Construct (211) | 1 | ctor:0 | PostSummonFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | `{"all": []}` |
| Ice Face (248) | 2 | ctor:0 | PostSummonFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | `{"not": {"id": "mon.form-number", "who": "holder", "cmp": "eq", "n": 0}}` |
| Tera Shift (307) | 0 | ctor:0 | PostSummonFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | `{"any": [{"all": [{"not": {"id": "mon.in-form", "who": "holder", "key": ""}}, {"not": {"id": "mon.form-number", "who": "holder", "cmp": "eq", "n": 0}}]}, {"all": [{"id": "mon.in-form", "who": "holder", "key": ""}, {"not": {"id": "mon.form-number", "who": "holder", "cmp": "eq", "n": 1}}]}]}` |
| Revelation (5586) | 1 | ctor:0 | PostSummonFormChangeAbAttr | STAY | the form number `revelationIndex` is resolved at start-up (init-elite-redux-unown-school.ts:420-444); no atom can name it (T c4-51 Deferred) |
| Battle Bond (210) | 0 | ctor:0 | PostVictoryFormChangeAbAttr | REBIND-NEEDS-PREREQ:SLOT-form-gate | `{"not": {"id": "mon.form-number", "who": "holder", "cmp": "eq", "n": 2}}` |
| Battle Bond (210) | 3 | ctor:0 | PostVictoryFormChangeAbAttr | STAY | `getBattleBondTargetFormIndex(p) ?? p.formIndex`: needs the atom `mon.in-ability-target-form` (T c1-08, Deferred, not built) |

### B04

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Zero to Hero (278) | 3 | ctor:0 | PreSwitchOutFormChangeAbAttr | STAY | number-valued form picker `p => p.isFainted() ? p.formIndex : 1`; needs a number-valued binding kind (`form.*` pickers, LIBRARY-DECISIONS §5 "Deferred", line 147). `mon.fainted` / `mon.form-number` exist but cannot return a form number |
| Flower Veil (166) | 0 | ctor:0 | ConditionalUserFieldStatusEffectImmunityAbAttr | STAY | `(target, source) => !!source && target.id !== source.id && target.isOfType(GRASS, true, true)`: no atom for "another Pokemon caused the status" (triage B04 11-32 Deferred: needs frame slot `source`); the Grass half alone would be `mon.has-type{originalIfStellar}` |
| Jungle's Guard (5194) | 0 | ctor:0 | ConditionalUserFieldStatusEffectImmunityAbAttr | STAY | same closure as Flower Veil attr 0 (archetype-dispatcher.ts:5402-5409 per triage 11-31) |
| Flower Veil (166) | 1 | ctor:0 | ConditionalUserFieldBattlerTagImmunityAbAttr | REBIND-NEEDS-PREREQ:decl-ctx-holder | spec `{ id: "mon.has-type", who: "holder", type: "GRASS", originalIfStellar: true }` once the decl slot ctx changes "none" → "holder" (BA:43-53 throws for "none"). The closure's single argument is the PROTECTED Pokemon; `asHolderCondition` (EV/conditions.ts:1128) puts it in `frame.holder`, so `who: "holder"` reads exactly `target.isOfType(GRASS, true, true)` (EV/conditions.ts:660-666, `originalIfS… |
| Jungle's Guard (5194) | 1 | ctor:0 | ConditionalUserFieldBattlerTagImmunityAbAttr | REBIND-NEEDS-PREREQ:decl-ctx-holder | same spec as 166:1 |
| Flower Veil (166) | 2 | ctor:0 | ConditionalUserFieldProtectStatAbAttr | REBIND-NEEDS-PREREQ:decl-ctx-holder | same spec as 166:1; class calls `this.condition(target)` (A:4615); D/ConditionalUserFieldProtectStatAbAttr.decl.ts slot ctx "none" |
| Jungle's Guard (5194) | 2 | ctor:0 | ConditionalUserFieldProtectStatAbAttr | REBIND-NEEDS-PREREQ:decl-ctx-holder | same spec as 166:1 |

### B05

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Ape Shift (5436) | 1 | ctor:0 | ConditionalCritAbAttr | REBIND |  · gateParams: - (ctor slot) |
| Opportunist (290) | 0 | gate | ChangeMovePriorityAbAttr | REBIND |  · gateParams: - (the only setting `amount` is gate-independent) |
| Penta-Punch (6015) | 2 | gate | ChangeMovePriorityAbAttr | REBIND |  |
| Rain Dish (44) | 0 | gate | PostWeatherLapseHealAbAttr | REBIND |  · gateParams: optional `{ param: "weathers", block: "field.weather-in-effect", field: "weathers" }` (not required: `weathers` is `editable: false`) |
| Dry Skin (87) | 0 | gate | PostWeatherLapseDamageAbAttr | REBIND |  · gateParams: optional, as above |
| Dry Skin (87) | 1 | gate | PostWeatherLapseHealAbAttr | REBIND |  · gateParams: optional |
| Ice Body (115) | 1 | gate | PostWeatherLapseHealAbAttr | REBIND |  · gateParams: optional |
| Sundae (5632) | 4 | gate | PostWeatherLapseHealAbAttr | REBIND |  · gateParams: optional |
| Ice Body (5953) | 1 | gate | PostWeatherLapseHealAbAttr | REBIND |  · gateParams: optional |
| Quark Drive (282) | 1 | gate | PostTerrainChangeAddBattlerTagAttr | REBIND |  · gateParams: optional `{ param: "terrains", block: "field.terrain-just-set", field: "terrains" }` (not required, `editable: false`) |

### B06

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Magnet Pull (42) | 0 | ctor:0 | ArenaTrapAbAttr | REBIND | `{ all: [ { not: { id: "mon.has-type", who: "other", type: "GHOST" } }, { id: "mon.has-type", who: "other", type: "STEEL", originalIfStellar: true } ] }` |
| Shadow Tag (23) | 0 | ctor:0 | ArenaTrapAbAttr | STAY | `!abilityQuery(target, SHADOW_TAG_TRAP_IMMUNITY)` also counts role carriers (runtime-capabilities.ts:184-197); `mon.has-ability` calls plain `hasAbility` (or `getAbility().id` with `current`) (EV/conditions.ts:677-683); no atom wraps `abilityQuery` for this role |
| Frenzied Phantom (5491) | 2 | ctor:0 | ArenaTrapAbAttr | STAY | same as Shadow Tag (bindings.ts: identical answers) |
| Speed Boost (3) | 0 | gate | SpeedBoostAbAttr | REBIND-NEEDS-PREREQ:atom-previewing | target spec `{ any: [ { id: "<previewing atom>" }, { all: [ { not: { id: "time.switched-in-this-turn", who: "holder" } }, { not: { id: "time.failed-run-away", who: "holder" } } ] } ] }`. Gate A:6353 `simulated || (!switchedInThisTurn && !failedRunAway)`; atoms EV/conditions.ts:856-857 cover the turnData half exactly; no IF atom reads `frame.simulated` (only the guard `not-simulated`, EV/guards.ts:… |
| Max Acceleration (5379) | 0 | gate | SpeedBoostAbAttr | REBIND-NEEDS-PREREQ:atom-previewing | same as Speed Boost |
| Harvest (139) | 0 | ctor:0 | PostTurnRestoreBerryAbAttr | REBIND-NEEDS-PREREQ:class-split-restore-berry | closure `p => getWeatherCondition(SUNNY, HARSH_SUN)(p) ? 1 : 0.5` (init-abilities.ts:1045-1048) is NUMBER-valued (slot ctx "none", D/PostTurnRestoreBerryAbAttr.decl.ts:40), consumed as `procChance(p) >= randSeedFloat()` A:6154-6155 AFTER the berries-under-cap check. Exact bool form for a gate: `{ any: [ { all: [ { id: "field.weather-in-effect", weathers: "SUNNY,HARSH_SUN", reapAndSow: true }, { id… |
| Big Leaves (5111) | 3 | ctor:0 | PostTurnRestoreBerryAbAttr | REBIND-NEEDS-PREREQ:class-split-restore-berry | same closure as Harvest (composite copies Harvest's attr; bindings dump: "1 in the sun, otherwise 0.5") [INFERENCE: closure identity to be confirmed by L1] |
| Sun's Bounty (5502) | 1 | ctor:0 | PostTurnRestoreBerryAbAttr | REBIND-NEEDS-PREREQ:class-split-restore-berry | same as Harvest [INFERENCE as above] |
| Glycolysis (5970) | 0 | ctor:0 | PostTurnRestoreBerryAbAttr | REBIND-NEEDS-PREREQ:class-split-restore-berry | same as Harvest (composite Harvest + Well-Baked Body, composite-newcomers.ts:310-315) |
| Serfdom (6055) | 0 | ctor:0 | PostTurnRestoreBerryAbAttr | STAY | `isReapAndSowSunActive(p) ? 1 : 0.5` (fakemon-pitch-mechanics.ts:1197-1207, :1533): Grassy terrain AND some field Pokemon `hasAbilityStudioCapability(REAP_AND_SOW_SUN)` AND holder not fainted — no atom for the capability scan (`field.weather-in-effect{reapAndSow}` also requires a sun weather or uses… |
| Zen Mode (161) | 2 | ctor:0 | PostTurnFormChangeAbAttr | STAY | number-valued form picker; needs `form.*` picker atoms + a binding kind in build-attr.ts (LIBRARY-DECISIONS §5 Deferred, line 147; R-B06-8) |
| Shields Down (197) | 2 | ctor:0 | PostTurnFormChangeAbAttr | STAY | same (number-valued) |
| Schooling (208) | 2 | ctor:0 | PostTurnFormChangeAbAttr | STAY | same |
| Power Construct (211) | 2 | ctor:0 | PostTurnFormChangeAbAttr | STAY | same |
| Hunger Switch (258) | 0 | ctor:0 | PostTurnFormChangeAbAttr | STAY | same |
| Hunger Switch (258) | 1 | ctor:0 | PostTurnFormChangeAbAttr | STAY | same |
| Two-Faced (5486) | 0 | ctor:0 | PostTurnFormChangeAbAttr | STAY | same |
| Two-Faced (5486) | 1 | ctor:0 | PostTurnFormChangeAbAttr | STAY | same |
| Revelation (5586) | 2 | ctor:0 | PostTurnFormChangeAbAttr | STAY | same |
| Disguise (209) | 4 | ctor:0 | PostFaintFormChangeAbAttr | STAY | same (number-valued `formFunc`) |
| Battle Bond (210) | 2 | ctor:0 | PostFaintFormChangeAbAttr | STAY | same |
| Power Construct (211) | 3 | ctor:0 | PostFaintFormChangeAbAttr | STAY | same |
| Patchwork (5396) | 4 | ctor:0 | PostFaintFormChangeAbAttr | STAY | same |
| Revelation (5586) | 3 | ctor:0 | PostFaintFormChangeAbAttr | STAY | same |
| Cud Chew (291) | 0 | gate | CudChewConsumeBerryAbAttr | STAY | `summonData.berriesEatenLast.length > 0`: no atom (`item.lost` reads `battleData.lostItems`/`berriesEaten`, EV/conditions.ts:623-626, a different store) |

### B07

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Illusion (149) | 2 | gate | PostDefendIllusionBreakAbAttr | REBIND | `{ id: "hit.landed-damage" }` · gateParams: - (no settings) |
| Mold Breaker (104) | 1 | ctor:0 | MoveAbilityBypassAbAttr | REBIND-NEEDS-PREREQ:ctx-holder-move | `{ all: [] }` (constructor default `() => true`, A:7328) |
| Turboblaze (163) | 1 | ctor:0 | MoveAbilityBypassAbAttr | REBIND-NEEDS-PREREQ:ctx-holder-move | `{ all: [] }` |
| Teravolt (164) | 1 | ctor:0 | MoveAbilityBypassAbAttr | REBIND-NEEDS-PREREQ:ctx-holder-move | `{ all: [] }` |
| Blind Rage (5397) | 3 | ctor:0 | MoveAbilityBypassAbAttr | REBIND-NEEDS-PREREQ:ctx-holder-move | `{ all: [] }` |
| Mycelium Might (298) | 2 | ctor:0 | MoveAbilityBypassAbAttr | REBIND-NEEDS-PREREQ:ctx-holder-move | `{ id: "move.category", category: "STATUS" }` |
| Stonecutter (5582) | 2 | ctor:0 | MoveAbilityBypassAbAttr | REBIND-NEEDS-PREREQ:ctx-holder-move | `{ id: "move.type", type: "ROCK", effective: true }` |
| Deadly Precision (5495) | 1 | ctor:0 | SuperEffectiveMoveAbilityBypassAbAttr | REBIND-NEEDS-PREREQ:ctx-holder-move | `{ all: [] }` (inherited default) |
| Flawless Precision (5622) | 1 | ctor:0 | SuperEffectiveMoveAbilityBypassAbAttr | REBIND-NEEDS-PREREQ:ctx-holder-move | `{ all: [] }` |
| Mach 3 (5635) | 1 | ctor:0 | SuperEffectiveMoveAbilityBypassAbAttr | REBIND-NEEDS-PREREQ:ctx-holder-move | `{ all: [] }` |
| Deadly Precision (5495) | 1 | gate | SuperEffectiveMoveAbilityBypassAbAttr | REBIND-NEEDS-PREREQ:when-slots-ability-bypass | `{ id: "move.effectiveness", cmp: "gt", n: 1 }` |
| Flawless Precision (5622) | 1 | gate | SuperEffectiveMoveAbilityBypassAbAttr | REBIND-NEEDS-PREREQ:when-slots-ability-bypass | same |
| Mach 3 (5635) | 1 | gate | SuperEffectiveMoveAbilityBypassAbAttr | REBIND-NEEDS-PREREQ:when-slots-ability-bypass | same |
| Mycelium Might (298) | 1 | ctor:0 | PreventBypassSpeedChanceAbAttr | REBIND-NEEDS-PREREQ:ctx-holder-move | `{ id: "move.category", category: "STATUS" }` |
| Honey Gather (118) | 0 | gate | MoneyAbAttr | STAY | gate A:7596-7598 `victory`: event.after-battle provides holder only (WR:133, [H]) and no atom reads the victory flag (missing `battle.won`, R-B07-10 / R-B06-19) |

### B08

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Permafrost (5055) | 0 | gate | DamageReductionAbAttr | REBIND | `{ "id": "move.type-chart-effectiveness", "cmp": "gt", "n": 1 }` |
| Primal Armor (5056) | 0 | gate | DamageReductionAbAttr | REBIND | same as 5055 |
| Thick Skin (5291) | 0 | gate | DamageReductionAbAttr | REBIND | same as 5055 |
| Flame Shield (5415) | 0 | gate | DamageReductionAbAttr | REBIND | same as 5055 |
| Dead Bark (5645) | 2 | gate | DamageReductionAbAttr | REBIND | same as 5055 |
| Fire Ruler (5664) | 2 | gate | DamageReductionAbAttr | REBIND | same as 5055 |
| Cryogenesis (6004) | 0 | gate | DamageReductionAbAttr | REBIND | same as 5055 |
| Feathercoat (5705) | 1 | gate | DamageReductionAbAttr | REBIND | `{ "all": [ { "id": "move.damaging" }, { "id": "move.type-chart-effectiveness", "cmp": "gt", "n": 0 }, { "id": "move.type-chart-effectiveness", "cmp": "lt", "n": 1 } ] }` |
| Bad Omen (5375) | 0 | gate | DamageReductionAbAttr | REBIND | `{ "all": [ { "id": "move.damaging" }, { "id": "hit.critical", "who": "holder" } ] }` |
| Lunar Affinity (5414) | 0 | gate | CopyMoveByFilterAbAttr | STAY | The list is built at start-up from LOCALIZED move names (`init-elite-redux-ability-upgrades.ts:467-473`, `/(?:star\|moon\|lunar)/i.test(move.name)`; `move.name` is `i18next.t(...)`, `data/moves/move.ts:372`). A fixed `any[move.is-move x15]` equals it only under English names (11 vanilla + Starburst,… |
| Hyper Cutter (52) | 2 | gate | CritStageBonusAbAttr | STAY | Owner decision R-B08-29. The engine dispatches without a move (`field/pokemon.ts:2063`), so the class gate returns true at `crit-mod.ts:202-205` and the filter never runs. `{ "all": [] }` would be behaviour-identical (and passes L1: the harness builder for `calc.crit-stage` also passes no move, R-B0… |
| Perfectionist (5026) | 0 | gate | CritStageBonusAbAttr | STAY | as 52:2 |
| Precise Fist (5112) | 0 | gate | CritStageBonusAbAttr | STAY | as 52:2 |
| Way of Precision (5383) | 3 | gate | CritStageBonusAbAttr | STAY | as 52:2 |
| Giant Shuriken (5659) | 1 | gate | CritStageBonusAbAttr | STAY | as 52:2 |
| Penta-Punch (6015) | 3 | gate | CritStageBonusAbAttr | STAY | as 52:2 |
| Exploit Weakness (5022) | 0 | gate | DefenseStatSwapOnStatusedFoeAbAttr | REBIND-NEEDS-PREREQ:D6 | Spec once the frame maps the defender: `{ "id": "status.has-any", "who": "other", "statuses": "POISON, TOXIC, PARALYSIS, SLEEP, FREEZE, BURN, FAINT" }`. Equal to `defender.status != null && defender.status.effect !== NONE` because those are all members of `StatusEffect` except NONE (`enums/status-effect.ts:3-12`); `status.has` ANY / `status.has-any` with an empty list would let a NONE-effect statu… |
| Relentless (5473) | 0 | gate | DefenseStatSwapOnStatusedFoeAbAttr | REBIND-NEEDS-PREREQ:D6 | as 5022:0 |

### B09

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Coil Up (5040) | 0 | gate | FirstFlaggedMovePriorityAbAttr | REBIND | `{ "id": "move.inherent-flag", "flag": "BITING_MOVE" }` |
| Sidewinder (5380) | 0 | gate | FirstFlaggedMovePriorityAbAttr | REBIND | as 5040:0 (BITING_MOVE) |
| Cutthroat (5444) | 0 | gate | FirstFlaggedMovePriorityAbAttr | REBIND | `{ "id": "move.inherent-flag", "flag": "SLICING_MOVE" }` |
| Edgelord (5583) | 0 | gate | FirstFlaggedMovePriorityAbAttr | REBIND | as 5444:0 (SLICING_MOVE) |
| Curlipede (5687) | 1 | gate | FirstFlaggedMovePriorityAbAttr | REBIND | as 5040:0 (BITING_MOVE) |
| First Serpent (5933) | 0 | gate | FirstFlaggedMovePriorityAbAttr | REBIND | as 5040:0 (BITING_MOVE) |
| Head First (6033) | 0 | gate | FirstFlaggedMovePriorityAbAttr | REBIND | `{ "id": "move.inherent-flag", "flag": "RECKLESS_MOVE" }` |
| Quick Charge (6092) | 0 | gate | FirstFlaggedMovePriorityAbAttr | REBIND | `{ "any": [ { "id": "move.inherent-flag", "flag": "ARROW_BASED" }, { "id": "move.inherent-flag", "flag": "RECKLESS_MOVE" } ] }` |
| Flicker Jab (6093) | 0 | gate | FirstFlaggedMovePriorityAbAttr | REBIND | `{ "any": [ { "id": "move.inherent-flag", "flag": "HORN_BASED" }, { "id": "move.inherent-flag", "flag": "PUNCHING_MOVE" } ] }` |
| Cutthroat (5444) | 1 | gate | ConsumeFirstFlaggedMovePriorityAbAttr | REBIND | `{ "id": "move.inherent-flag", "flag": "SLICING_MOVE" }` |
| Quick Charge (6092) | 1 | gate | ConsumeFirstFlaggedMovePriorityAbAttr | REBIND | `{ "any": [ { "id": "move.inherent-flag", "flag": "ARROW_BASED" }, { "id": "move.inherent-flag", "flag": "RECKLESS_MOVE" } ] }` |
| Flicker Jab (6093) | 1 | gate | ConsumeFirstFlaggedMovePriorityAbAttr | REBIND | `{ "any": [ { "id": "move.inherent-flag", "flag": "HORN_BASED" }, { "id": "move.inherent-flag", "flag": "PUNCHING_MOVE" } ] }` |
| Sidewinder (5380) | 1 | gate | ConsumeFirstFlaggedMovePriorityAbAttr | REBIND | `{ "any": [ { "id": "move.inherent-flag", "flag": "BITING_MOVE" }, { "id": "mon.fainted", "who": "other" } ] }` |
| Edgelord (5583) | 1 | gate | ConsumeFirstFlaggedMovePriorityAbAttr | REBIND | as 5380:1 with `SLICING_MOVE` |
| First Serpent (5933) | 1 | gate | ConsumeFirstFlaggedMovePriorityAbAttr | REBIND | as 5380:1 (BITING_MOVE) |
| Head First (6033) | 1 | gate | ConsumeFirstFlaggedMovePriorityAbAttr | REBIND | as 5380:1 with `RECKLESS_MOVE` |
| Coil Up (5040) | 1 | gate | ConsumeFirstFlaggedMoveOnUseAbAttr | REBIND | `{ "id": "time.last-move-flag", "who": "holder", "flag": "BITING_MOVE" }` · gateParams: optional: `{ param: "flag", block: "time.last-move-flag", field: "flag" }` if `flag` is made editable (decl comment asks for it) |
| Curlipede (5687) | 2 | gate | ConsumeFirstFlaggedMoveOnUseAbAttr | REBIND | as 5040:1 · gateParams: as 5040:1 |
| Nosferatu (5122) | 0 | gate | LifestealOnHitAbAttr | REBIND | `{ "id": "move.inherent-flag", "flag": "MAKES_CONTACT" }` |
| Vitality Strike (5390) | 0 | gate | LifestealOnHitAbAttr | REBIND | `{ "id": "move.inherent-flag", "flag": "PUNCHING_MOVE" }` |
| Energy Horns (5452) | 2 | gate | LifestealOnHitAbAttr | REBIND | `{ "id": "move.inherent-flag", "flag": "HORN_BASED" }` |
| Twin Lion Fists (6094) | 2 | gate | LifestealOnHitAbAttr | REBIND | `{ "id": "move.inherent-flag", "flag": "PUNCHING_MOVE" }` |
| Violent Rush (5088) | 0 | gate | FirstTurnStatMultiplierAbAttr | STAY | Missing atom R-B09-06 `time.no-move-since-entry` (not built). Closure `!summonData?.moveHistory \|\| moveHistory.length === 0` (`first-turn-stat-multiplier.ts:53-56`). No atom reads "history is empty": `time.first-turn` is `waveTurnCount === 1`, `time.last-move*` compare the last entry's move/result… |
| Violent Rush (5088) | 1 | gate | FirstTurnStatMultiplierAbAttr | STAY | as 5088:0 |
| Showdown Mode (5270) | 1 | gate | FirstTurnStatMultiplierAbAttr | STAY | as 5088:0 |
| Showdown Mode (5270) | 2 | gate | FirstTurnStatMultiplierAbAttr | STAY | as 5088:0 |
| Rapid Response (5288) | 0 | gate | FirstTurnStatMultiplierAbAttr | STAY | as 5088:0 |
| Rapid Response (5288) | 1 | gate | FirstTurnStatMultiplierAbAttr | STAY | as 5088:0 |
| Champion's Entrance (5467) | 1 | gate | FirstTurnStatMultiplierAbAttr | STAY | as 5088:0 |
| Champion's Entrance (5467) | 2 | gate | FirstTurnStatMultiplierAbAttr | STAY | as 5088:0 |
| Dual Wield (5169) | 0 | gate | HitMultiplierAbAttr | STAY | Missing atom R-B09-12 `move.flag-mask`. Live filter `flag = PULSE_MOVE \| SLICING_MOVE` (one mask) tested by ONE `doesFlagEffectApply` (`hit-multiplier.ts:204`); injectors compare the flag by equality, so `any[move.flag PULSE, move.flag SLICING]` differs under Rapier/Taekkyeon (R-B09-12). |
| Dual Wield (5169) | 1 | gate | HitMultiplierPowerAbAttr | STAY | as 5169:0 |
| Minigun (5996) | 2 | gate | HitMultiplierAbAttr | STAY | as 5169:0 |
| Minigun (5996) | 3 | gate | HitMultiplierPowerAbAttr | STAY | as 5169:0 |
| Two-Chambered (6086) | 0 | gate | HitMultiplierAbAttr | STAY | as 5169:0 |
| Two-Chambered (6086) | 1 | gate | HitMultiplierPowerAbAttr | STAY | as 5169:0 |

### B10

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Cheating Death (5163) | 0 | gate | NullifyFirstNHitsAbAttr | STAY | `used(pokemon) < n` reads the class's private `WeakMap<Pokemon, NullifyUsage>`; R-B10-01 Rejected (private memory). `time.hits-taken` (A9) reads `battleData.hitCount`, a different counter |
| Gallantry (5292) | 0 | gate | NullifyFirstNHitsAbAttr | STAY | same as above |
| Home Run (5615) | 0 | gate | OnCritStatBoostLowestAbAttr | STAY | first clause is the class's private Symbol turn flag `LAST_TURN_FLAG` (R-B10-05 Rejected). The second clause alone is `hit.critical{who: other}` (`opp.turnData.attacksReceived[0]?.critical`), not enough for the slot |
| Haunted Spirit (5073) | 0 | gate | OnFaintEffectAbAttr (attacker-battler-tag, skip GHOST) | REBIND | `{ all: [OTHER_EXISTS, { not: { id: "mon.fainted", who: "other" } }, { not: { id: "mon.has-type", who: "other", type: "GHOST" } }] }` · gateParams: existing `skipType -> mon.has-type.type`; recommend adding `unusedValue: "NONE"` (only matters if staff pick None: then the patched `not {any:[]}` is true, the class's "no exclusion" answer) |
| Vengeful Spirit (5283) | 0 | gate | OnFaintEffectAbAttr (same kind) | REBIND | same spec as Haunted Spirit · gateParams: same |
| Guilt Trip (5280) | 0 | gate | OnFaintEffectAbAttr (attacker-stat-change) | REBIND | `{ all: [OTHER_EXISTS, { not: { id: "mon.fainted", who: "other" } }] }` · gateParams: (existing skipType entry is a no-op here: no `mon.has-type` atom) |
| Ill Will (5285) | 0 | gate | OnFaintEffectAbAttr (attacker-pp-drain) | REBIND | `{ all: [{ not: { id: "mon.fainted", who: "other" } }, { id: "move.damaging" }] }`. No attacker: not-fainted true, `move.damaging` false (needs `moveUser` = other on event.faint, WHEN_MOVE_USER); no move: false; fainted: false; else `category !== STATUS` |
| Cursed Spirit (6095) | 0 | gate | OnFaintEffectAbAttr (attacker-pp-drain) | REBIND | same as Ill Will |
| Sweet Dreams (5071) | 0 | gate | PassiveRecoveryAbAttr (status SLEEP) | REBIND | `{ id: "status.asleep-or-comatose", who: "holder" }` |
| Peaceful Slumber (5220) | 0 | gate | PassiveRecoveryAbAttr (status SLEEP) | REBIND | same |
| Refrigerator (5229) | 3 | gate | PostAttackRemoveTargetTypeAbAttr (archetype twin class) | STAY | the attr is an instance of the ARCHETYPE class that shares the name with the ab-attrs class the declaration builds (NORMAL fallback, no Tera rule); one declaration cannot rebuild both. R-B10-c3-09 is a harness/owner rename, not library work |
| Volcano Rage (5119) | 0 | gate | PostAttackScriptedMoveAbAttr (typeFilter [FIRE]) | REBIND | `{ id: "move.type-counts-as", type: "FIRE" }` · gateParams: - (type is non-editable) |
| Frost Burn (5206) | 0 | gate | PostAttackScriptedMoveAbAttr ([FIRE]) | REBIND | `{ id: "move.type-counts-as", type: "FIRE" }` |
| High Tide (5233) | 0 | gate | PostAttackScriptedMoveAbAttr ([WATER]) | REBIND | `{ id: "move.type-counts-as", type: "WATER" }` |
| Ebb and Flow (6073) | 1 | gate | PostAttackScriptedMoveAbAttr ([WATER]) | REBIND | `{ id: "move.type-counts-as", type: "WATER" }` |
| Glacial Rage (5489) | 0 | gate | PostAttackScriptedMoveAbAttr ([ICE]) | REBIND | `{ id: "move.type-counts-as", type: "ICE" }` |
| Frost Dragon (5710) | 0 | gate | PostAttackScriptedMoveAbAttr ([ICE], live attr: type ICE, type2 NONE) | REBIND | `{ id: "move.type-counts-as", type: "ICE" }` (the live attr has one type; the dispatcher case 1009 two-type variant is not this attr) |
| Lunar Wrath (5596) | 0 | gate | PostAttackScriptedMoveAbAttr ([GHOST]) | REBIND | `{ id: "move.type-counts-as", type: "GHOST" }` |
| Restraining Order (5393) | 0 | gate | PostDamageForceAttackerOutAbAttr | STAY | reads `allMoves[source.getLastXMoves()[0].move].doesFlagEffectApply({MAKES_CONTACT, user: source, target: holder})`; `event.after-taking-damage` has no move slot (R-B10-c3-02 Deferred) and `time.last-move-flag` uses raw `hasFlag`, not `doesFlagEffectApply` (EV/conditions.ts:557-563) |
| Chuckster (5565) | 1 | gate | PostDamageForceAttackerOutAbAttr | STAY | same |
| No Turning Back (5372) | 1 | gate | PostDefendHpGatedSelfTagAbAttr | REBIND | `{ all: [{ id: "move.damaging" }, { id: "hp.crossed-below", who: "holder", ratio: 0.5, rounding: "damage-value" }, { not: { id: "tag.has", who: "holder", tag: "NO_RETREAT" } }] }` · gateParams: keep `hpGate -> hp.crossed-below.ratio (scale 0.01)`; ADD `{ param: "tagType", block: "tag.has", field: "tag" }` and drop `gateIndependent: true` from `tagType` (decl-lint.ts:117-126: the gate now repeats it) |
| Shallow Grave (5333) | 0 | gate | PostFaintDeferredReviveAbAttr (weather FOG/EERIE_FOG) | REBIND | `{ any: [{ id: "field.weather", weather: "FOG" }, { id: "field.weather", weather: "EERIE_FOG" }] }` · gateParams: - (requireWeather non-editable) |
| Backup Power (5600) | 0 | gate | PostFaintDeferredReviveAbAttr (terrain ELECTRIC) | REBIND | `{ id: "field.terrain-unhidden", terrains: "ELECTRIC" }` · gateParams: - (requireTerrain non-editable) |
| Aftermath (106) | 0 | gate | PostFaintDetonateAbAttr | REBIND | `{ id: "hit.would-knock-out", who: "holder", ignoreOneHpMax: true }` |
| Perish Body (253) | 1 | gate | PostFaintDetonateAbAttr | REBIND | same |
| Unstable Core (5721) | 2 | gate | PostFaintDetonateAbAttr | REBIND | same |
| Pungency (6085) | 1 | gate | PostFaintDetonateAbAttr | REBIND | same |
| Lawnmower (5309) | 0 | gate | PostSummonClearTerrainAbAttr | REBIND | `{ id: "field.terrain-unhidden", terrains: "MISTY, ELECTRIC, GRASSY, PSYCHIC, TOXIC" }` |
| Curse of Famine (5587) | 0 | gate | PostSummonClearTerrainAbAttr | REBIND | same |
| Turf War (5608) | 0 | gate | PostSummonClearTerrainAbAttr | REBIND | same |
| Wishmaker (5226) | 0 | gate | PostSummonScriptedMoveAbAttr (key wishmaker, max 3) | REBIND | `{ id: "time.max-uses-per-wave", key: "wishmaker", max: 3 }` · gateParams: - (memoryKey/maxUses non-editable) |
| Daydreamer (6012) | 1 | gate | PostSummonScriptedMoveAbAttr (same key and cap) | REBIND | same |

### B11

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Immolate (5017) | 1 | ctor:2 | StabAddAbAttr (type FIRE) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Mystic Power (5025) | 0 | ctor:2 | StabAddAbAttr (type ANY) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Aurora Borealis (5029) | 0 | ctor:2 | StabAddAbAttr (type ICE) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Amphibious (5035) | 0 | ctor:2 | StabAddAbAttr (type WATER) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Fighting Spirit (5038) | 1 | ctor:2 | StabAddAbAttr (type FIGHTING) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Tectonize (5046) | 1 | ctor:2 | StabAddAbAttr (type GROUND) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Hydrate (5053) | 1 | ctor:2 | StabAddAbAttr (type WATER) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Intoxicate (5063) | 1 | ctor:2 | StabAddAbAttr (type POISON) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Lunar Eclipse (5103) | 0 | ctor:2 | StabAddAbAttr (type FAIRY) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Lunar Eclipse (5103) | 1 | ctor:2 | StabAddAbAttr (type DARK) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Solar Flare (5104) | 2 | ctor:2 | StabAddAbAttr (type FIRE) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Pollinate (5118) | 1 | ctor:2 | StabAddAbAttr (type BUG) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Spectralize (5123) | 1 | ctor:2 | StabAddAbAttr (type GHOST) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Mineralize (5140) | 1 | ctor:2 | StabAddAbAttr (type ROCK) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Draconize (5149) | 1 | ctor:2 | StabAddAbAttr (type DRAGON) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Emanate (5190) | 1 | ctor:2 | StabAddAbAttr (type PSYCHIC) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Moon Spirit (5209) | 0 | ctor:2 | StabAddAbAttr (type FAIRY) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Moon Spirit (5209) | 1 | ctor:2 | StabAddAbAttr (type DARK) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Enlightened (5219) | 1 | ctor:2 | StabAddAbAttr (type PSYCHIC) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Arcane Force (5224) | 0 | ctor:2 | StabAddAbAttr (type ANY) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Fertilize (5237) | 1 | ctor:2 | StabAddAbAttr (type GRASS) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Old Mariner (5324) | 2 | ctor:2 | StabAddAbAttr (type WATER) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Unicorn (5351) | 3 | ctor:2 | StabAddAbAttr (type FAIRY) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Color Spectrum (5403) | 2 | ctor:2 | StabAddAbAttr (type ANY) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Steel Beetle (5404) | 3 | ctor:2 | StabAddAbAttr (type BUG) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Sludgy Mix (5428) | 1 | ctor:2 | StabAddAbAttr (type POISON) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Twinkle Toes (5457) | 2 | ctor:2 | StabAddAbAttr (type FAIRY) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Acidic Slime (5461) | 2 | ctor:2 | StabAddAbAttr (type POISON) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Qigong (5463) | 3 | ctor:2 | StabAddAbAttr (type FIGHTING) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Unown Power (5477) | 0 | ctor:2 | StabAddAbAttr (type ANY) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Two-Faced (5486) | 11 | ctor:2 | StabAddAbAttr (type DARK) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Deviate (5501) | 1 | ctor:2 | StabAddAbAttr (type DARK) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Tender Affection (5527) | 2 | ctor:2 | StabAddAbAttr (type FAIRY) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Stainless Steel (5530) | 5 | ctor:2 | StabAddAbAttr (type STEEL) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Draconic Might (5542) | 1 | ctor:2 | StabAddAbAttr (type DRAGON) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Komodo (5552) | 1 | ctor:2 | StabAddAbAttr (type DRAGON) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Molten Coat (5557) | 1 | ctor:2 | StabAddAbAttr (type ROCK) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Dragonfruit (5619) | 1 | ctor:2 | StabAddAbAttr (type DRAGON) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Lead Claws (5621) | 2 | ctor:2 | StabAddAbAttr (type ROCK) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Hand Barnacles (5668) | 1 | ctor:2 | StabAddAbAttr (type WATER) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Storm Cloud (5688) | 1 | ctor:2 | StabAddAbAttr (type ELECTRIC) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Waterborne (5689) | 1 | ctor:2 | StabAddAbAttr (type WATER) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Mob Boss (5714) | 2 | ctor:2 | StabAddAbAttr (type DARK) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Warrior's Spear (5730) | 2 | ctor:2 | StabAddAbAttr (type FIGHTING) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Brain Food (5936) | 0 | ctor:2 | StabAddAbAttr (type ANY) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Brainpower (5940) | 1 | ctor:2 | StabAddAbAttr (type PSYCHIC) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Waterborne (5955) | 1 | ctor:2 | StabAddAbAttr (type WATER) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Dragonfruit (5956) | 1 | ctor:2 | StabAddAbAttr (type DRAGON) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Komodo (5957) | 1 | ctor:2 | StabAddAbAttr (type DRAGON) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Stainless Steel (6003) | 5 | ctor:2 | StabAddAbAttr (type STEEL) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Nucleus (6036) | 3 | ctor:2 | StabAddAbAttr (type PSYCHIC) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Stellarize (6053) | 1 | ctor:2 | StabAddAbAttr (type STELLAR) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Moonarch (6074) | 1 | ctor:2 | StabAddAbAttr (type FAIRY) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Moonarch (6074) | 2 | ctor:2 | StabAddAbAttr (type DARK) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Bodhisattva (6076) | 1 | ctor:2 | StabAddAbAttr (type WATER) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Blaze Release (6108) | 1 | ctor:2 | StabAddAbAttr (type FIRE) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Bejeweled (6111) | 3 | ctor:2 | StabAddAbAttr (type STELLAR) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Psychic Supremacy (20000) | 0 | ctor:2 | StabAddAbAttr (type ANY) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Heartless Style (20008) | 4 | ctor:2 | StabAddAbAttr (type FIGHTING) | REBIND | `{ not: { id: "move.type-is-mine", includeTera: false } }` |
| Speed Force (5093) | 0 | ctor:1 | SpeedBonusToStatAbAttr (contact "only") | REBIND | `{ id: "move.inherent-flag", flag: "MAKES_CONTACT" }` |
| Speed Force (5093) | 1 | ctor:1 | SpeedBonusToStatAbAttr (contact "only") | REBIND | `{ id: "move.inherent-flag", flag: "MAKES_CONTACT" }` |
| Speed Force (5093) | 2 | ctor:1 | SpeedBonusToStatAbAttr (contact "only") | REBIND | `{ id: "move.inherent-flag", flag: "MAKES_CONTACT" }` |
| Juggernaut (5059) | 0 | ctor:1 | SpeedBonusToStatAbAttr (contact "only") | REBIND | `{ id: "move.inherent-flag", flag: "MAKES_CONTACT" }` |
| Iron Giant (5386) | 3 | ctor:1 | SpeedBonusToStatAbAttr (contact "only") | REBIND | `{ id: "move.inherent-flag", flag: "MAKES_CONTACT" }` |
| Sumo Guard (5637) | 0 | ctor:1 | SpeedBonusToStatAbAttr (contact "only") | REBIND | `{ id: "move.inherent-flag", flag: "MAKES_CONTACT" }` |
| Blur (5510) | 0 | ctor:1 | SpeedBonusToStatAbAttr (contact "only") | REBIND | `{ id: "move.inherent-flag", flag: "MAKES_CONTACT" }` |
| Blur (5510) | 1 | ctor:1 | SpeedBonusToStatAbAttr (contact "only") | REBIND | `{ id: "move.inherent-flag", flag: "MAKES_CONTACT" }` |
| Terminal Velocity (5275) | 0 | ctor:1 | SpeedBonusToStatAbAttr (contact "non") | REBIND | `{ not: { id: "move.inherent-flag", flag: "MAKES_CONTACT" } }` |
| Terminal Velocity (5275) | 1 | ctor:1 | SpeedBonusToStatAbAttr (contact "non") | REBIND | `{ not: { id: "move.inherent-flag", flag: "MAKES_CONTACT" } }` |
| Impulse (5274) | 0 | ctor:1 | SpeedBonusToStatAbAttr (contact "non") | REBIND | `{ not: { id: "move.inherent-flag", flag: "MAKES_CONTACT" } }` |
| Impulse (5274) | 1 | ctor:1 | SpeedBonusToStatAbAttr (contact "non") | REBIND | `{ not: { id: "move.inherent-flag", flag: "MAKES_CONTACT" } }` |
| Elude (5511) | 0 | ctor:1 | SpeedBonusToStatAbAttr (contact "non") | REBIND | `{ not: { id: "move.inherent-flag", flag: "MAKES_CONTACT" } }` |
| Elude (5511) | 1 | ctor:1 | SpeedBonusToStatAbAttr (contact "non") | REBIND | `{ not: { id: "move.inherent-flag", flag: "MAKES_CONTACT" } }` |
| Relic Stone (5567) | 0 | ctor:0 | StabSuppressAuraAbAttr | STAY | "another on-field battler has my ability or passive" (`field.some(p => p !== pokemon && (p.hasAbility(id) || p.getPassiveAbility().id === id))`); R-B11-C5-02 Rejected (one class); `party.ally-ability` reads the ally only |
| Titan (5934) | 1 | ctor:0 | StabSuppressAuraAbAttr | STAY | same |
| Relic Stone (5567) | 0 | ctor:1 | StabSuppressAuraAbAttr | REBIND | `{ id: "move.type-is-mine", includeTera: true }` |
| Titan (5934) | 1 | ctor:1 | StabSuppressAuraAbAttr | REBIND | same |
| Blitz Boxer (5015) | 0 | gate | PriorityModifierAbAttr (punching, full HP) | REBIND | `{ all: [{ id: "move.inherent-flag", flag: "PUNCHING_MOVE" }, { id: "hp.full", who: "holder" }] }` · gateParams: - (priority is not repeated by the gate) |
| Presto (5468) | 0 | gate | PriorityModifierAbAttr (sound, full HP) | REBIND | `{ all: [{ id: "move.inherent-flag", flag: "SOUND_BASED" }, { id: "hp.full", who: "holder" }] }` |
| Siren's Song (20015) | 0 | gate | PriorityModifierAbAttr (sound, full HP) | REBIND | same as Presto |
| Sighting System (5106) | 1 | gate | PriorityModifierAbAttr (maxAccuracy 80, always) | REBIND | `{ id: "move.accuracy", cmp: "lt", n: 80 }` |
| Iron Barrage (5132) | 2 | gate | PriorityModifierAbAttr (maxAccuracy 80, always) | REBIND | same |
| Avenger (5030) | 1 | ctor:1 | AllyFaintPowerBoostAbAttr | STAY | private per-Pokemon Symbol timer (R-B11-C1-09/10/11 Rejected) |
| Cursed Spirit (6095) | 2 | ctor:1 | AllyFaintPowerBoostAbAttr | STAY | same |
| Avenger (5030) | 2 | gate | AllyFaintPowerBoostExpireAbAttr | STAY | same |
| Cursed Spirit (6095) | 3 | gate | AllyFaintPowerBoostExpireAbAttr | STAY | same |
| Desert Cloak (5148) | 0 | ctor:0 | SandStatusImmunityAbAttr | REBIND | `{ id: "field.weather-in-effect", weathers: "SANDSTORM" }` · gateParams: - (ctor slot) |
| Dune Veil (5604) | 0 | ctor:0 | SandStatusImmunityAbAttr | REBIND | same |
| Desert Cloak (5148) | 1 | gate | SandSecondaryEffectImmunityAbAttr | REBIND | same · gateParams: - (no editable param) |
| Dune Veil (5604) | 1 | gate | SandSecondaryEffectImmunityAbAttr | REBIND | same |
| Generator (5208) | 1 | gate | RechargeChargedOnElectricTerrainAbAttr | REBIND | `{ id: "field.terrain-just-set", terrains: "ELECTRIC" }` |
| Energized (5402) | 1 | gate | RechargeChargedOnElectricTerrainAbAttr | REBIND | same |
| Energized (5402) | 2 | gate | RechargeChargedOnElectricKoAbAttr | REBIND | `{ id: "time.last-move-type", who: "holder", type: "ELECTRIC" }` |
| Best Offense (5545) | 1 | gate | StatBlendAbAttr | REBIND | `{ id: "stat.is", stats: "Attack, Sp. Atk" }` · gateParams: - (appliesTo non-editable) |
| Magus Blades (5547) | 1 | gate | StatBlendAbAttr | REBIND | same |
| Sumo Wrestler (5638) | 0 | gate | PostTurnScriptedMoveAbAttr (every 2 turns) | REBIND | `{ id: "time.turn-count-multiple", n: 2 }` · gateParams: - (everyNTurns non-editable) |
| Cool Exit (5641) | 0 | gate | PostTurnScriptedMoveAbAttr | REBIND | same |
| Forecast (59) | 3 | gate | PostWeatherMoveFollowUpAbAttr | REBIND | `{ all: [{ id: "side.is", kind: "self" }, { id: "move.sets-weather" }] }` |
| Soul Linker (5070) | 0 | ctor:1 | ReflectDamageOnDefendAbAttr | REBIND | `{ not: { id: "mon.has-ability", who: "other", ability: "SOUL_LINKER" } }` |
| Soul Linker (5070) | 1 | ctor:1 | SelfDamageOnAttackAbAttr | REBIND | `{ all: [{ not: { id: "mon.fainted", who: "other" } }, { not: { id: "mon.has-ability", who: "other", ability: "SOUL_LINKER" } }] }` |
| Retriever (5244) | 1 | gate | PreSwitchOutItemRestoreAbAttr | STAY | eaten-berry record and remembered-items memory (R-B11-C2-04 Rejected single user, C2-05 Rejected private memory) |
| Rhythmic (5344) | 0 | ctor:1 | RepeatMovePowerBoostAbAttr | REBIND | `{ id: "move.inherent-flag", flag: "SOUND_BASED" }` |
| Fog Machine (5606) | 0 | gate | SetFogOnHitAbAttr | REBIND-NEEDS-PREREQ:SETFOG-EFFECT | spec (exact): `{ all: [{ id: "move.is-attack-move" }, { not: { id: "field.weather", weather: "EERIE_FOG" } }] }`. Prerequisite: the rebind turns gates row 5606:0 unpackable (event.after-hit composable, `effect.set-weather {weather: EERIE_FOG, turns: 8}` fits), but that block is NOT the class: with `turns > 0` it refuses an immutable weather in its feasibility and overwrites the duration with `erFi… |

### B12

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Chilling Neigh (5003) | 0 | gate | StatTriggerOnKoAbAttr | REBIND-NEEDS-PREREQ:ATOM-credited-ko | after prereq: `{ all: [ { not: { id: "side.is", kind: "self" } }, { id: "<atom credited-ko>" } ] }` · gateParams: – |
| Adrenaline Rush (5185) | 0 | gate | StatTriggerOnKoAbAttr | REBIND-NEEDS-PREREQ:ATOM-credited-ko | as 5003 · gateParams: – |
| Super Strain (5217) | 0 | gate | StatTriggerOnKoAbAttr | REBIND-NEEDS-PREREQ:ATOM-credited-ko | as 5003 · gateParams: – |
| Hubris (5262) | 0 | gate | StatTriggerOnKoAbAttr | REBIND-NEEDS-PREREQ:ATOM-credited-ko | as 5003 · gateParams: – |
| Haunting Frenzy (5301) | 1 | gate | StatTriggerOnKoAbAttr | REBIND-NEEDS-PREREQ:ATOM-credited-ko | as 5003 · gateParams: – |
| Dragon's Ritual (5400) | 0 | gate | StatTriggerOnKoAbAttr | REBIND-NEEDS-PREREQ:ATOM-credited-ko | as 5003 · gateParams: – |
| Breezy Neigh (5559) | 0 | gate | StatTriggerOnKoAbAttr | REBIND-NEEDS-PREREQ:ATOM-credited-ko | as 5003 · gateParams: – |
| Hydra (5630) | 1 | gate | StatTriggerOnKoAbAttr | REBIND-NEEDS-PREREQ:ATOM-credited-ko | as 5003 · gateParams: – |
| As One (20022) | 0 | gate | StatTriggerOnKoAbAttr | REBIND-NEEDS-PREREQ:ATOM-credited-ko | as 5003 · gateParams: – |
| Super Hot Goo (5199) | 1 | gate | StatTriggerOnHitAbAttr | REBIND | `{ id: "move.inherent-flag", flag: "MAKES_CONTACT" }` · gateParams: – |
| Pyromancy (5008) | 0 | gate | StatusChanceMultiplierAbAttr | REBIND | `{ id: "move.inflicts-status", status: "BURN" }` · gateParams: existing `{status → move.inflicts-status.status}` (decl:77) |
| Cryomancy (5187) | 0 | gate | StatusChanceMultiplierAbAttr | REBIND | `{ id: "move.inflicts-status", status: "FREEZE" }` · gateParams: existing |
| Thermomancy (5564) | 0 | gate | StatusChanceMultiplierAbAttr | REBIND | `{ id: "move.inflicts-status", status: "BURN" }` · gateParams: existing |
| Thermomancy (5564) | 1 | gate | StatusChanceMultiplierAbAttr | REBIND | `{ id: "move.inflicts-status", status: "FREEZE" }` · gateParams: existing |
| Chandelier (5665) | 2 | gate | StatusChanceMultiplierAbAttr | REBIND | `{ id: "move.inflicts-status", status: "BURN" }` · gateParams: existing |
| Cryostasis (5682) | 0 | gate | StatusChanceMultiplierAbAttr | REBIND | `{ id: "move.inflicts-status", status: "FREEZE" }` · gateParams: existing |
| Forewarn (108) | 2 | gate | TimeLimitedEffectivenessFloorAbAttr | STAY | `tempSummonData.abilityEntryWindows.has(key)` has no atom (R-B12-16); the turn half is `time.turn-count` · gateParams: – |
| Forewarn (108) | 1 | gate | ActivateOncePerBattleEntryWindowAbAttr | REBIND | `{ id: "time.once-per-unused", scope: "wave", key: "upgrade:forewarn:two-turn-soothsayer" }` · gateParams: CHANGE the decl's existing entry to `{ param: "key", block: "time.once-per-unused", field: "key" }` and the slot `lib` to `time.once-per-unused` (decl:51, 55) |
| Toxic Boost (137) | 2 | gate | ToxicTerrainSelfPoisonOnSummonAbAttr | REBIND | `{ id: "field.terrain-unhidden", terrains: "TOXIC" }` · gateParams: – |
| Toxic Boost (137) | 3 | gate | ToxicTerrainSelfPoisonOnTerrainChangeAbAttr | REBIND | `{ id: "field.terrain-just-set", terrains: "TOXIC" }` · gateParams: – |
| Sand Song (5012) | 0 | gate | TypeConversionAbAttr | REBIND | `{ all: [ { id: "move.inherent-flag", flag: "SOUND_BASED" }, { id: "move.type", type: "NORMAL", effective: false } ] }` · gateParams: – |
| Banshee (5268) | 0 | gate | TypeConversionAbAttr | REBIND | as 5012 · gateParams: – |
| Snow Song (5328) | 0 | gate | TypeConversionAbAttr | REBIND | as 5012 · gateParams: – |
| Power Metal (5361) | 0 | gate | TypeConversionAbAttr | REBIND | as 5012 · gateParams: – |
| Grievous Spear (5959) | 0 | gate | TypeConversionAbAttr | REBIND | `{ all: [ { id: "move.inherent-flag", flag: "DRILL_BASED" }, { id: "move.type", type: "NORMAL", effective: false } ] }` · gateParams: – |
| Grim Jab (5964) | 0 | gate | TypeConversionAbAttr | REBIND | as 5959 · gateParams: – |
| Sand Song (5012) | 1 | gate | TypeConversionPowerBoostAbAttr | REBIND | `{ id: "move.inherent-flag", flag: "SOUND_BASED" }` · gateParams: – |
| Banshee (5268) | 1 | gate | TypeConversionPowerBoostAbAttr | REBIND | as 5012:1 · gateParams: – |
| Snow Song (5328) | 1 | gate | TypeConversionPowerBoostAbAttr | REBIND | as 5012:1 · gateParams: – |
| Power Metal (5361) | 1 | gate | TypeConversionPowerBoostAbAttr | REBIND | as 5012:1 · gateParams: – |
| Grievous Spear (5959) | 1 | gate | TypeConversionPowerBoostAbAttr | REBIND | `{ all: [ { id: "move.inherent-flag", flag: "DRILL_BASED" }, { id: "move.type", type: "NORMAL", effective: false } ] }` · gateParams: – |
| Grim Jab (5964) | 1 | gate | TypeConversionPowerBoostAbAttr | REBIND | as 5959:1 · gateParams: – |
| Corrupted Mind (5475) | 1 | gate | TypeFilteredEffectChanceMultiplierAbAttr | REBIND-NEEDS-PREREQ:MOVEUSER-calc.effect-chance | after prereq: `{ id: "move.type", type: "PSYCHIC", effective: true }` · gateParams: existing `{type → move.type.type}` (decl:71) |
| Evaporate (5180) | 0 | gate | TypedImmunityWithArenaTagAbAttr | REBIND | `{ id: "move.is-attack-move" }` · gateParams: – |
| Rude Awakening (5440) | 1 | gate | WakeStatBoostAbAttr | STAY | `!battleData.rudeAwakeningTriggered`: no atom reads this named battle flag (R-B12-33) · gateParams: – |
| Thermal Slide (5563) | 0 | gate | WeatherStatMultiplierAbAttr | REBIND | `{ id: "field.weather-in-effect", weathers: "SUNNY, HARSH_SUN, HAIL, SNOW", reapAndSow: false }` · gateParams: – |
| Ethereal Rush (5331) | 0 | gate | WeatherStatMultiplierAbAttr | REBIND | `{ id: "field.weather-in-effect", weathers: "FOG, EERIE_FOG", reapAndSow: false }` · gateParams: – |
| Rite Of Spring (5503) | 0 | gate | WeatherStatMultiplierAbAttr | REBIND | `{ id: "field.weather-in-effect", weathers: "SUNNY, HARSH_SUN", reapAndSow: false }` · gateParams: – |
| Smokey Maneuvers (5359) | 0 | gate | WeatherStatMultiplierAbAttr | REBIND | `{ id: "field.weather-in-effect", weathers: "FOG, EERIE_FOG", reapAndSow: false }` · gateParams: – |
| Abominable Monster (5719) | 0 | gate | WeatherStatMultiplierAbAttr | REBIND | `{ id: "field.weather-in-effect", weathers: "HAIL, SNOW", reapAndSow: false }` · gateParams: – |
| Catastrophe (5296) | 0 | gate | WeatherTypeBoostAbAttr | REBIND | `{ all: [ { id: "move.type", type: "ROCK", effective: true }, { id: "field.weather-in-effect", weathers: "HAIL, SNOW", reapAndSow: false } ] }` · gateParams: existing `{type → move.type.type}` (decl:93) |
| Catastrophe (5296) | 1 | gate | WeatherTypeBoostAbAttr | REBIND | `{ all: [ { id: "move.type", type: "ICE", effective: true }, { id: "field.weather-in-effect", weathers: "SANDSTORM", reapAndSow: false } ] }` · gateParams: existing |
| Christmas Spirit (5021) | 0 | gate | WeatherDamageReductionAbAttr | REBIND | `{ id: "field.weather-in-effect", weathers: "HAIL, SNOW", reapAndSow: false }` · gateParams: – |
| Dune Terror (5167) | 0 | gate | WeatherDamageReductionAbAttr | REBIND | `{ id: "field.weather-in-effect", weathers: "SANDSTORM", reapAndSow: false }` · gateParams: – |
| Desert Spirit (5311) | 1 | gate | WeatherGroundAirborneAbAttr | REBIND | `{ id: "field.weather-in-effect", weathers: "SANDSTORM", reapAndSow: false }` · gateParams: – |

### B13

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Final Season (5972) | 0 | gate | FinalSeasonEntryAbAttr | STAY | `VOLUNTARY_ENTRY.has(holder)` module WeakSet filled by name (R-B13-1 rejected; not `time.switched-in-this-turn`) · gateParams: – |
| Final Season (5972) | 1 | gate | FinalSeasonFogAbAttr | STAY | `FINAL_SEASON_PENDING_FOG.has(holder)` private set (R-B13-2) · gateParams: – |
| Foul Harvest (5973) | 0 | gate | FoulHarvestAbAttr | STAY | clauses `damage > 0`, `hitResult < NO_EFFECT` have atoms (`hit.dealt-damage`, `hit.landed-damage`), but clause 3 "last move record is new" is a private memory (R-B13-5); a legacy binding covers the gate as a whole · gateParams: – |
| Porous (5974) | 2 | gate | PorousChargeAbAttr | STAY | foe's last move record vs private `porousState` (R-B13-6) · gateParams: – |
| Two-Faced Unleashed (5977) | 1 | gate | TwoFacedRecoilAbAttr | STAY | `TWO_FACED_ACTIVE_TURN.get(holder) === turnKey()` private memory written by an engine hook (R-B13-22) · gateParams: – |
| Ring General (5987) | 1 | gate | RingGeneralTrapAbAttr | STAY | clause 1 = `not hp.at-most{pct 50, rounded-ratio}` and clause 3 = `not mon.has-type{other, GHOST}` exist, clause 2 `RING_ENTRY_TURN.get(holder) !== turnKey()` is private memory (R-B13-30a; not `time.switched-in-this-turn`, which skips the initial send-out) · gateParams: – |
| Setlist (5989) | 1 | gate | SetlistPowerAbAttr | STAY | `setlistNextLevel(holder, move) > 0` private state machine (R-B13-25) · gateParams: – |
| Setlist (5989) | 2 | gate | SetlistAccuracyAbAttr | STAY | same as attr 1 · gateParams: – |
| Fan Favorite (5990) | 1 | gate | FanFavoriteAccuracyAbAttr | REBIND | `{ id: "party.bench-count", cmp: "gt", n: 0 }` · gateParams: – (`maxBenched` is not a gate field; see note) |
| Center of Attention (5993) | 0 | gate | CenterSpreadReductionAbAttr | REBIND | `{ id: "move.spread" }` · gateParams: – |
| Eclipse Wing (5971) | 1 | gate | EclipseWingTurnEndAbAttr | STAY | `ECLIPSE_COUNTER_TARGET.get(holder)?.isFainted()` private memory (R-B13-35a) · gateParams: – |
| Skyhook (5978) | 0 | gate | SkyhookAbAttr | STAY | `SKYHOOK_TURN.get(holder) !== turnKey()`: near `time.once-per{turn}` but the class writes on simulated calls too; owner decision pending (R-B13-17, triage B13 Disagreement 3) · gateParams: – |
| Living Chrome (5980) | 1 | gate | LivingChromeReductionAbAttr | STAY | shape memory of this wave/turn (R-B13-50) · gateParams: – |
| Boot Hill (5985) | 0 | gate | BootHillAbAttr | REBIND | `{ id: "mon.fainted", who: "other" }` · gateParams: – |
| Reduction (5991) | 0 | gate | ReductionPowerAbAttr | STAY | `REDUCTION_ACTIVE` private memory written by `prepareReductionMove` (R-B13-48) · gateParams: – |

### B14

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Perpetual Motion (6022) | 3 | gate | PerpetualMotionProgressAbAttr | STAY | clause 2 = `move.attrs.some(ScriptedMoveMarkerAttr key "perpetual-motion")`, no atom (C1-b rejected); clause 1 is `move.damaging` · gateParams: – |
| Perpetual Motion (6022) | 4 | gate | PerpetualMotionPowerAbAttr | STAY | same marker test, no atom · gateParams: – |
| Southern Cross Punch (6016) | 0 | gate | SouthernCrossPunchAbAttr | REBIND | `{ id: "move.inherent-flag", flag: "PUNCHING_MOVE" }` · gateParams: – |
| Bitter Drill (6044) | 0 | gate | BitterDrillAbAttr | REBIND | `{ id: "move.inherent-flag", flag: "DRILL_BASED" }` · gateParams: – |
| Bitter Drill (6044) | 1 | gate | BitterDrillDamageAbAttr | REBIND | `{ all: [ { id: "move.inherent-flag", flag: "DRILL_BASED" }, { id: "tag.has", who: "other", tag: "ER_EMBEDDED" } ] }` · gateParams: – |
| Celestial Jelly (6078) | 0 | gate | CelestialJellyAbAttr | REBIND | `{ any: [ { id: "field.terrain-unhidden", terrains: "MISTY" }, { id: "field.weather-in-effect", weathers: "RAIN, HEAVY_RAIN", reapAndSow: false } ] }` · gateParams: – |
| Psionic (6063) | 0 | ctor:0 | PsionicTerrainPowerAbAttr | STAY | `getRaichuTerrainMoveMultiplier` reads `isElectrodynamicsPosition` (R-B14-5.2 rejected: one writer, reader rewrites module memory) · gateParams: – |
| Electrodynamics (6062) | 0 | ctor:0 | ElectrodynamicsTerrainPowerAbAttr | STAY | same R-B14-5.2 dependency · gateParams: – |
| Electrodynamics (6062) | 4 | ctor:1 | ElectrodynamicsGalvanizeAbAttr | REBIND | `{ all: [ { id: "move.type", type: "NORMAL", effective: false }, { id: "move.ability-can-change-type" }, { not: { all: [ { id: "mon.terastallized", who: "holder" }, { any: [ { id: "move.is-move", moveId: "TERA_BLAST" }, { all: [ { id: "move.is-move", moveId: "TERA_STARSTORM" }, { id: "mon.tera-type", who: "holder", type: "STELLAR" }, { id: "mon.species", who: "holder", species: "TERAPAGOS" } ] } ] } ] } }, { not: { any: [ { id: "mon.has-ability", who: "holder", ability: "AERILATE" }, { id: "mon.has-ability", who: "holder", ability: "PIXILATE" }, { id: "mon.has-ability", who: "holder", ability: "REFRIGERATE" } ] } } ] }` · gateParams: – |
| Electrodynamics (6062) | 5 | ctor:0 | ElectrodynamicsGalvanizePowerAbAttr | REBIND | same spec as 6062:4 · gateParams: – |
| Synchronized Current (5921) | 1 | gate | SynchronizedCurrentBothAttackPowerAbAttr | REBIND | `{ all: [ { id: "move.damaging" }, { id: "party.any-ally-active" }, { id: "party.active-ally-chose-damaging-move" } ] }` · gateParams: – |
| Synchronized Current (5921) | 2 | gate | SynchronizedCurrentHealAbAttr | REBIND-NEEDS-PREREQ:WHO-active-ally | after prereq: `{ all: [ { id: "party.any-ally-active" }, { not: { id: "time.attacked-this-turn", who: "holder" } }, { not: { id: "time.attacked-this-turn", who: "active-ally" } } ] }` · gateParams: – |
| Overloaded (5927) | 0 | gate | OverloadedPowerAbAttr | STAY | clause 1 = `mon.charge-stacks{holder, eq, 4}` (exact), clause 3 = `move.type{ELECTRIC, effective}` (exact), but clause 2 `carriesAttr("OverloadedChipAbAttr")` (ELV:78-80, `getAllActiveAbilityAttrs().some(constructor.name === …)`) has no atom; `mon.has-ability{Overloaded}` differs for a studio abilit… |
| Overloaded (5927) | 1 | ctor:0 | OverloadedPriorityAbAttr | STAY | same clause 2. Also: the closure signature is `(pokemon, move)` (ELV:297-299, ChangeMovePriorityAbAttr moveFunc) while the slot ctx is `attack` = `(user, target, move)` (decl:65, EV:1133-1138): a rebind would also need a 2-arg adapter · gateParams: – |
| Overloaded (5927) | 2 | gate | OverloadedChipAbAttr | REBIND | `{ id: "mon.charge-stacks", who: "holder", cmp: "eq", n: 4 }` · gateParams: – |
| Grit (6110) | 0 | gate | GritAttackStatAbAttr | REBIND-NEEDS-PREREQ:ADAPTER-grit-params | after prereq: `{ id: "status.has-any", who: "holder", statuses: "POISON, TOXIC, PARALYSIS, SLEEP, FREEZE, BURN" }` · gateParams: – |
| Miracle Blade (6064) | 0 | gate | MiracleBladeTypeChartAbAttr | REBIND-NEEDS-PREREQ:A26-defenderTypes | needs (1) slot `defenderTypes` + atom `matchup.defender-has-type` (BUILT-A "Skipped" A26, LIB D2), (2) params adapter (gate params `{ move, defenderTypes, user }`, no `pokemon`, same throw as Grit), (3) clause 1 switches between `move.hasFlag` (no user) and `doesFlagEffectApply` (user present): no atom for "user present"; on this dispatch only the second form is reachable [unverified: FPM fire() c… |

### B15

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Crosscut (5908) | 0 | gate | CrosscutSecondStrikeAbAttr | REBIND | `{ all: [ { not: { id: "move.multi-hit" } }, { id: "move.damaging" }, { any: [ { id: "move.inherent-flag", flag: "SLICING_MOVE" }, { id: "move.inherent-flag", flag: "PULSE_MOVE" } ] } ] }` |
| Crosscut (5908) | 1 | gate | CrosscutPowerAbAttr | REBIND | `{ all: [ { id: "move.damaging" }, { any: [ { id: "move.inherent-flag", flag: "SLICING_MOVE" }, { id: "move.inherent-flag", flag: "PULSE_MOVE" } ] } ] }` |
| Pressure Vessel (5914) | 0 | gate | PressureVesselAbAttr | REBIND | `{ id: "stat.is", stats: "DEF, SPDEF" }` |
| Rain Pump (5915) | 0 | gate | RainPumpAbAttr | REBIND | `{ id: "field.weather-in-effect", weathers: "RAIN, HEAVY_RAIN", reapAndSow: false }` |
| Relativity (5911) | 1 | ctor:0 (defend) | RelativityDefenseReductionAbAttr | REBIND | `{ id: "time.acted-before", order: "other-first" }` |
| Relativity (5911) | 0 | gate (params `{source, target}`) | RelativityAbAttr | REBIND-NEEDS-PREREQ:relativity-offense-params | would be `{ id: "time.acted-before", order: "holder-first" }` |
| Rendezvous (5919) | 0 | gate | RendezvousAbAttr | STAY | turn attack ledger `allyHitTargetThisTurn(partner, target)`: no atom; R-B15-37 Rejected (link memory private) |

### B16

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Stellarize (6053) | 2 | ctor:0 (attack) | StellarizePowerAbAttr | REBIND | `{ all: [ { id: "move.type", type: "NORMAL", effective: false }, { any: [ { id: "mon.terastallized", who: "other" }, { id: "mon.mega-evolved", who: "other" }, { id: "mon.gigantamax-form", who: "other" } ] } ] }` |
| Bejeweled (6111) | 4 | ctor:0 (attack) | StellarizePowerAbAttr | REBIND | same spec as 6053:2 |
| Defeatist (129) | 0 | gate | ErDefeatistStatMultiplierAbAttr | REBIND | `{ id: "hp.at-most", who: "holder", pct: 33, rounding: "rounded-ratio" }` · gateParams: rename the existing entry to `{ param: "hpPercent", block: "hp.at-most", field: "pct" }` (today it names the non-existent `hp.ratio-at-most`) |
| Defeatist (129) | 1 | gate | ErDefeatistStatMultiplierAbAttr | REBIND | same spec as 129:0 · gateParams: same gateParams fix (one decl) |
| Contaminated (6050) | 0 | ctor:1 (holder) | ContaminatedHitMultiplierAbAttr | STAY | `getField(true).some(poisoned or toxic)` over both sides; no field-wide status atom (`status.has*` read holder/other/ally only); R-B16-12 Rejected |
| Hydromancy (6005) | 0 | gate | HydromancyEffectChanceAbAttr | STAY | `move.attrs.some(constructor.name === "ErDrenchAttr")`; no atom reads move parts by class; R-B16-16 Rejected |
| Electromancy (6037) | 0 | gate | ElectromancyEffectChanceAbAttr | REBIND | `{ id: "move.inflicts-status", status: "PARALYSIS" }` · gateParams: rename `{ param: "status", block: "move.can-inflict-status", field: "status" }` to `{ param: "status", block: "move.inflicts-status", field: "status" }` (LIBRARY-DECISIONS 5 Aliases) |
| Eulogy (6046) | 0 | gate | EulogyAbAttr | REBIND | `{ not: { id: "time.marker-set", who: "holder", scope: "battle", key: "eulogy:spent", match: "exact" } }` |
| Jackpot (6114) | 1 | gate | JackpotBattleBuffAbAttr | STAY | per-side memory `currentBattle.erJackpotSides.has(isPlayer())`; R-B16-18 Rejected (single user) |

### B17

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Metallosis (6049) | 1 | gate | MetallosisPoisonAbAttr | REBIND | `{ all: [ { id: "move.damaging" }, { id: "hit.critical", who: "other" } ] }` |
| Lingering Musk (6084) | 3 | gate | LingeringMuskPostTurnAbAttr | STAY | marker is `tempSummonData.lingeringMuskFaint` (BRM:393 write, :408 read); time.marker-set reads only erAbilityProvenance (README caution, triage B17 R3) |
| Oracle (6047) | 1 | gate (read inside apply) | OracleEntryAbAttr | REBIND | `{ not: { id: "time.marker-set", who: "holder", scope: "battle", key: "oracle:first-entry", match: "exact" } }` |
| Oracle (6047) | 2 | gate (read inside apply) | OracleGuardTickAbAttr | REBIND | `{ id: "time.marker-set", who: "holder", scope: "switch-in", key: "oracle:guard:", match: "prefix" }` |
| Penta-Punch (6015) | 1 | gate | PentaPunchFuryPowerAbAttr | REBIND | `{ id: "move.is-move", moveId: "FIVE_STAR_FURY" }` |
| Perpetual Motion (6022) | 0 | gate | PerpetualMotionTriggerAbAttr | STAY | third clause "the move carries ScriptedMoveMarkerAttr key perpetual-motion" (FPM:1013-1019) has no atom (R13 Rejected); first two clauses would be move.damaging + hit.landed-damage |
| Perpetual Motion (6022) | 2 | gate (read inside apply) | PerpetualMotionResolutionAbAttr | REBIND | `{ id: "time.last-move", who: "holder", moveId: "ROLLOUT" }` |
| Push Kick (6088) | 0 | gate | PushKickAbAttr | STAY | private `PUSH_KICK_TURN` WeakMap (BRM:241), R25 Rejected |
| Sleeping In (6056) | 0 | gate | SleepingInAccuracyAbAttr | STAY | `isSleepInducingMove(move)` (FPM:1418-1420), R27 Rejected |
| Somniloquy (6058) | 0 | gate | SomniloquyPostTurnAbAttr | STAY | marker key contains the turn number `somniloquy:${turn}` (FPM:1453-1458); R23 half 2 Rejected. (`turn > 0 && turn % N === 0` alone would be time.turn-count-multiple.) |
| Splash Damage (6025) | 0 | gate | SplashDamageAbAttr | STAY | "the foe has a standing neighbour" (FPM:966) has no atom, R29 Rejected (the rest: move.damaging, any[move.aimed-at x3] per R28, time.marker-set turn "splash-damage:guard") |
| Two-Chambered (6086) | 2 | gate | SplashDamageAbAttr | STAY | same as 6025:0 |
| Starcrossed (6017) | 0 | gate | StarHitMultiplierAbAttr | STAY | isStarMove half 2 (AstralProjectStarMarkerAbAttr on the user, FPM:160-164) Rejected (R31); half 1 = move.inherent-flag LUNAR_MOVE, the multi-strike clause = A13 |
| Starcrossed (6017) | 1 | gate | StarHitPowerAbAttr | STAY | same isStarMove half 2 |

### B18

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Aroma Veil (165) | 1 | gate | IgnoreOptionalMoveEffectsAbAttr | STAY | `0 < chance.value < 100`: no `effectChance` frame slot and no `move.effect-chance-between` atom (BUILT-A "Skipped" A27, D3) |
| Aroma Veil (165) | 2 | gate | UserFieldIgnoreOptionalMoveEffectsAbAttr | STAY | same |
| Flower Gift (122) | 3 | gate | HigherStatMultiplierAbAttr | REBIND | `{ id: "stat.is-highest", stats: "Attack, Sp. Atk" }` · gateParams: add `{ param: "candidates", block: "stat.is-highest", field: "stats" }` and set `candidates.gateIndependent` to false (HigherStatMultiplierAbAttr.decl.ts:57) |
| Flower Gift (122) | 4 | gate | HigherStatMultiplierAbAttr | REBIND | `{ id: "stat.is-highest", stats: "Defense, Sp. Def" }` · gateParams: same decl entry |
| Flower Gift (122) | 5 | gate | AllyHigherStatMultiplierAbAttr | REBIND-NEEDS-PREREQ:stat.is-highest-who | would be `{ id: "stat.is-highest", who: "other", stats: "Attack, Sp. Atk" }` · gateParams: same entry on AllyHigherStatMultiplierAbAttr.decl.ts |
| Flower Gift (122) | 6 | gate | AllyHigherStatMultiplierAbAttr | REBIND-NEEDS-PREREQ:stat.is-highest-who | would be `{ id: "stat.is-highest", who: "other", stats: "Defense, Sp. Def" }` · gateParams: same |

### precedents

| ability (id) | attr | slot | class | verdict | spec (REBIND) or prerequisite / reason |
|---|---|---|---|---|---|
| Sugar Rush (5356) | 2 | ctor:0 (defend) | ReceivedMoveDamageMultiplierAbAttr | STAY | `holderHasUpcycle(holder) \|\| isErFoodPokemon(attacker)`: no atom for ER food / upcycle state |
| Madness Enhancement (5518) | 0 | ctor:0 (defend) | ReceivedMoveDamageMultiplierAbAttr | REBIND | `{ any: [ { id: "tag.has", who: "holder", tag: "ER_ENRAGE" }, { id: "field.weather-fog" } ] }` |
| Oracle (6047) | 3 | ctor:0 (defend) | ReceivedMoveDamageMultiplierAbAttr | REBIND | `{ id: "time.marker-set", who: "holder", scope: "switch-in", key: "oracle:guard:", match: "prefix" }` |
