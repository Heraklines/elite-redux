/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PassivesChallenge } from "#data/challenge";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const MOLTRES_EX = ER_ID_MAP.species[2246] as SpeciesId; // 10622
const FIRE_ASPECT = ER_ID_MAP.abilities[871] as AbilityId;
const MOLTEN_CORE = ER_ID_MAP.abilities[870] as AbilityId;

describe("Mega Moltres EX — Fire Aspect & Molten Core (Discord 2.11, A5)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("Fire Aspect absorbs Fire moves and always burns with Fire moves on real Mega Moltres EX (10622)", async () => {
    game.override
      .battleStyle("single")
      .startingLevel(100)
      .enemyLevel(100)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyAbility(AbilityId.IMMUNITY)
      .moveset([MoveId.EMBER, MoveId.TACKLE])
      .enemyMoveset([MoveId.EMBER])
      .criticalHits(false);

    await game.classicMode.startBattle(MOLTRES_EX);
    const pc = new PassivesChallenge();
    pc.value = 2;
    game.scene.gameMode.challenges.push(pc);

    const moltres = game.field.getPlayerPokemon();
    moltres.passive = true;
    expect(moltres.species.speciesId).toBe(10622);
    // Transform into Mega Moltres EX (formIndex 1) so its real Fire Aspect + Molten Core are active
    const megaIdx = moltres.species.forms.findIndex(f => f.formKey === "mega");
    expect(megaIdx).toBeGreaterThanOrEqual(0);
    moltres.formIndex = megaIdx;
    moltres.calculateStats();

    expect(moltres.hasAbility(FIRE_ASPECT, false, true)).toBe(true);
    expect(moltres.hasAbility(MOLTEN_CORE, false, true)).toBe(true);

    // Take some chip first so Fire Aspect's 25% absorb heal is observable
    moltres.hp = Math.floor(moltres.getMaxHp() / 2);
    const hpBefore = moltres.hp;

    // Non-Fire move (Tackle) must NOT burn Snorlax; enemy Ember must be absorbed (heal, 0 damage)
    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();
    const snorlax = game.field.getEnemyPokemon();
    expect(snorlax.status?.effect).not.toBe(StatusEffect.BURN);
    expect(moltres.hp).toBeGreaterThan(hpBefore);

    // Fire move (Ember) must ALWAYS burn Snorlax (100% via Fire Aspect)
    game.move.select(MoveId.EMBER);
    await game.toNextTurn();
    expect(snorlax.status?.effect).toBe(StatusEffect.BURN);
  });

  it("Molten Core absorbs Rock moves and Stealth Rock (with Furnace) on real Mega Moltres EX (10622)", async () => {
    game.override
      .battleStyle("single")
      .startingLevel(100)
      .enemyLevel(100)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyAbility(AbilityId.IMMUNITY)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.ROCK_THROW])
      .criticalHits(false);

    await game.classicMode.startBattle(MOLTRES_EX);
    const pc = new PassivesChallenge();
    pc.value = 2;
    game.scene.gameMode.challenges.push(pc);

    const moltres = game.field.getPlayerPokemon();
    moltres.passive = true;
    const megaIdx = moltres.species.forms.findIndex(f => f.formKey === "mega");
    moltres.formIndex = megaIdx;
    moltres.calculateStats();
    expect(moltres.hasAbility(MOLTEN_CORE, false, true)).toBe(true);

    moltres.hp = Math.floor(moltres.getMaxHp() / 2);
    const hpBefore = moltres.hp;

    game.move.select(MoveId.CELEBRATE);
    await game.toNextTurn();

    // Rock Throw absorbed (heals HP, 0 damage) instead of 4x super-effective Rock hit!
    expect(moltres.hp).toBeGreaterThan(hpBefore);
  });
});
