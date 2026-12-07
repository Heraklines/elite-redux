/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B03 Unpack proofs: one battle twin per gates.json row (harness/unpack-twin.ts). A row key is listed in its
// declaration's `unpackRows` only because the line here passes. Every row here is blocked by the dump only by the
// honesty check (the class's feasibility lines are worded differently from the block's); each scenario below puts the
// battle in the state one of those lines is about.
//
// The entry template runs the entry effects before any setup, so a state the class must meet on entry is set up first
// and then the holder switches out and back in (its teammate carries the same ability, so it enters too).
//   - announcements (PostSummonMessage, PostSummonUnnamedMessage): the entry and a re-entry;
//   - stat stages on me: the entry, a re-entry, and a Baton Pass of +6 stages (the stat at its limit);
//   - stat stages on the foes with the Intimidate rules: the entry, foes whose ability is immune (Inner Focus), reacts
//     (Guard Dog) or blocks drops (Clear Body), a foe behind a Substitute and a foe whose stats are already at -6 (both
//     by re-entry);
//   - remove field effects: nothing to remove, screens on both sides, hazards on my side and Toxic Spikes on the foe's.
// No battle here has two Pokemon per side: the shared harness starts every run at wave 1, which the game always makes a
// single battle, whatever `battleStyle` asks (the "doubles-ally" template runs as a single battle). So:
//   - Screen Cleaner (251:0) has no proof: its list names ER_SMOKESCREEN, which effect.remove-arena-tags does not accept
//     under that name (the rule would not compile), so its row stays closed until the library takes the class's tag name;
//   - the ally heal rows (Hospitality 301:0, Butter Up 5389:0, Food Lovers 5595:0) have no proof: without an ally the
//     class never acts, so the twin proves nothing; they stay closed until the harness can run a double battle.
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { scaleTimeout } from "#test/constants";
import {
  celebrate,
  type ScenarioContext,
  type ScenarioSpec,
  TEMPLATES,
} from "#test/tests/elite-redux/decomp/harness/scenarios";
import {
  expectUnpackRowMatchesClass,
  type UnpackTwinOptions,
} from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

/** The holder switches out and back in after `setup`, so its entry effect meets the state `setup` made. */
function reentry(id: string, label: string, setup?: (ctx: ScenarioContext) => void): ScenarioSpec {
  return {
    ...TEMPLATES.entry,
    id: `unpack-reentry-${id}`,
    label: `The holder switches out and back in: ${label}`,
    party: [SpeciesId.MAGIKARP],
    foeMoves: [MoveId.CELEBRATE],
    ...(setup === undefined ? {} : { setup }),
    turns: [{ switchTo: 1 }, { switchTo: 1 }, celebrate()],
  };
}

const PLAIN_REENTRY = reentry("plain", "nothing else happens");

const BATON_PASS_AT_LIMIT: ScenarioSpec = {
  ...TEMPLATES.entry,
  id: "unpack-baton-pass-limit",
  label: "The holder at +6 Attack, Defense, Sp. Def and Speed Baton Passes to a teammate with the same ability",
  party: [SpeciesId.MAGIKARP],
  holderMoves: [MoveId.BATON_PASS, MoveId.CELEBRATE],
  foeMoves: [MoveId.CELEBRATE],
  setup: ({ holder }) => {
    for (const stat of [Stat.ATK, Stat.DEF, Stat.SPDEF, Stat.SPD] as const) {
      holder.setStatStage(stat, 6);
    }
  },
  turns: [{ move: MoveId.BATON_PASS, afterSelect: ({ game }) => game.doSelectPartyPokemon(1) }, celebrate()],
};

const MESSAGE: UnpackTwinOptions = { scenarios: [{ template: PLAIN_REENTRY }] };

const SELF_STAGES: UnpackTwinOptions = {
  scenarios: [{ template: PLAIN_REENTRY }, { template: BATON_PASS_AT_LIMIT }],
};

const FOE_STAGES: UnpackTwinOptions = {
  scenarios: [
    { template: PLAIN_REENTRY },
    { axes: { foeAbility: "INNER_FOCUS" } },
    { axes: { foeAbility: "GUARD_DOG" } },
    { axes: { foeAbility: "CLEAR_BODY" } },
    {
      template: reentry("foe-substitute", "the foe is behind a Substitute", ({ foe }) => {
        foe.addTag(BattlerTagType.SUBSTITUTE, 0, MoveId.SUBSTITUTE, foe.id);
      }),
    },
    {
      template: reentry("foe-at-limit", "every stat of the foe is at -6", ({ foe }) => {
        for (const stat of [Stat.ATK, Stat.DEF, Stat.SPATK, Stat.SPDEF, Stat.SPD] as const) {
          foe.setStatStage(stat, -6);
        }
      }),
    },
  ],
};

const SCREENS_BOTH_SIDES = reentry(
  "screens",
  "Reflect and Aurora Veil on the foe's side, Light Screen on mine",
  ({ game, foe }) => {
    const { arena } = game.scene;
    arena.addTag(ArenaTagType.REFLECT, 8, undefined, foe.id, ArenaTagSide.ENEMY, true);
    arena.addTag(ArenaTagType.AURORA_VEIL, 8, undefined, foe.id, ArenaTagSide.ENEMY, true);
    arena.addTag(ArenaTagType.LIGHT_SCREEN, 8, undefined, foe.id, ArenaTagSide.PLAYER, true);
  },
);
const HAZARDS = reentry(
  "hazards",
  "Spikes and Stealth Rock on my side, Toxic Spikes on the foe's",
  ({ game, foe, holder }) => {
    const { arena } = game.scene;
    arena.addTag(ArenaTagType.SPIKES, 0, undefined, foe.id, ArenaTagSide.PLAYER, true);
    arena.addTag(ArenaTagType.STEALTH_ROCK, 0, undefined, foe.id, ArenaTagSide.PLAYER, true);
    arena.addTag(ArenaTagType.TOXIC_SPIKES, 0, undefined, holder.id, ArenaTagSide.ENEMY, true);
  },
);
const FIELD_EFFECTS: UnpackTwinOptions = {
  scenarios: [{ template: PLAIN_REENTRY }, { template: SCREENS_BOTH_SIDES }, { template: HAZARDS }],
};

