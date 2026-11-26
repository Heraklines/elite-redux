/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B01 Unpack proofs: one battle twin per gates.json row (harness/unpack-twin.ts). A row key is listed in its
// declaration's `unpackRows` only because the line here passes. Every row here is blocked by the dump only by the
// honesty check: the class's feasibility lines are worded differently from the block's, and the after-hit trigger adds
// "the hit dealt damage and connected", which the classes do not check themselves.
//
// The scenarios put the battle where those differences would show:
//   - a status move that makes contact (a Manifest foe's Growl): the hit "connects" with no damage, so a contact rule
//     would fire in the class and not in the unpacked rule;
//   - a non-contact move made contact by Manifest, a multi-hit move, and the stat already at its limit (+6 or -6);
//   - No Turning Back: the declared HP probes around the half line, a critical hit and a multi-hit move across the
//     line, and the line crossed while the holder already carries NO_RETREAT (the class's one-time guard).
// Anger Shell (271:0, 271:1) has no proof: the ability carries a condition of its own, which the dump refuses before
// the honesty check.
import { BattlerTagType } from "#enums/battler-tag-type";
import { type ScenarioSpec, TEMPLATES } from "#test/tests/elite-redux/decomp/harness/scenarios";
import {
  expectUnpackRowMatchesClass,
  type UnpackScenario,
  type UnpackTwinOptions,
} from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = 1_200_000;

/** ER Manifest (6068): every move of its holder makes contact (ManifestContactAbAttr). */
const MANIFEST = 6068;

const COMMON: readonly UnpackScenario[] = [
  { axes: { foeAbility: MANIFEST, foeMove: "GROWL" } },
  { axes: { foeAbility: MANIFEST, foeMove: "WATER_GUN" } },
  { axes: { foeMove: "DOUBLE_SLAP" } },
];

/** The declared moves plus the common states, and the move the row reacts to with its stat already at `stage`. */
function selfStage(stage: string, move: string): UnpackTwinOptions {
  return { scenarios: [...COMMON, { axes: { stage, foeMove: move } }] };
}

const NO_RETREAT_ALREADY: ScenarioSpec = {
  ...TEMPLATES["foe-hits-holder"],
  id: "unpack-no-retreat-already",
  label: "The enemy attacks a holder that already carries No Retreat, across the half HP line",
  setup: ({ holder }) => {
    holder.addTag(BattlerTagType.NO_RETREAT, 0, undefined, holder.id);
  },
};

const HALF_LINE: UnpackTwinOptions = {
  scenarios: [
    { axes: { hp: "50%+1", foeMove: "DOUBLE_SLAP" } },
    { template: TEMPLATES["foe-crits-holder"], axes: { hp: "50%+1" } },
    { template: NO_RETREAT_ALREADY, axes: { hp: "50%" } },
    { axes: { hp: "50%", foeAbility: MANIFEST, foeMove: "GROWL" } },
  ],
};

describe("B01 Unpack rows equal their class in battle", () => {
  describe("PostDefendStatStageChangeAbAttr, selfTarget (effect.stat-stages on me)", () => {
    it("133:0", async () => await expectUnpackRowMatchesClass("133:0", selfStage("DEF:-6", "TACKLE")), TWIN_TIMEOUT);
    it("133:1", async () => await expectUnpackRowMatchesClass("133:1", selfStage("SPD:+6", "TACKLE")), TWIN_TIMEOUT);
    it("155:0", async () => await expectUnpackRowMatchesClass("155:0", selfStage("SPD:+6", "BITE")), TWIN_TIMEOUT);
    it("192:0", async () => await expectUnpackRowMatchesClass("192:0", selfStage("DEF:+6", "TACKLE")), TWIN_TIMEOUT);
    it("195:0", async () => await expectUnpackRowMatchesClass("195:0", selfStage("DEF:+6", "WATER_GUN")), TWIN_TIMEOUT);
    it("243:0", async () => await expectUnpackRowMatchesClass("243:0", selfStage("SPD:+6", "EMBER")), TWIN_TIMEOUT);
    it("270:0", async () => await expectUnpackRowMatchesClass("270:0", selfStage("ATK:+6", "EMBER")), TWIN_TIMEOUT);
    it("5257:2", async () => await expectUnpackRowMatchesClass("5257:2", selfStage("DEF:+6", "TACKLE")), TWIN_TIMEOUT);
    it("5602:2", async () => await expectUnpackRowMatchesClass("5602:2", selfStage("DEF:+6", "TACKLE")), TWIN_TIMEOUT);
    it("5711:0", async () => await expectUnpackRowMatchesClass("5711:0", selfStage("ATK:+6", "EMBER")), TWIN_TIMEOUT);
    it("6002:0", async () => await expectUnpackRowMatchesClass("6002:0", selfStage("DEF:+6", "TACKLE")), TWIN_TIMEOUT);
  });

  describe("PostDefendHpGatedStatStageChangeAbAttr (effect.stat-stages on me)", () => {
    it("5372:0", async () => await expectUnpackRowMatchesClass("5372:0", HALF_LINE), TWIN_TIMEOUT);
  });
});
