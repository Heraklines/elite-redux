/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { BattleScene } from "#app/battle-scene";
import { globalScene, initGlobalScene } from "#app/global-scene";
import { allMoves, modifierTypes } from "#data/data-lists";
import { customItemRecordCatch } from "#data/elite-redux/item-studio/custom-item-hook";
import {
  applyItemEffectRef,
  CustomPassiveItemModifier,
  customTrainerMoneyMultiplier,
  initCustomItems,
} from "#data/elite-redux/item-studio/init-custom-items";
import type { CustomItemBlueprint } from "#data/elite-redux/item-studio/item-blueprint";
import { validateCustomItemBlueprint } from "#data/elite-redux/item-studio/item-effects";
import { initCustomMoves } from "#data/elite-redux/move-studio/init-custom-moves";
import { SpeciesId } from "#enums/species-id";
import type { Pokemon } from "#field/pokemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const modifierTypeOf = (key: string) => (modifierTypes as unknown as Record<string, () => unknown>)[key];

const held = (name: string, extra: Record<string, unknown> = {}) =>
  ({
    version: 1,
    id: name,
    name,
    description: "Test item.",
    kind: "held",
    tier: "GREAT",
    weight: 0,
    maxStack: 1,
    icon: "red_card",
    composition: [
      {
        key: "entry",
        when: { block: "event.on-entry" },
        if: [],
        do: [{ block: "effect.force-other-out", params: { target: "opposing-side" } }],
        chance: 100,
      },
    ],
    ...extra,
  }) as unknown as CustomItemBlueprint;

describe("Item Studio boot validation", () => {
  it("skips a bad item and still registers the good one", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = initCustomItems({
      "boot-good": held("boot-good"),
      "boot-bad-rule": held("boot-bad-rule", {
        composition: [{ key: "x", when: { block: "no.such.block" }, if: [], do: [], chance: 100 }],
      }),
      "boot-bad-tier": held("boot-bad-tier", { tier: "toString" }),
      "boot-no-desc": held("boot-no-desc", { description: "" }),
      "boot-dup": held("boot-dup"),
      boot_dup: held("boot_dup", { name: "Second" }),
    });
    errSpy.mockRestore();
    expect(res.registered).toBe(2);
    expect(res.skippedInvalid).toBe(4);
    expect(modifierTypeOf("ER_CUSTOM_BOOT_GOOD")).toBeDefined();
    expect(modifierTypeOf("ER_CUSTOM_BOOT_DUP")).toBeDefined();
    expect(modifierTypeOf("ER_CUSTOM_BOOT_BAD_RULE")).toBeUndefined();
    expect(modifierTypeOf("ER_CUSTOM_BOOT_BAD_TIER")).toBeUndefined();
  });

  it("validator does not throw on null charges or null custom options", () => {
    const bp = {
      name: "X",
      description: "Y",
      kind: "consumable",
      tier: "GREAT",
      charges: null,
      ui: { listPicker: "custom-list", customOptions: [null] },
    } as unknown as CustomItemBlueprint;
    expect(() => validateCustomItemBlueprint(bp)).not.toThrow();
    expect(validateCustomItemBlueprint(bp).length).toBeGreaterThan(0);
  });
});

describe("Item Studio evolve-or-form", () => {
  it("returns false for a species with no evolutions instead of throwing", () => {
    const mon = {
      species: { speciesId: SpeciesId.DITTO },
      getSpeciesForm: () => ({ speciesId: SpeciesId.DITTO }),
    } as unknown as Pokemon;
    expect(applyItemEffectRef(mon, { block: "item.evolve-or-form", params: {} })).toBe(false);
  });
});

