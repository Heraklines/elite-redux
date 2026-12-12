/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Elite Redux — Wispywaspy "Hivemind" form change (Locust Swarm, ability 884).
//
// ER's Locust Swarm (er id 884 -> ErAbilityId.LOCUST_SWARM): "Changes into
// Hivemind form until 1/4 HP or less" - Wishiwashi-style School. The holder is in
// Hivemind ABOVE 1/4 HP and reverts to base only once it drops to 1/4 or below.
// The HpThresholdFormChangeAbAttr (archetype-dispatcher case 884, formAboveThreshold
// :true) fires on being hit:
//   - ABOVE 1/4 HP and not yet Hivemind -> transform into "hivemind"
//   - dropped to <= 1/4 HP while Hivemind -> revert to the base form
// This requires the "hivemind" FORM injected on base Wispywaspy (pkrg 10065)
// plus the `<base> -> hivemind` / `hivemind -> ""` form-change edges, which
// init-elite-redux-er-custom-form-changes.ts registers.
// =============================================================================

import { allAbilities, allSpecies } from "#data/data-lists";
import { pokemonFormChanges, type SpeciesFormChange } from "#data/pokemon-forms";
import { AbilityId } from "#enums/ability-id";
import { ErAbilityId } from "#enums/er-ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

/** Pokerogue species id of base Wispywaspy (ER id 1093). ER customs aren't in
 * the SpeciesId enum, so this is a numeric id widened to the enum type. */
const WISPYWASPY_ID = 10065 as SpeciesId;

describe("ER - Wispywaspy Hivemind form change (Locust Swarm)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .criticalHits(false)
      .ability(ErAbilityId.LOCUST_SWARM as unknown as AbilityId)
      .startingLevel(60)
      // Huge-HP enemy at a low level so (a) the player's turn doesn't KO it
      // before it can act and (b) its damaging hit is small enough that the
      // holder survives it at ~1/4 HP — the Hivemind transform is a PostDefend
      // trigger (fires only on a hit that LANDS). Water Gun is chosen because
      // Wispywaspy (Bug/Ghost) is immune to Normal damage and has a stat-drop-
      // blocking innate (so status moves like Growl don't land either).
      .enemyLevel(8)
      .enemySpecies(SpeciesId.BLISSEY)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.WATER_GUN);
  });

  it("injects the hivemind form + transform/revert edges on base Wispywaspy", () => {
    const wispy = allSpecies.find(s => s.speciesId === WISPYWASPY_ID);
    expect(wispy, "base Wispywaspy should be registered").toBeDefined();
    expect(
      wispy?.forms.map(f => f.formKey),
      "Wispywaspy should have a base + hivemind form",
    ).toEqual(expect.arrayContaining(["", "hivemind"]));

    const fcs = pokemonFormChanges[WISPYWASPY_ID] as SpeciesFormChange[] | undefined;
    expect(fcs, "Wispywaspy should have form changes registered").toBeDefined();
    const into = (fcs as SpeciesFormChange[]).find(fc => fc.preFormKey === "" && fc.formKey === "hivemind");
    expect(into, "Wispywaspy should have a base -> hivemind edge").toBeDefined();
    const out = (fcs as SpeciesFormChange[]).find(fc => fc.preFormKey === "hivemind" && fc.formKey === "");
    expect(out, "Wispywaspy should have a hivemind -> base revert edge").toBeDefined();
  });

  it("schools into Hivemind on entry while ABOVE 1/4 HP, reverts at/below 1/4, re-schools on hit after healing, and reverts on faint", async () => {
    await game.classicMode.startBattle(WISPYWASPY_ID);

    const wispy = game.field.getPlayerPokemon();
    // Discord 2.7: Locust Swarm is Wishiwashi-style Schooling — transforms into
    // Hivemind immediately on entry (PostSummon) while above 1/4 HP.
    expect(wispy.getFormKey()).toBe("hivemind");

    // Drop BELOW 1/4 HP: the next landed hit reverts it to base form.
    wispy.hp = Math.max(1, Math.floor(wispy.getMaxHp() * 0.25) - 1);
    game.move.use(MoveId.LICK);
    await game.toEndOfTurn();
    expect(wispy.getFormKey()).toBe("");

    // Heal back ABOVE 1/4 HP: a landed hit (PostDefend path) schools it back into Hivemind.
    wispy.hp = wispy.getMaxHp();
    game.move.use(MoveId.LICK);
    await game.toEndOfTurn();
    expect(wispy.getFormKey()).toBe("hivemind");

    // Fainting reverts out of Hivemind so a fainted Wispywaspy does not stay in Hivemind in the party.
    wispy.hp = 1;
    game.move.use(MoveId.LICK);
    await game.phaseInterceptor.to("GameOverPhase");
    expect(wispy.isFainted()).toBe(true);
    expect(wispy.getFormKey()).toBe("");
  });

  it("reverts out of Hivemind on PostBattleInit (matching Schooling / Revelation)", async () => {
    await game.classicMode.startBattle(WISPYWASPY_ID);

    const wispy = game.field.getPlayerPokemon();
    expect(wispy.getFormKey()).toBe("hivemind");

    const { applyAbAttrs } = await import("#abilities/apply-ab-attrs");
    applyAbAttrs("PostBattleInitAbAttr", { pokemon: wispy });
    game.move.use(MoveId.LICK);
    await game.phaseInterceptor.to("QuietFormChangePhase");
    expect(wispy.getFormKey()).toBe("");
  });

  it("re-schools into Hivemind at turn end after healing above 1/4 HP without being hit", async () => {
    game.override.enemyMoveset([MoveId.CELEBRATE]);
    await game.classicMode.startBattle(WISPYWASPY_ID);

    const wispy = game.field.getPlayerPokemon();
    expect(wispy.getFormKey()).toBe("hivemind");

    // Drop below 1/4 HP and end turn (no enemy damage) -> TurnEnd reverts to base before next turn
    wispy.hp = Math.max(1, Math.floor(wispy.getMaxHp() * 0.25) - 1);
    game.move.use(MoveId.LICK);
    await game.toNextTurn();
    expect(wispy.getFormKey()).toBe("");

    // Heal back above 1/4 HP without taking a hit -> TurnEnd re-schools into Hivemind before next turn
    wispy.hp = wispy.getMaxHp();
    game.move.use(MoveId.LICK);
    await game.toNextTurn();
    expect(wispy.getFormKey()).toBe("hivemind");
  });

  it("Locust Swarm drives its form change even from a locked innate slot (not candy-gated)", async () => {
    await game.classicMode.startBattle(WISPYWASPY_ID);
    const wispy = game.field.getPlayerPokemon();
    const locustSwarm = allAbilities[ErAbilityId.LOCUST_SWARM as unknown as AbilityId];
    expect(
      (wispy as unknown as { abilityDrivesFormChange(a: unknown): boolean }).abilityDrivesFormChange(locustSwarm),
    ).toBe(true);
  });
});
