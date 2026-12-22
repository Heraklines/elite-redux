import type { Phase } from "#app/phase";
import { PhaseTree } from "#app/phase-tree";
import { describe, expect, it } from "vitest";

describe("PhaseTree - clear", () => {
  it("forgets an earlier deferred level", () => {
    const [a, b, c, d] = ["a", "b", "c", "d"].map(phaseName => ({ phaseName }) as unknown as Phase);
    const tree = new PhaseTree();
    tree.addPhase(a, true);
    tree.clear();
    tree.pushPhase(b);
    tree.addPhase(d);
    tree.addPhase(c, true);

    expect([tree.getNextPhase(), tree.getNextPhase(), tree.getNextPhase()]).toEqual([d, c, b]);
  });
});
