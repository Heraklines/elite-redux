import { modifierTypes } from "#data/data-lists";
import {
  CustomConsumableItemModifier,
  CustomHeldItemModifier,
  initCustomItems,
} from "#data/elite-redux/item-studio/init-custom-items";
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
});