describe("B03 Unpack rows equal their class in battle", () => {
  describe("PostSummonMessageAbAttr (effect.message, built-in announcement)", () => {
    it("46:1", async () => await expectUnpackRowMatchesClass("46:1", MESSAGE), TWIN_TIMEOUT);
    it("104:0", async () => await expectUnpackRowMatchesClass("104:0", MESSAGE), TWIN_TIMEOUT);
    it("163:0", async () => await expectUnpackRowMatchesClass("163:0", MESSAGE), TWIN_TIMEOUT);
    it("164:0", async () => await expectUnpackRowMatchesClass("164:0", MESSAGE), TWIN_TIMEOUT);
    it("186:0", async () => await expectUnpackRowMatchesClass("186:0", MESSAGE), TWIN_TIMEOUT);
    it("187:0", async () => await expectUnpackRowMatchesClass("187:0", MESSAGE), TWIN_TIMEOUT);
    it("266:0", async () => await expectUnpackRowMatchesClass("266:0", MESSAGE), TWIN_TIMEOUT);
    it("267:0", async () => await expectUnpackRowMatchesClass("267:0", MESSAGE), TWIN_TIMEOUT);
    it("284:1", async () => await expectUnpackRowMatchesClass("284:1", MESSAGE), TWIN_TIMEOUT);
    it("285:2", async () => await expectUnpackRowMatchesClass("285:2", MESSAGE), TWIN_TIMEOUT);
    it("286:1", async () => await expectUnpackRowMatchesClass("286:1", MESSAGE), TWIN_TIMEOUT);
    it("287:2", async () => await expectUnpackRowMatchesClass("287:2", MESSAGE), TWIN_TIMEOUT);
    it("5392:3", async () => await expectUnpackRowMatchesClass("5392:3", MESSAGE), TWIN_TIMEOUT);
    it("5397:2", async () => await expectUnpackRowMatchesClass("5397:2", MESSAGE), TWIN_TIMEOUT);
    it("5935:0", async () => await expectUnpackRowMatchesClass("5935:0", MESSAGE), TWIN_TIMEOUT);
    it("6023:2", async () => await expectUnpackRowMatchesClass("6023:2", MESSAGE), TWIN_TIMEOUT);
    it("20001:0", async () => await expectUnpackRowMatchesClass("20001:0", MESSAGE), TWIN_TIMEOUT);
    it("20013:0", async () => await expectUnpackRowMatchesClass("20013:0", MESSAGE), TWIN_TIMEOUT);
  });

  describe("PostSummonUnnamedMessageAbAttr (effect.message, text)", () => {
    it("76:1", async () => await expectUnpackRowMatchesClass("76:1", MESSAGE), TWIN_TIMEOUT);
  });

  describe("PostSummonStatStageChangeAbAttr (effect.stat-stages)", () => {
    it("234:0", async () => await expectUnpackRowMatchesClass("234:0", SELF_STAGES), TWIN_TIMEOUT);
    it("235:0", async () => await expectUnpackRowMatchesClass("235:0", SELF_STAGES), TWIN_TIMEOUT);
    it("303:0", async () => await expectUnpackRowMatchesClass("303:0", SELF_STAGES), TWIN_TIMEOUT);
    it("304:0", async () => await expectUnpackRowMatchesClass("304:0", SELF_STAGES), TWIN_TIMEOUT);
    it("305:0", async () => await expectUnpackRowMatchesClass("305:0", SELF_STAGES), TWIN_TIMEOUT);
    it("306:0", async () => await expectUnpackRowMatchesClass("306:0", SELF_STAGES), TWIN_TIMEOUT);
    it("5256:0", async () => await expectUnpackRowMatchesClass("5256:0", SELF_STAGES), TWIN_TIMEOUT);
    it("5257:0", async () => await expectUnpackRowMatchesClass("5257:0", SELF_STAGES), TWIN_TIMEOUT);
    it("5144:0", async () => await expectUnpackRowMatchesClass("5144:0", FOE_STAGES), TWIN_TIMEOUT);
    it("5227:0", async () => await expectUnpackRowMatchesClass("5227:0", FOE_STAGES), TWIN_TIMEOUT);
    it("5467:0", async () => await expectUnpackRowMatchesClass("5467:0", FOE_STAGES), TWIN_TIMEOUT);
    it("5670:0", async () => await expectUnpackRowMatchesClass("5670:0", FOE_STAGES), TWIN_TIMEOUT);
    it("5381:1", async () => await expectUnpackRowMatchesClass("5381:1", FOE_STAGES), TWIN_TIMEOUT);
  });

  describe("PostSummonRemoveArenaTagAbAttr (effect.remove-arena-tags)", () => {
    it("53:1", async () => await expectUnpackRowMatchesClass("53:1", FIELD_EFFECTS), TWIN_TIMEOUT);
    it("5320:2", async () => await expectUnpackRowMatchesClass("5320:2", FIELD_EFFECTS), TWIN_TIMEOUT);
  });
});
