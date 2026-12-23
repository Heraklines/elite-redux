import { ER_SHINY_LAB_EFFECT_ACHV, ER_SHINY_LAB_EFFECT_DEFS } from "#data/elite-redux/er-shiny-lab-effects";
import { achvs } from "#system/achv";
import { describe, expect, it } from "vitest";
import enAchv from "../../../locales/en/achv.json";

/** Hints that deliberately say what to do instead of naming the achievement. */
const DESCRIPTIVE = new Set([
  "CATCH_LEGENDARY",
  "CATCH_SUB_LEGENDARY",
  "CLASSIC_VICTORY",
  "MONO_GEN_ONE_VICTORY",
  "MONO_GEN_TWO_VICTORY",
]);

describe("ER Shiny Lab lock hints", () => {
  it("names each gating achievement the way the achievement list does", () => {
    const names = enAchv as unknown as Record<string, { name: string }>;
    for (const def of ER_SHINY_LAB_EFFECT_DEFS) {
      const achvId = ER_SHINY_LAB_EFFECT_ACHV[def.id];
      if (!achvId || DESCRIPTIVE.has(achvId)) {
        continue;
      }
      expect(def.lockHint, achvId).toBe(names[achvs[achvId].localizationKey].name);
    }
  });
});
