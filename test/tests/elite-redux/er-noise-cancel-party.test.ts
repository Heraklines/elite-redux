/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ER Noise Cancel protects the whole party from sound moves, including the holder's own
// spread sound move hitting its ally (it used to be skipped because the attacker was the holder).
// Gated ER_SCENARIO=1.

import { allMoves } from "#data/data-lists";
import { UserFieldFlagImmunityAbAttr } from "#data/elite-redux/archetypes/user-field-flag-immunity";
import { AbilityId } from "#enums/ability-id";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";

describe.skipIf(!RUN)("ER Noise Cancel - party sound immunity", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("double")
      .criticalHits(false)
      .ability(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyAbility(AbilityId.BALL_FETCH);
  });

  async function setup() {
    await game.classicMode.startBattle(SpeciesId.REGICE, SpeciesId.REGIROCK);
    const [holder, partner] = game.scene.getPlayerField();
    vi.spyOn(holder, "getAllActiveAbilityAttrs").mockReturnValue([
      new UserFieldFlagImmunityAbAttr({ flag: MoveFlags.SOUND_BASED }),
    ]);
    return { holder, partner, foe: game.field.getEnemyPokemon() };
  }

  it("blocks the holder's own sound move on its partner", async () => {
    const { holder, partner } = await setup();
    expect(partner.getMoveEffectiveness(holder, allMoves[MoveId.BOOMBURST], false, true)).toBe(0);
  });

  it("blocks a foe's sound move (damaging and status) on the holder and its partner", async () => {
    const { holder, partner, foe } = await setup();
    for (const target of [holder, partner]) {
      for (const move of [MoveId.HYPER_VOICE, MoveId.GROWL]) {
        expect(target.getMoveEffectiveness(foe, allMoves[move], false, true)).toBe(0);
      }
    }
  });

  it("does not block a non-sound move, or the holder's sound move on itself", async () => {
    const { holder, partner, foe } = await setup();
    expect(partner.getMoveEffectiveness(foe, allMoves[MoveId.TACKLE], false, true)).toBeGreaterThan(0);
    expect(holder.getMoveEffectiveness(holder, allMoves[MoveId.HEAL_BELL], false, true)).toBeGreaterThan(0);
  });
});
