import { allAbilities } from "#data/data-lists";
import { ER_SERFDOM_ABILITY_ID } from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import {
  getErAbilityDescription,
  getErAbilityViewText,
  getErCompositeDetailedDescription,
} from "#data/elite-redux/er-ability-descriptions";
import { initEliteReduxCustomMons } from "#data/elite-redux/init-elite-redux-custom-mons";
import { beforeAll, describe, expect, it } from "vitest";

describe("ability viewers explain an 'A + B' combo", () => {
  beforeAll(() => {
    initEliteReduxCustomMons();
  });

  it("Serfdom explains Harvest and Commensality, short and long", () => {
    const serfdom = allAbilities[ER_SERFDOM_ABILITY_ID];
    for (const long of [true, false]) {
      const text = getErAbilityViewText(serfdom, long);
      expect(text).toMatch(/^Harvest \+ Commensality/);
      expect(text).toContain("Harvest: ");
      expect(text).toContain("Commensality: When an adjacent ally eats a berry");
    }
  });

  it("every ability whose line is 'A + B' gets at least one part explained", () => {
    const bare: string[] = [];
    for (const a of allAbilities) {
      const line = a ? (getErAbilityDescription(a.id) ?? a.description ?? "").trim() : "";
      // A combo names its parts: short, no numbers ("Boosts Speed by 50% + Attack by 20%" is a sentence).
      const parts = line.replace(/\.$/, "").split(" + ");
      if (parts.length < 2 || parts.some(p => /\d/.test(p) || p.trim().split(/\s+/).length > 4)) {
        continue;
      }
      if (getErAbilityViewText(a, false) === a.description) {
        bare.push(`${a.id} ${a.name}: ${line}`);
      }
    }
    expect(bare).toEqual([]);
  });

  it("abilities that aren't combos keep exactly their own text", () => {
    const changed = allAbilities.filter(
      a =>
        a
        && getErCompositeDetailedDescription(a.id, false) === null
        && getErAbilityViewText(a, false) !== a.description,
    );
    expect(changed.map(a => a.name)).toEqual([]);
  });

  it("combo tooltips fit on screen", () => {
    // ~35 characters per tooltip line; the screen fits about 15 lines (ui.ts tooltip height).
    const lines = (text: string) => text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 35)), 0);
    const tooLong = allAbilities
      .filter(a => a && getErCompositeDetailedDescription(a.id, false) !== null)
      .map(a => [a.name, lines(getErAbilityViewText(a, false))] as const)
      .filter(([, n]) => n > 15)
      .map(([name, n]) => `${name} (${n} lines)`);
    expect(tooLong).toEqual([]);
  });
});
