import { modifierTypes } from "#data/data-lists";
import {
  CustomConsumableItemModifier,
  CustomHeldItemModifier,
  initCustomItems,
  resolveCustomItemIconKey,
} from "#data/elite-redux/item-studio/init-custom-items";
import { modifierPool } from "#modifiers/modifier-pools";
import type { ModifierTypeFunc } from "#types/modifier-types";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Item Studio runtime (initCustomItems)", () => {
  it("registers held V2 composition items and consumable list-picker items into modifierTypes", () => {
    const res = initCustomItems({
      "repel-charm": {
        version: 1,
        id: "repel-charm",
        name: "Repel Charm",
        description: "Forces opposing side out on entry, then consumes itself.",
        kind: "held",
        tier: "GREAT",
        weight: 10,
        maxStack: 3,
        icon: "red_card",
        iconTint: "#f87171",
        consumable: true,
        transferable: true,
        stackMode: "none",
        lapsingWaves: 0,
        composition: [
          {
            key: "entry-phaze",
            when: { block: "event.on-entry" },
            if: [],
            do: [{ block: "effect.force-other-out", params: { target: "opposing-side" } }],
            chance: 100,
          },
        ],
      },
      "tacticians-kit": {
        version: 1,
        id: "tacticians-kit",
        name: "Tactician's Kit",
        description: "Pick a party Pokémon and choose an upgrade.",
        kind: "consumable",
        tier: "ULTRA",
        weight: 6,
        maxStack: 1,
        icon: "tm_case",
        ui: {
          partyPicker: true,
          partyFilter: "any",
          listPicker: "custom-list",
          listTitle: "Choose a Tactical Upgrade",
          customOptions: [
            {
              id: "opt-heal",
              label: "Field Patch",
              effect: { kind: "heal-hp-percent", percent: 100 },
            },
          ],
        },
        effect: { kind: "heal-hp-percent", percent: 100 },
      },
    });

    expect(res.registered).toBe(2);
    expect(res.heldRegistered).toBe(1);
    expect(res.consumableRegistered).toBe(1);

    const reg = modifierTypes as unknown as Record<string, () => { newModifier: (...a: unknown[]) => unknown }>;
    expect(typeof reg.ER_CUSTOM_REPEL_CHARM).toBe("function");
    expect(typeof reg.ER_CUSTOM_TACTICIANS_KIT).toBe("function");

    const heldMod = reg.ER_CUSTOM_REPEL_CHARM().newModifier({ id: 42 });
    expect(heldMod).toBeInstanceOf(CustomHeldItemModifier);
    expect((heldMod as CustomHeldItemModifier).getMaxHeldItemCount()).toBe(3);

    const consMod = reg.ER_CUSTOM_TACTICIANS_KIT().newModifier({ id: 42 });
    expect(consMod).toBeInstanceOf(CustomConsumableItemModifier);
  });

  it("resolves canonical in-game item sprites and legacy modifier-pool icon aliases", () => {
    const base = {
      version: 1 as const,
      id: "test-icon",
      name: "Test Icon",
      description: "",
      kind: "held" as const,
      tier: "GREAT" as const,
      weight: 5,
      maxStack: 1,
      icon: "leftovers",
    };

    expect(resolveCustomItemIconKey("a", { ...base, icon: "er_assault_vest" })).toBe("er_assault_vest");
    expect(resolveCustomItemIconKey("b", { ...base, icon: "er_life_orb" })).toBe("er_life_orb");
    expect(resolveCustomItemIconKey("c", { ...base, icon: "choice_scarf" })).toBe("choice_scarf");
    expect(resolveCustomItemIconKey("d", { ...base, icon: "pb" })).toBe("pb");
    expect(resolveCustomItemIconKey("e", { ...base, icon: "POKEBALL" })).toBe("pb");
    expect(resolveCustomItemIconKey("f", { ...base, icon: "BERRY" })).toBe("sitrus_berry");
    expect(resolveCustomItemIconKey("g", { ...base, icon: "ER_METRONOME_ITEM" })).toBe("er_metronome");
    expect(resolveCustomItemIconKey("h", { ...base, icon: "ER_OMNI_GEM" })).toBe("omni_gem");
    expect(resolveCustomItemIconKey("i", { ...base, icon: "MINT" })).toBe("mint_atk");
    expect(resolveCustomItemIconKey("j", { ...base, icon: "MEMORY_MUSHROOM" })).toBe("big_mushroom");
    expect(resolveCustomItemIconKey("k", { ...base, icon: "GOLDEN_POKEBALL" })).toBe("pb_gold");
  });

  it("custom items in the reward pool keep their id, so the shipped Thermal Coat can be given to a mon", () => {
    const shipped = JSON.parse(
      readFileSync(resolve(process.cwd(), "src/data/elite-redux/er-custom-items.json"), "utf8"),
    );
    initCustomItems(shipped);
    const entry = Object.values(modifierPool)
      .flat()
      .find(w => w.modifierType.name === "Thermal Coat");
    expect(entry, "Thermal Coat is in the reward pool").toBeDefined();
    expect(entry!.modifierType.id).toBe("ER_CUSTOM_NEW_HELD_ITEM");
    expect(() =>
      (entry!.modifierType as { newModifier: (p: unknown) => unknown }).newModifier({ id: 1 }),
    ).not.toThrow();
  });

  it("withIdFromFunc gives a custom item its id (mystery encounter rewards go through it)", () => {
    const shipped = JSON.parse(
      readFileSync(resolve(process.cwd(), "src/data/elite-redux/er-custom-items.json"), "utf8"),
    );
    initCustomItems(shipped);
    const func = (modifierTypes as unknown as Record<string, ModifierTypeFunc>).ER_CUSTOM_NEW_HELD_ITEM;
    expect(func().withIdFromFunc(func).id).toBe("ER_CUSTOM_NEW_HELD_ITEM");
  });

  it("every shipped custom item compiles (Sanguine Orb's Bleed resolves), and a broken one is skipped instead of crashing", () => {
    const shipped = JSON.parse(
      readFileSync(resolve(process.cwd(), "src/data/elite-redux/er-custom-items.json"), "utf8"),
    );
    const res = initCustomItems(shipped);
    expect(res.skippedInvalid).toBe(0);
    expect(res.registered).toBe(Object.keys(shipped).length);

    const broken = structuredClone(shipped["new-passive-relic"]);
    broken.composition[3].if[1].params.tag = "NotARealEffect";
    expect(() => initCustomItems({ broken })).not.toThrow();
    expect(initCustomItems({ broken }).skippedInvalid).toBe(1);
  });
});