describe("Item Studio run-scoped passive state", () => {
  let prevScene: BattleScene;
  let scene: Record<string, unknown> & { seed: string; currentBattle: { waveIndex: number } };

  beforeEach(() => {
    prevScene = globalScene;
    scene = {
      seed: "run-one",
      modifiers: [] as unknown[],
      currentBattle: { waveIndex: 31 },
      randBattleSeedInt: vi.fn(() => 10),
      gameData: { addStarterCandy: vi.fn(() => true) },
      phaseManager: { queueMessage: vi.fn(), unshiftNew: vi.fn() },
      findModifiers: vi.fn((filter: (m: unknown) => boolean) => (scene.modifiers as unknown[]).filter(filter)),
    } as never;
    initGlobalScene(scene as unknown as BattleScene);
  });

  afterEach(() => {
    initGlobalScene(prevScene);
  });

  it("rolls a fresh once-per-wave result when a new run reaches the same wave", () => {
    initCustomItems({
      "run-gambler": {
        version: 1,
        id: "run-gambler",
        name: "Run Gambler",
        description: "Test passive.",
        kind: "passive",
        tier: "ULTRA",
        weight: 0,
        maxStack: 1,
        icon: "coin_case",
        passiveEffects: [{ block: "passive.trainer-money-gamble", params: { winChance: 50, winMultiplier: 2 } }],
      } as unknown as CustomItemBlueprint,
    });
    const mod = new CustomPassiveItemModifier(modifierTypeOf("ER_CUSTOM_RUN_GAMBLER")() as never, "run-gambler", 1);
    (scene.modifiers as unknown[]).push(mod);

    const roll = scene.randBattleSeedInt as ReturnType<typeof vi.fn>;
    roll.mockReturnValue(10);
    const first = customTrainerMoneyMultiplier();
    roll.mockReturnValue(90);
    expect(customTrainerMoneyMultiplier()).toBe(first); // same run, same wave: cached
    scene.seed = "run-two";
    expect(customTrainerMoneyMultiplier()).not.toBe(first); // new run: rolled again
  });

  it("forgets caught species when a new run starts", () => {
    initCustomItems({
      "run-album": {
        version: 1,
        id: "run-album",
        name: "Run Album",
        description: "Test passive.",
        kind: "passive",
        tier: "ULTRA",
        weight: 0,
        maxStack: 1,
        icon: "coin_case",
        passiveEffects: [{ block: "passive.catch-candy", params: { everyNCatches: 1, candy: 1 } }],
      } as unknown as CustomItemBlueprint,
    });
    const mod = new CustomPassiveItemModifier(modifierTypeOf("ER_CUSTOM_RUN_ALBUM")() as never, "run-album", 1);
    (scene.modifiers as unknown[]).push(mod);
    const candy = (scene.gameData as { addStarterCandy: ReturnType<typeof vi.fn> }).addStarterCandy;

    customItemRecordCatch(SpeciesId.BULBASAUR);
    customItemRecordCatch(SpeciesId.BULBASAUR);
    expect(candy).toHaveBeenCalledTimes(1);
    scene.seed = "run-two";
    customItemRecordCatch(SpeciesId.BULBASAUR);
    expect(candy).toHaveBeenCalledTimes(2);
  });
});

describe("Move Studio duplicate ids", () => {
  it("rejects a second move that reuses an id", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const move = (slug: string, name: string) => ({
      version: 1,
      id: 7097,
      slug,
      name,
      description: "Test move.",
      mode: "custom",
      moveClass: "AttackMove",
      type: "PSYCHIC",
      category: "PHYSICAL",
      power: 50,
      accuracy: 100,
      pp: 10,
      priority: 0,
      chance: -1,
      target: "NEAR_OTHER",
      flags: [],
    });
    const res = initCustomMoves({ dup_a: move("dup_a", "Dup First"), dup_b: move("dup_b", "Dup Second") });
    warn.mockRestore();
    expect(res.registered).toBe(1);
    expect(res.skippedInvalid).toBe(1);
    expect(allMoves[7097]?.name).toBe("Dup First");
  });
});

describe("Shipped custom item catalog", () => {
  it("passes boot validation with nothing skipped", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = initCustomItems();
    const skipped = errSpy.mock.calls.map(c => String(c[0]));
    errSpy.mockRestore();
    expect(skipped).toEqual([]);
    expect(res.skippedInvalid).toBe(0);
  });
});
