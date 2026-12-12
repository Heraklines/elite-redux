import { allMoves } from "#data/data-lists";
import { MoveId } from "#enums/move-id";
import "#test/framework/game-manager";
import { describe, expect, it } from "vitest";

describe("Poison Sting and Needle Arm text", () => {
  it("Poison Sting's description mentions its +1 priority", () => {
    const sting = allMoves[MoveId.POISON_STING];
    expect(sting.priority).toBe(1);
    expect(sting.effect).toMatch(/\+1 priority/);
  });

  it("Needle Arm's description mentions Creeping Thorns", () => {
    expect(allMoves[MoveId.NEEDLE_ARM].effect).toMatch(/Creeping Thorns/);
  });
});
