/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Unpack proofs of the ReceivedMoveDamageMultiplierAbAttr rows that the automatic check of gates.json opened (the honesty
// check trusts the declared effect; these battle twins prove it, harness/unpack-twin.ts). Each key is listed in the
// declaration's `unpackRows` only because its line here passes.
//
// Madness Enhancement 5518:0 (halved while I am enraged or in fog): hits without fog or rage (no change), sure-hit moves in
// fog and in eerie fog (vanilla fog lowers accuracy, so Swift and Aerial Ace are used there), a hit while the holder carries
// the rage tag outside fog, and a critical hit in fog.
// Oracle 6047:3 (halved while the guard its entry starts is running, 3 turns): a level 100 enemy hits the holder on five
// turns (the guard runs out after three), and the holder leaves and comes back (switching out clears the guard; the entry
// guard is once per battle).
import { BattlerTagType } from "#enums/battler-tag-type";
import { SpeciesId } from "#enums/species-id";
import { scaleTimeout } from "#test/constants";
import { celebrate, type ScenarioSpec, TEMPLATES } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

const ENRAGED: ScenarioSpec = {
  ...TEMPLATES["foe-hits-holder"],
  id: "unpack-holder-enraged",
  label: "The enemy attacks an enraged holder on two turns (no fog)",
  setup: ({ holder }) => {
    holder.addTag(BattlerTagType.ER_ENRAGE);
  },
};

const FIVE_HITS: ScenarioSpec = {
  ...TEMPLATES["foe-hits-holder"],
  id: "unpack-five-hits",
  label: "The enemy attacks the holder on five turns",
  turns: [celebrate(), celebrate(), celebrate(), celebrate(), celebrate()],
};

const LEAVE_AND_RETURN: ScenarioSpec = {
  ...TEMPLATES["foe-hits-holder"],
  id: "unpack-leave-and-return",
  label: "The enemy attacks while the holder switches out, comes back and sits through two turns",
  party: [SpeciesId.SHUCKLE],
  turns: [{ switchTo: 1 }, { switchTo: 1 }, celebrate(), celebrate()],
};

describe("precedents Unpack rows equal their class in battle (ReceivedMoveDamageMultiplierAbAttr)", () => {
  it(
    "5518:0",
    async () =>
      await expectUnpackRowMatchesClass("5518:0", {
        scenarios: [
          { axes: { foeMove: "TACKLE", foeLevel: 100 } },
          { axes: { foeMove: "SURF", foeLevel: 100 } },
          { axes: { foeMove: "SWIFT", foeLevel: 100, weather: "FOG" } },
          { axes: { foeMove: "AERIAL_ACE", foeLevel: 100, weather: "FOG" } },
          { axes: { foeMove: "SWIFT", foeLevel: 100, weather: "EERIE_FOG" } },
          { template: ENRAGED, axes: { foeMove: "TACKLE", foeLevel: 100 } },
          { template: TEMPLATES["foe-crits-holder"], axes: { foeMove: "AERIAL_ACE", foeLevel: 100, weather: "FOG" } },
        ],
      }),
    TWIN_TIMEOUT,
  );

  it(
    "6047:3",
    async () =>
      await expectUnpackRowMatchesClass("6047:3", {
        scenarios: [
          { template: FIVE_HITS, axes: { foeMove: "TACKLE", foeLevel: 100 } },
          { template: FIVE_HITS, axes: { foeMove: "SURF", foeLevel: 100 } },
          { template: LEAVE_AND_RETURN, axes: { foeMove: "TACKLE", foeLevel: 100 } },
          { template: TEMPLATES["foe-crits-holder"], axes: { foeMove: "TACKLE", foeLevel: 100 } },
        ],
      }),
    TWIN_TIMEOUT,
  );
});
