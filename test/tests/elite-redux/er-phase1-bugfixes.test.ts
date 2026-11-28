import { describe, expect, it } from "vitest";
import { allAbilities, allMoves } from "#data/data-lists";
import { TRIPLE_BATTLE_RARITY } from "#data/battle-format";
import { MoveId } from "#enums/move-id";
import { Stat } from "#enums/stat";

describe("Phase 1 bugfixes and QoL", () => {
  it("Triple Dive scales 20/40/60 like Triple Axel", () => {
    const move = allMoves[MoveId.TRIPLE_DIVE];
    expect(move.power).toBe(20);
    expect(move.getAttrs("MultiHitPowerIncrementAttr").length).toBeGreaterThan(0);
  });

  it("Skull Bash boosts Attack instead of Defense on charge turn", () => {
    const move = allMoves[MoveId.SKULL_BASH];
    const chargeAttrs = move.getChargeAttrs("StatStageChangeAttr");
    expect(chargeAttrs.length).toBeGreaterThan(0);
    expect(chargeAttrs[0].stats).toEqual([Stat.ATK]);
  });

  it("Coward ability description explains switch-in Protect clearly", () => {
    const coward = allAbilities.find(a => a?.name === "Coward");
    expect(coward).toBeDefined();
    expect(coward!.description.toLowerCase()).toContain("protect");
    expect(coward!.description.toLowerCase()).not.toContain("retreat trigger");
  });

  it("Base Triple Battle rarity is 1-in-100 (~1%)", () => {
    expect(TRIPLE_BATTLE_RARITY).toBe(100);
  });
});
