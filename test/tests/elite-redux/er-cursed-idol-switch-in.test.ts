/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { modifierTypes } from "#data/data-lists";
import { resetErRelicBattleState } from "#data/elite-redux/er-relic-battle-state";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Cursed Idol relic (Discord 2.10, A4)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    resetErRelicBattleState();
    game = new GameManager(phaserGame);
  });

  afterEach(() => {
    resetErRelicBattleState();
  });

  it("never procs on battle-start send-outs in doubles, then gives free Sub on 1st real switch-in and halves HP on 2nd", async () => {
    game.override
      .battleStyle("double")
      .startingLevel(20)
      .enemyLevel(5)
      .enemySpecies(SpeciesId.MAGIKARP)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    // Give Cursed Idol before the battle starts so wave-1 initial send-outs see it
    game.scene.addModifier(modifierTypes.ER_RELIC_CURSED_IDOL().newModifier()!, true, false, false, true);

    await game.classicMode.startBattle(
      SpeciesId.BULBASAUR,
      SpeciesId.SQUIRTLE,
      SpeciesId.CHARMANDER,
      SpeciesId.PIKACHU,
    );

    const [lead0, lead1] = game.scene.getPlayerField();
    expect(lead0).toBeDefined();
    expect(lead1).toBeDefined();

    // Neither battle-start lead should receive Substitute OR the 50% HP drain.
    expect(lead0.getTag(BattlerTagType.SUBSTITUTE)).toBeUndefined();
    expect(lead1.getTag(BattlerTagType.SUBSTITUTE)).toBeUndefined();
    expect(lead0.hp).toBe(lead0.getMaxHp());
    expect(lead1.hp).toBe(lead1.getMaxHp());

    // Turn 1: switch slot 0 -> party index 2 (Charmander) and slot 1 -> party index 3 (Pikachu).
    game.doSwitchPokemon(2);
    game.doSwitchPokemon(3);
    await game.toNextTurn();

    const [switched0, switched1] = game.scene.getPlayerField();
    // 1st real switch-in gets free Substitute at full HP; 2nd real switch-in gets HP halved.
    const subCount = [switched0, switched1].filter(p => p.getTag(BattlerTagType.SUBSTITUTE) != null).length;
    const drainedCount = [switched0, switched1].filter(p => p.hp === Math.max(1, Math.floor(p.getMaxHp() / 2))).length;
    expect(subCount).toBe(1);
    expect(drainedCount).toBe(1);
  });

  it("never procs on battle-start send-outs in triples", async () => {
    game.override
      .battleStyle("triple")
      .startingLevel(20)
      .enemyLevel(5)
      .enemySpecies(SpeciesId.MAGIKARP)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    game.scene.addModifier(modifierTypes.ER_RELIC_CURSED_IDOL().newModifier()!, true, false, false, true);

    await game.classicMode.startBattle(SpeciesId.BULBASAUR, SpeciesId.SQUIRTLE, SpeciesId.CHARMANDER);

    const leads = game.scene.getPlayerField();
    expect(leads.length).toBe(3);
    for (const lead of leads) {
      expect(lead.getTag(BattlerTagType.SUBSTITUTE)).toBeUndefined();
      expect(lead.hp).toBe(lead.getMaxHp());
    }
  });
});
