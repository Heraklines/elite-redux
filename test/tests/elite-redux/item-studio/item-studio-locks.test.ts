/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Real-battle checks for the Item Studio relic-forge triggers: a custom held item's composition rule reaches the
// engine through dispatchCustomHeldItemAttrs at every new site (move selection for player and enemy AI, entry
// hazards, contact, charge turns). Gated behind ER_SCENARIO=1 like the other GameManager item tests.
import { globalScene } from "#app/global-scene";
import { modifierTypes } from "#data/data-lists";
import type { CompositionRuleV2 } from "#data/elite-redux/ability-studio/vocabulary/composition-types";
import { compileComposition } from "#data/elite-redux/ability-studio/vocabulary/evaluate/compile-composition";
import { validateComposition } from "#data/elite-redux/ability-studio/vocabulary/validate-composition";
import { CustomHeldItemModifier, initCustomItems } from "#data/elite-redux/item-studio/init-custom-items";
import type { CustomItemBlueprint } from "#data/elite-redux/item-studio/item-blueprint";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import type { Pokemon } from "#field/pokemon";
import type { ModifierType } from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";

const CHOICE_STAT: CompositionRuleV2 = {
  key: "choice-stat",
  when: { block: "calc.stat-value" },
  if: [],
  do: [{ block: "effect.multiply-stat", params: { stat: "ATK", multiplier: 1.5 } }],
  chance: 100,
};
const CHOICE_LOCK: CompositionRuleV2 = {
  key: "choice-lock",
  when: { block: "cancel.move-selection" },
  if: [{ block: "move.not-last-used" }],
  do: [{ block: "effect.negate" }],
  chance: 100,
};

function held(
  id: string,
  composition: CompositionRuleV2[],
  extra: Partial<CustomItemBlueprint> = {},
): CustomItemBlueprint {
  return {
    version: 1,
    id,
    name: id,
    description: `Test item ${id}.`,
    kind: "held",
    tier: "ULTRA",
    weight: 1,
    maxStack: 1,
    icon: "choice_band",
    composition,
    ...extra,
  } as CustomItemBlueprint;
}

const CATALOG: Record<string, CustomItemBlueprint> = {
  "lock-choice-band": held("lock-choice-band", [CHOICE_STAT, CHOICE_LOCK]),
  "lock-charged-choice": held(
    "lock-charged-choice",
    [
      {
        key: "charged-lock",
        when: { block: "cancel.move-selection" },
        if: [{ block: "move.not-last-used" }],
        do: [{ block: "effect.negate-with-charge", params: { cost: 1 } }],
        chance: 100,
      },
    ],
    { charges: { maxCharges: 3 } },
  ),
  "lock-assault-vest": held("lock-assault-vest", [
    {
      key: "status-lock",
      when: { block: "cancel.move-selection" },
      if: [{ block: "move.category", params: { category: "STATUS" } }],
      do: [{ block: "effect.negate" }],
      chance: 100,
    },
  ]),
  "lock-boots": held("lock-boots", [
    {
      key: "boots",
      when: { block: "cancel.hazard-immunity" },
      if: [{ block: "hazard.is", params: { hazard: "ANY" } }],
      do: [{ block: "effect.negate" }],
      chance: 100,
    },
  ]),
  "lock-glove": held("lock-glove", [
    {
      key: "glove",
      when: { block: "cancel.strip-contact" },
      if: [{ block: "move.flag", params: { flag: "PUNCHING_MOVE" } }],
      do: [{ block: "effect.negate" }],
      chance: 100,
    },
  ]),
  "lock-power-herb": held(
    "lock-power-herb",
    [
      {
        key: "herb",
        when: { block: "cancel.skip-charge-turn" },
        if: [],
        do: [{ block: "effect.negate" }],
        chance: 100,
      },
    ],
    { consumable: true },
  ),
};

function giveItem(pokemon: Pokemon, key: string): CustomHeldItemModifier {
  const registryKey = `ER_CUSTOM_${key.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;
  const type = (modifierTypes as unknown as Record<string, () => ModifierType>)[registryKey]();
  const mod = new CustomHeldItemModifier(type, pokemon.id, key);
  if (pokemon.isPlayer()) {
    globalScene.addModifier(mod, true);
  } else {
    void globalScene.addEnemyModifier(mod, true, true);
  }
  return mod;
}

describe("Item Studio lock triggers compile", () => {
  it("every new trigger and condition validates and compiles", () => {
    for (const blueprint of Object.values(CATALOG)) {
      expect(validateComposition(blueprint.composition ?? [])).toEqual([]);
      expect(compileComposition(blueprint.composition)).toHaveLength(blueprint.composition?.length ?? 0);
    }
    const extra: CompositionRuleV2[] = [
      { key: "rule-a", when: { block: "cancel.trapping" }, do: [{ block: "effect.negate" }], chance: 100 },
      { key: "rule-b", when: { block: "cancel.weather-move-modifier" }, do: [{ block: "effect.negate" }], chance: 100 },
      { key: "rule-c", when: { block: "cancel.airborne" }, do: [{ block: "effect.negate" }], chance: 100 },
      {
        key: "rule-d",
        when: { block: "event.my-move-missed" },
        do: [{ block: "effect.stat-stage", params: { target: "holder", stat: "SPD", stages: 2 } }],
        chance: 100,
      },
      {
        key: "rule-e",
        when: { block: "calc.damage-dealt" },
        if: [
          { block: "move.matches-shared-type", params: { slotA: 2, slotB: 3 } },
          { block: "party.slots-share-type", params: { slotA: 2, slotB: 3 } },
          { block: "run.no-faint-this-biome" },
          { block: "move.is-last-used" },
        ],
        do: [{ block: "effect.multiply-damage-dealt", params: { multiplier: 1.15 } }],
        chance: 100,
      },
      {
        key: "rule-f",
        when: { block: "event.on-entry" },
        if: [
          { block: "battle.entrant-ordinal", params: { cmp: "eq", n: 1 } },
          { block: "mon.party-slot", params: { slot: 6 } },
          { block: "battle.turn-multiple", params: { everyNTurns: 3 } },
        ],
        do: [{ block: "effect.stat-stage", params: { target: "holder", stat: "ATK", stages: 1 } }],
        chance: 100,
      },
    ];
    expect(validateComposition(extra)).toEqual([]);
    expect(compileComposition(extra)).toHaveLength(extra.length);
  });
});

describe.skipIf(!RUN)("Item Studio lock triggers in real battles", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    initCustomItems(CATALOG);
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .criticalHits(false)
      .enemySpecies(SpeciesId.CHANSEY)
      .enemyAbility(AbilityId.BALL_FETCH)
      // Elite Redux turns Splash and Growl into damaging moves; Swords Dance stays a status move.
      .enemyMoveset(MoveId.SWORDS_DANCE)
      .enemyLevel(100)
      .startingLevel(50)
      .ability(AbilityId.BALL_FETCH)
      .moveset([MoveId.TACKLE, MoveId.SCRATCH, MoveId.SWORDS_DANCE, MoveId.MACH_PUNCH]);
  });

  afterEach(() => {
    initCustomItems({});
  });

  it("Choice lock: boosts Attack, refuses other moves after the first attack, and resets after switching out", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.MAGIKARP);
    const player = game.scene.getPlayerPokemon()!;
    const baseAtk = player.getEffectiveStat(Stat.ATK);
    giveItem(player, "lock-choice-band");
    expect(Math.abs(player.getEffectiveStat(Stat.ATK) - baseAtk * 1.5)).toBeLessThanOrEqual(1);
    expect(player.isMoveSelectable(MoveId.SCRATCH)[0]).toBe(true);

    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();

    expect(player.isMoveSelectable(MoveId.SCRATCH)).toEqual([
      false,
      `${player.getNameToRender()} is locked into Tackle!`,
    ]);
    expect(player.isMoveSelectable(MoveId.SWORDS_DANCE)[0]).toBe(false);
    expect(player.isMoveSelectable(MoveId.TACKLE)[0]).toBe(true);
    const scratch = player.getMoveset().find(m => m.moveId === MoveId.SCRATCH)!;
    expect(scratch.isUsable(player, false, true)[0]).toBe(false);

    game.doSwitchPokemon(1);
    await game.toNextTurn();
    game.doSwitchPokemon(1);
    await game.toNextTurn();

    expect(game.scene.getPlayerPokemon()).toBe(player);
    expect(player.isMoveSelectable(MoveId.SCRATCH)[0]).toBe(true);
    expect(player.isMoveSelectable(MoveId.TACKLE)[0]).toBe(true);
  });

  it("repeated move-selection queries spend no charges and queue no messages", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.scene.getPlayerPokemon()!;
    const mod = giveItem(player, "lock-charged-choice");
    expect(mod.charges).toBe(3);

    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();

    const queueMessage = vi.spyOn(globalScene.phaseManager, "queueMessage");
    for (let i = 0; i < 10; i++) {
      expect(player.isMoveSelectable(MoveId.SCRATCH)[0]).toBe(false);
      expect(player.isMoveSelectable(MoveId.TACKLE)[0]).toBe(true);
    }
    expect(mod.charges).toBe(3);
    expect(queueMessage).not.toHaveBeenCalled();
  });

  it("Assault Vest lock refuses status moves only", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.scene.getPlayerPokemon()!;
    giveItem(player, "lock-assault-vest");

    expect(player.isMoveSelectable(MoveId.SWORDS_DANCE)).toEqual([
      false,
      `${player.getNameToRender()} can't use status moves!`,
    ]);
    expect(player.isMoveSelectable(MoveId.TACKLE)[0]).toBe(true);
    expect(player.isMoveSelectable(MoveId.SCRATCH)[0]).toBe(true);
  });

  it("the enemy AI obeys a Choice lock on its custom held item", async () => {
    game.override.enemyMoveset([MoveId.TACKLE, MoveId.SCRATCH, MoveId.POUND]);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const enemy = game.scene.getEnemyPokemon()!;
    giveItem(enemy, "lock-choice-band");

    game.move.select(MoveId.SWORDS_DANCE);
    await game.toNextTurn();

    const locked = enemy.getLastNonVirtualMove(true)?.move;
    expect(locked).toBeDefined();
    const usable = enemy
      .getMoveset()
      .filter(m => m.isUsable(enemy, false, true)[0])
      .map(m => m.moveId);
    expect(usable).toEqual([locked]);
    for (let i = 0; i < 5; i++) {
      expect(enemy.getNextMove().move).toBe(locked);
    }
  });

  it("Heavy-Duty Boots rule blocks Stealth Rock on entry", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.MAGIKARP);
    const [snorlax, magikarp] = game.scene.getPlayerParty();
    giveItem(magikarp, "lock-boots");
    game.scene.arena.addTag(ArenaTagType.STEALTH_ROCK, 1, MoveId.STEALTH_ROCK, 0, ArenaTagSide.PLAYER);

    game.doSwitchPokemon(1);
    await game.toNextTurn();
    expect(game.scene.getPlayerPokemon()).toBe(magikarp);
    expect(magikarp.hp).toBe(magikarp.getMaxHp());

    // The hazard is real: the bootless Snorlax takes the rock damage when it comes back.
    game.doSwitchPokemon(1);
    await game.toNextTurn();
    expect(game.scene.getPlayerPokemon()).toBe(snorlax);
    expect(snorlax.hp).toBeLessThan(snorlax.getMaxHp());
  });

  it("Punching Glove rule strips contact from punches (no Rough Skin recoil)", async () => {
    game.override.enemyAbility(AbilityId.ROUGH_SKIN);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const player = game.scene.getPlayerPokemon()!;
    giveItem(player, "lock-glove");

    game.move.select(MoveId.MACH_PUNCH);
    await game.toNextTurn();
    expect(player.hp).toBe(player.getMaxHp());

    // A non-punching contact move still makes contact.
    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();
    expect(player.hp).toBeLessThan(player.getMaxHp());
  });

  it("Power Herb rule skips the charge turn once, then the consumed herb is gone", async () => {
    game.override.moveset([MoveId.SOLAR_BEAM]);
    await game.classicMode.startBattle(SpeciesId.VENUSAUR);
    const player = game.scene.getPlayerPokemon()!;
    const enemy = game.scene.getEnemyPokemon()!;
    const herb = giveItem(player, "lock-power-herb");

    game.move.select(MoveId.SOLAR_BEAM);
    await game.toNextTurn();
    expect(enemy.getInverseHp()).toBeGreaterThan(0);
    expect(globalScene.modifiers).not.toContain(herb);

    enemy.hp = enemy.getMaxHp();
    game.move.select(MoveId.SOLAR_BEAM);
    await game.toNextTurn();
    expect(enemy.getInverseHp()).toBe(0);
  });
});
